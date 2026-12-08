import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Maximize2,
  Mic,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  computeSpeedOfSound,
  detectShotPeaks,
  GapBallisticParams,
  MPS_TO_FPS,
  solveAcousticSpeed,
  solveGapBallistics,
} from '../lib/ballistics';

interface AcousticChronographModalProps {
  isOpen: boolean;
  params: GapBallisticParams;
  onClose: () => void;
  onApplySpeed: (initialSpeedMs: number) => void;
}

interface RecordedShot {
  id: number;
  distanceM: number;
  deltaMs: number;
  flightMs: number;
  initialSpeedMs: number;
  initialSpeedFps: number;
}

interface AudioData {
  samples: Float32Array;
  sampleRate: number;
  durationS: number;
  sourceLabel: string;
}

export const AcousticChronographModal: React.FC<AcousticChronographModalProps> = ({
  isOpen,
  params,
  onClose,
  onApplySpeed,
}) => {
  const [testDistanceM, setTestDistanceM] = useState<number>(() =>
    Math.min(50, Math.max(10, params.targetDistanceM))
  );
  const [micDistanceM, setMicDistanceM] = useState<number>(0.5);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [liveLevel, setLiveLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<AudioData | null>(null);

  const [t1Sec, setT1Sec] = useState(0);
  const [t2Sec, setT2Sec] = useState(0);
  const [activeMarker, setActiveMarker] = useState<'t1' | 't2'>('t1');
  const [viewRange, setViewRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 1,
  });
  const [draggingMarker, setDraggingMarker] = useState<'t1' | 't2' | null>(null);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);

  const [shotLog, setShotLog] = useState<RecordedShot[]>([]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const playSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playRafRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const overviewRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Multi-touch pinch-zoom / pan / marker drag gesture state
  const activePointersRef = useRef<Map<number, number>>(new Map());
  const gestureModeRef = useRef<'t1' | 't2' | 'pan-or-tap' | 'pinch' | null>(null);
  const panStartRef = useRef<{
    clientX: number;
    startS: number;
    endS: number;
    moved: boolean;
  } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    startS: number;
    endS: number;
  } | null>(null);
  const overviewDragRef = useRef<{ pointerId: number; span: number } | null>(null);
  const viewRangeRef = useRef<{ start: number; end: number }>({ start: 0, end: 1 });
  viewRangeRef.current = viewRange;

  useEffect(() => {
    if (isOpen) {
      const clampedDist = Math.min(70, Math.max(10, params.targetDistanceM));
      setTestDistanceM(clampedDist);
      setMicDistanceM((prev) => Math.min(clampedDist, prev));
    }
  }, [isOpen, params.targetDistanceM]);

  const stopCaptureResources = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (playSourceRef.current) {
      try {
        playSourceRef.current.stop();
      } catch {
        // already stopped
      }
      playSourceRef.current = null;
    }
    if (playRafRef.current !== null) {
      cancelAnimationFrame(playRafRef.current);
      playRafRef.current = null;
    }
    setPlayheadSec(null);
    setLiveLevel(0);
  };

  useEffect(() => {
    if (!isOpen) {
      if (isRecording) setIsRecording(false);
      stopCaptureResources();
    }
    return () => {
      stopCaptureResources();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const { minExpectedDeltaS, maxExpectedDeltaS } = useMemo(() => {
    const c = computeSpeedOfSound(params.temperatureC);
    const delay = (testDistanceM - 2 * Math.min(testDistanceM, micDistanceM)) / c;
    const minFlight = testDistanceM / 120;
    const maxFlight = testDistanceM / 32;
    return {
      minExpectedDeltaS: Math.max(0.05, minFlight + delay),
      maxExpectedDeltaS: Math.max(0.25, maxFlight + delay),
    };
  }, [testDistanceM, micDistanceM, params.temperatureC]);

  const clampViewRange = (start: number, end: number, durationS: number) => {
    const minSpan = Math.min(0.08, Math.max(0.02, durationS));
    const span = Math.max(minSpan, Math.min(durationS, end - start));
    let s = start;
    if (s < 0) s = 0;
    if (s + span > durationS) s = Math.max(0, durationS - span);
    return { start: s, end: Math.min(durationS, s + span) };
  };

  const computeSelectionFocusRange = (t1: number, t2: number, durationS: number) => {
    const low = Math.min(t1, t2);
    const high = Math.max(t1, t2);
    const span = Math.max(0.35, high - low);
    const pad = Math.max(0.25, span * 0.65);
    return clampViewRange(low - pad, high + pad, durationS);
  };

  const loadDecodedBuffer = (samples: Float32Array, sampleRate: number, sourceLabel: string) => {
    const durationS = samples.length / sampleRate;
    const peaks = detectShotPeaks(samples, sampleRate, minExpectedDeltaS, maxExpectedDeltaS);
    setAudioData({ samples, sampleRate, durationS, sourceLabel });
    setT1Sec(peaks.t1Sec);
    setT2Sec(peaks.t2Sec);
    // Start with a comfortable frozen viewport (never auto-shifts while dragging markers)
    if (durationS > 3.5 && peaks.foundPair) {
      setViewRange(computeSelectionFocusRange(peaks.t1Sec, peaks.t2Sec, durationS));
    } else {
      setViewRange({ start: 0, end: durationS });
    }
    setErrorMsg(null);
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    stopCaptureResources();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx =
        audioCtxRef.current && audioCtxRef.current.state !== 'closed'
          ? audioCtxRef.current
          : new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      chunksRef.current = [];
      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        chunksRef.current.push(copy);

        let peak = 0;
        for (let i = 0; i < input.length; i += 8) {
          const a = Math.abs(input[i]);
          if (a > peak) peak = a;
        }
        setLiveLevel(Math.min(1, peak * 1.8));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
      processorRef.current = processor;

      recordStartRef.current = performance.now();
      setRecordingSec(0);
      setIsRecording(true);

      recordTimerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - recordStartRef.current) / 1000;
        setRecordingSec(elapsed);
        if (elapsed >= 12) {
          handleStopRecording();
        }
      }, 60);
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? '未获得麦克风权限。请在浏览器地址栏允许麦克风访问，或点击“导入录音文件”/“生成模拟演示波形”体验测速。'
          : '无法启动麦克风录音（当前设备可能无可用麦克风）。你可以导入手机录音文件或点击“生成模拟演示波形”测试。';
      setErrorMsg(message);
      setIsRecording(false);
      stopCaptureResources();
    }
  };

  const handleStopRecording = () => {
    const ctx = audioCtxRef.current;
    const sampleRate = ctx?.sampleRate ?? 44100;
    const chunks = chunksRef.current;
    setIsRecording(false);
    stopCaptureResources();

    if (!chunks.length) {
      setErrorMsg('未采集到有效音频数据，请重试。');
      return;
    }

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    loadDecodedBuffer(merged, sampleRate, `实时录音 · ${(totalLen / sampleRate).toFixed(2)}s`);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    stopCaptureResources();

    try {
      const arrayBuf = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx =
        audioCtxRef.current && audioCtxRef.current.state !== 'closed'
          ? audioCtxRef.current
          : new AudioCtx();
      audioCtxRef.current = ctx;

      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const len = decoded.length;
      const mono = new Float32Array(len);
      const ch0 = decoded.getChannelData(0);
      if (decoded.numberOfChannels > 1) {
        const ch1 = decoded.getChannelData(1);
        for (let i = 0; i < len; i++) mono[i] = 0.5 * (ch0[i] + ch1[i]);
      } else {
        mono.set(ch0);
      }

      loadDecodedBuffer(mono, decoded.sampleRate, `文件：${file.name}`);
    } catch {
      setErrorMsg('音频文件解码失败，请使用常见格式（WAV / MP3 / M4A / WebM）。');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerateDemoShot = () => {
    setErrorMsg(null);
    stopCaptureResources();

    const sampleRate = 44100;
    const simSol = solveGapBallistics({
      ...params,
      targetDistanceM: testDistanceM,
      slopeDeg: 0,
    });
    const c = computeSpeedOfSound(params.temperatureC);
    const soundDelay = (testDistanceM - 2 * Math.min(testDistanceM, micDistanceM)) / c;
    const jitter = 1 + (Math.random() - 0.5) * 0.03;
    const trueDeltaS = Math.max(0.08, simSol.flightTimeS * jitter + soundDelay);

    const tRelease = 0.42;
    const tImpact = tRelease + trueDeltaS;
    const durationS = Math.max(1.8, tImpact + 0.55);
    const totalSamples = Math.floor(durationS * sampleRate);
    const samples = new Float32Array(totalSamples);

    for (let i = 0; i < totalSamples; i++) {
      samples[i] = (Math.random() * 2 - 1) * 0.012;
    }

    const relStart = Math.floor(tRelease * sampleRate);
    const relLen = Math.floor(0.14 * sampleRate);
    for (let k = 0; k < relLen && relStart + k < totalSamples; k++) {
      const t = k / sampleRate;
      const env = Math.exp(-t * 36);
      const click = Math.exp(-t * 280) * (Math.random() * 2 - 1) * 0.65;
      const twang =
        (Math.sin(2 * Math.PI * 185 * t) * 0.55 + Math.sin(2 * Math.PI * 370 * t) * 0.25) * env;
      samples[relStart + k] += Math.max(-0.95, Math.min(0.95, click + twang));
    }

    const impStart = Math.floor(tImpact * sampleRate);
    const impLen = Math.floor(0.09 * sampleRate);
    const distAtten = Math.max(0.28, 1 - (testDistanceM - micDistanceM) * 0.008);
    for (let k = 0; k < impLen && impStart + k < totalSamples; k++) {
      const t = k / sampleRate;
      const env = Math.exp(-t * 58);
      const punch = Math.exp(-t * 160) * (Math.random() * 2 - 1) * 0.45;
      const thud = Math.sin(2 * Math.PI * 95 * t) * 0.65 * env;
      samples[impStart + k] += (punch + thud) * distAtten;
    }

    loadDecodedBuffer(
      samples,
      sampleRate,
      `模拟演示录音 · ${testDistanceM}m (麦克风距射手 ${micDistanceM.toFixed(1)}m)`
    );
  };

  const handlePlaySegment = () => {
    if (!audioData) return;
    if (playSourceRef.current) {
      try {
        playSourceRef.current.stop();
      } catch {
        // ignore
      }
      playSourceRef.current = null;
    }
    if (playRafRef.current !== null) {
      cancelAnimationFrame(playRafRef.current);
      playRafRef.current = null;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx =
      audioCtxRef.current && audioCtxRef.current.state !== 'closed'
        ? audioCtxRef.current
        : new AudioCtx();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const buffer = ctx.createBuffer(1, audioData.samples.length, audioData.sampleRate);
    buffer.getChannelData(0).set(audioData.samples);

    const startSec = Math.max(0, Math.min(t1Sec, t2Sec) - 0.18);
    const endSec = Math.min(audioData.durationS, Math.max(t1Sec, t2Sec) + 0.25);
    const playDur = Math.max(0.1, endSec - startSec);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0, startSec, playDur);
    playSourceRef.current = src;

    const startedAt = ctx.currentTime;
    const tick = () => {
      const elapsed = ctx.currentTime - startedAt;
      if (elapsed >= playDur) {
        setPlayheadSec(null);
        return;
      }
      setPlayheadSec(startSec + elapsed);
      playRafRef.current = requestAnimationFrame(tick);
    };
    playRafRef.current = requestAnimationFrame(tick);
  };

  const measuredDeltaS = Math.max(0, Math.abs(t2Sec - t1Sec));
  const acousticResult = useMemo(
    () => solveAcousticSpeed(params, testDistanceM, micDistanceM, measuredDeltaS),
    [params, testDistanceM, micDistanceM, measuredDeltaS]
  );

  const viewStartS = audioData ? Math.max(0, Math.min(audioData.durationS, viewRange.start)) : 0;
  const viewEndS = audioData
    ? Math.max(viewStartS + 0.02, Math.min(audioData.durationS, viewRange.end))
    : 1;
  const isZoomedIn = audioData ? viewEndS - viewStartS < audioData.durationS - 0.02 : false;
  const zoomFactor = audioData
    ? audioData.durationS / Math.max(0.02, viewEndS - viewStartS)
    : 1;

  const waveformBars = useMemo(() => {
    if (!audioData) return [];
    const barCount = 260;
    const startIdx = Math.floor(viewStartS * audioData.sampleRate);
    const endIdx = Math.min(audioData.samples.length, Math.ceil(viewEndS * audioData.sampleRate));
    const total = Math.max(1, endIdx - startIdx);
    const step = total / barCount;
    const bars: number[] = [];
    let globalMax = 0.02;

    for (let i = 0; i < barCount; i++) {
      const s = startIdx + Math.floor(i * step);
      const e = Math.min(endIdx, startIdx + Math.max(1, Math.floor((i + 1) * step)));
      let peak = 0;
      const stride = Math.max(1, Math.floor((e - s) / 32));
      for (let k = s; k < e; k += stride) {
        const v = Math.abs(audioData.samples[k]);
        if (v > peak) peak = v;
      }
      if (peak > globalMax) globalMax = peak;
      bars.push(peak);
    }

    return bars.map((v) => v / globalMax);
  }, [audioData, viewStartS, viewEndS]);

  const svgW = 720;
  const svgH = 164;
  const padX = 20;
  const plotW = svgW - padX * 2;
  const viewSpan = Math.max(0.02, viewEndS - viewStartS);

  const timeToX = (t: number) => padX + ((t - viewStartS) / viewSpan) * plotW;

  const clientXToSvgX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return padX;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return padX;
    return ((clientX - rect.left) / rect.width) * svgW;
  };

  const clientXToTime = (clientX: number, range = viewRangeRef.current) => {
    if (!audioData) return 0;
    const xSvg = clientXToSvgX(clientX);
    const ratio = (xSvg - padX) / plotW;
    const span = Math.max(0.02, range.end - range.start);
    const t = range.start + ratio * span;
    return Math.max(0, Math.min(audioData.durationS, t));
  };

  const applyZoomAroundTime = (scale: number, centerTimeS: number) => {
    if (!audioData) return;
    const cur = viewRangeRef.current;
    const curSpan = Math.max(0.02, cur.end - cur.start);
    const minSpan = Math.min(0.08, Math.max(0.02, audioData.durationS));
    const nextSpan = Math.max(minSpan, Math.min(audioData.durationS, curSpan * scale));
    const ratio = Math.max(0, Math.min(1, (centerTimeS - cur.start) / curSpan));
    const nextStart = centerTimeS - ratio * nextSpan;
    setViewRange(clampViewRange(nextStart, nextStart + nextSpan, audioData.durationS));
  };

  // Desktop mouse wheel zoom centered on pointer position (non-passive so modal doesn't scroll)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !audioData) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      const xSvg = ((e.clientX - rect.left) / rect.width) * svgW;
      const ratio = Math.max(0, Math.min(1, (xSvg - padX) / plotW));
      const cur = viewRangeRef.current;
      const anchorT = cur.start + ratio * Math.max(0.02, cur.end - cur.start);
      const zoomScale = e.deltaY > 0 ? 1.22 : 1 / 1.22;
      applyZoomAroundTime(zoomScale, anchorT);
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      svg.removeEventListener('wheel', handleWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioData]);

  const handleWavePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!audioData) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    activePointersRef.current.set(e.pointerId, e.clientX);

    // Two-finger pinch-to-zoom & pan
    if (activePointersRef.current.size >= 2) {
      const xs = Array.from(activePointersRef.current.values());
      const cur = viewRangeRef.current;
      pinchStartRef.current = {
        dist: Math.max(18, Math.abs(xs[1] - xs[0])),
        midX: (xs[0] + xs[1]) * 0.5,
        startS: cur.start,
        endS: cur.end,
      };
      gestureModeRef.current = 'pinch';
      panStartRef.current = null;
      setDraggingMarker(null);
      return;
    }

    // Single pointer: check if directly grabbing T1 or T2 marker handle
    const xSvg = clientXToSvgX(e.clientX);
    const t1Visible = t1Sec >= viewStartS && t1Sec <= viewEndS;
    const t2Visible = t2Sec >= viewStartS && t2Sec <= viewEndS;
    const d1 = t1Visible ? Math.abs(xSvg - timeToX(t1Sec)) : Infinity;
    const d2 = t2Visible ? Math.abs(xSvg - timeToX(t2Sec)) : Infinity;
    const hitRadiusSvg = 34;

    if (Math.min(d1, d2) <= hitRadiusSvg) {
      const target: 't1' | 't2' = d1 <= d2 ? 't1' : 't2';
      gestureModeRef.current = target;
      panStartRef.current = null;
      setActiveMarker(target);
      setDraggingMarker(target);
      const t = clientXToTime(e.clientX);
      if (target === 't1') setT1Sec(t);
      else setT2Sec(t);
      return;
    }

    // Otherwise pan if dragged, or snap activeMarker if cleanly tapped
    const cur = viewRangeRef.current;
    gestureModeRef.current = 'pan-or-tap';
    panStartRef.current = {
      clientX: e.clientX,
      startS: cur.start,
      endS: cur.end,
      moved: false,
    };
  };

  const handleWavePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!audioData || !activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, e.clientX);

    if (gestureModeRef.current === 'pinch' && activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const xs = Array.from(activePointersRef.current.values());
      const curDist = Math.max(18, Math.abs(xs[1] - xs[0]));
      const curMidX = (xs[0] + xs[1]) * 0.5;
      const start = pinchStartRef.current;
      const startSpan = Math.max(0.02, start.endS - start.startS);
      const minSpan = Math.min(0.08, Math.max(0.02, audioData.durationS));
      const scale = start.dist / curDist;
      const nextSpan = Math.max(minSpan, Math.min(audioData.durationS, startSpan * scale));

      const startMidRatio = Math.max(0, Math.min(1, (clientXToSvgX(start.midX) - padX) / plotW));
      const curMidRatio = Math.max(0, Math.min(1, (clientXToSvgX(curMidX) - padX) / plotW));
      const anchorT = start.startS + startMidRatio * startSpan;
      const nextStart = anchorT - curMidRatio * nextSpan;
      setViewRange(clampViewRange(nextStart, nextStart + nextSpan, audioData.durationS));
      return;
    }

    if (gestureModeRef.current === 't1' || gestureModeRef.current === 't2') {
      const t = clientXToTime(e.clientX);
      if (gestureModeRef.current === 't1') setT1Sec(t);
      else setT2Sec(t);
      return;
    }

    if (gestureModeRef.current === 'pan-or-tap' && panStartRef.current) {
      const dxPx = e.clientX - panStartRef.current.clientX;
      if (Math.abs(dxPx) > 6) {
        panStartRef.current.moved = true;
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const plotClientW = Math.max(40, (plotW / svgW) * rect.width);
        const startSpan = panStartRef.current.endS - panStartRef.current.startS;
        if (startSpan < audioData.durationS - 0.005) {
          const dt = -(dxPx / plotClientW) * startSpan;
          const nextStart = panStartRef.current.startS + dt;
          setViewRange(clampViewRange(nextStart, nextStart + startSpan, audioData.durationS));
        }
      }
    }
  };

  const handleWavePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (
      e.type === 'pointerup' &&
      gestureModeRef.current === 'pan-or-tap' &&
      panStartRef.current &&
      !panStartRef.current.moved &&
      audioData
    ) {
      const clickedT = clientXToTime(e.clientX);
      if (activeMarker === 't1') setT1Sec(clickedT);
      else setT2Sec(clickedT);
    }

    if (activePointersRef.current.size === 0) {
      gestureModeRef.current = null;
      panStartRef.current = null;
      pinchStartRef.current = null;
      setDraggingMarker(null);
    } else {
      // One finger lifted after pinch: pause gesture cleanly until next touch
      gestureModeRef.current = null;
      pinchStartRef.current = null;
      setDraggingMarker(null);
    }
  };

  const updateOverviewFromClientX = (clientX: number, span: number) => {
    const el = overviewRef.current;
    if (!el || !audioData) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const centerT = ratio * audioData.durationS;
    setViewRange(clampViewRange(centerT - span * 0.5, centerT + span * 0.5, audioData.durationS));
  };

  const handleOverviewPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!audioData) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const span = viewRangeRef.current.end - viewRangeRef.current.start;
    overviewDragRef.current = { pointerId: e.pointerId, span };
    updateOverviewFromClientX(e.clientX, span);
  };

  const handleOverviewPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!overviewDragRef.current || overviewDragRef.current.pointerId !== e.pointerId) return;
    updateOverviewFromClientX(e.clientX, overviewDragRef.current.span);
  };

  const handleOverviewPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (overviewDragRef.current?.pointerId === e.pointerId) {
      overviewDragRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
  };

  const nudgeMarker = (deltaMs: number) => {
    if (!audioData) return;
    const dt = deltaMs / 1000;
    if (activeMarker === 't1') {
      setT1Sec((prev) => Math.max(0, Math.min(audioData.durationS, prev + dt)));
    } else {
      setT2Sec((prev) => Math.max(0, Math.min(audioData.durationS, prev + dt)));
    }
  };

  const handleLogShot = () => {
    if (!acousticResult.isValid) return;
    setShotLog((prev) => [
      ...prev,
      {
        id: Date.now(),
        distanceM: testDistanceM,
        deltaMs: measuredDeltaS * 1000,
        flightMs: acousticResult.trueFlightTimeS * 1000,
        initialSpeedMs: acousticResult.initialSpeedMs,
        initialSpeedFps: acousticResult.initialSpeedFps,
      },
    ]);
  };

  const groupAvgMs = useMemo(() => {
    if (shotLog.length === 0) return null;
    return shotLog.reduce((s, r) => s + r.initialSpeedMs, 0) / shotLog.length;
  }, [shotLog]);

  if (!isOpen) return null;

  const tLow = Math.min(t1Sec, t2Sec);
  const tHigh = Math.max(t1Sec, t2Sec);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="acoustic-chrono-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="acoustic-chrono-title" className="text-base font-semibold text-slate-900">
              声学测速仪（录音时间差反推离弦初速）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              测得初速应用后，会自动校准当前弓的能量模型基准，使换算不同箭头配重的初速更贴合实弓
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭声学测速仪"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Test Geometry */}
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5 bg-slate-50/50">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <label htmlFor="chrono-dist" className="font-medium text-slate-700">
                  测速靶距（建议 18m–30m，中靶声更清晰）
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {testDistanceM} m
                </span>
              </div>
              <input
                id="chrono-dist"
                type="range"
                min={10}
                max={70}
                step={1}
                value={testDistanceM}
                onChange={(e) => {
                  const d = parseInt(e.target.value, 10);
                  setTestDistanceM(d);
                  setMicDistanceM((prev) => Math.min(d, prev));
                }}
                className="precision-slider"
              />
              <div className="flex items-center gap-1.5">
                {[10, 18, 30, 50].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setTestDistanceM(d);
                      setMicDistanceM((prev) => Math.min(d, prev));
                    }}
                    className={`flex-1 py-1 text-xs font-mono tabular-nums rounded border transition-colors ${
                      testDistanceM === d
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {d}m
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <label htmlFor="chrono-mic" className="font-medium text-slate-700">
                  手机/麦克风距射手位置
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {micDistanceM.toFixed(1)} m
                  <span className="text-slate-400 font-normal ml-1.5">
                    (声延迟 {acousticResult.soundDelayBiasS >= 0 ? '+' : ''}
                    {(acousticResult.soundDelayBiasS * 1000).toFixed(1)} ms)
                  </span>
                </span>
              </div>
              <input
                id="chrono-mic"
                type="range"
                min={0}
                max={testDistanceM}
                step={0.5}
                value={micDistanceM}
                onChange={(e) => setMicDistanceM(parseFloat(e.target.value))}
                className="precision-slider"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '射手身旁', val: 0.5 },
                  { label: '靶道中点（零声偏）', val: Number((testDistanceM / 2).toFixed(1)) },
                  { label: '靶位附近', val: Math.max(0, testDistanceM - 1) },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setMicDistanceM(opt.val)}
                    className={`py-1 px-1.5 text-[11px] rounded border transition-colors truncate ${
                      Math.abs(micDistanceM - opt.val) < 0.6
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Capture & Waveform */}
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    开始录音测速
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    停止并分析 ({recordingSec.toFixed(1)}s)
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isRecording}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  导入录音文件
                </button>

                <button
                  type="button"
                  onClick={handleGenerateDemoShot}
                  disabled={isRecording}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  生成模拟演示波形
                </button>
              </div>

              {audioData && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePlaySegment}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    听选段确认
                  </button>
                  <div className="inline-flex items-center rounded border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => applyZoomAroundTime(1 / 1.6, (viewStartS + viewEndS) * 0.5)}
                      aria-label="放大波形"
                      title="放大波形（支持双指捏合/滚轮）"
                      className="p-1.5 text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5 text-[11px] font-mono tabular-nums text-slate-500 border-x border-slate-200">
                      {zoomFactor.toFixed(1)}×
                    </span>
                    <button
                      type="button"
                      onClick={() => applyZoomAroundTime(1.6, (viewStartS + viewEndS) * 0.5)}
                      aria-label="缩小波形"
                      title="缩小波形"
                      disabled={!isZoomedIn}
                      className="p-1.5 text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-35"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setViewRange(computeSelectionFocusRange(t1Sec, t2Sec, audioData.durationS))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                    title="将视野居中并聚焦到 T1–T2 区间"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    聚焦选区
                  </button>
                  {isZoomedIn && (
                    <button
                      type="button"
                      onClick={() => setViewRange({ start: 0, end: audioData.durationS })}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                    >
                      <Maximize2 className="w-3 h-3" />
                      全景
                    </button>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                {errorMsg}
              </div>
            )}

            {isRecording ? (
              <div className="border border-slate-200 rounded-md bg-slate-50 p-6 space-y-3 text-center">
                <div className="flex items-center justify-center gap-2 text-xs font-medium text-red-600">
                  <Volume2 className="w-4 h-4" />
                  <span>正在采集现场声学信号 · 请完成撒放并等待箭矢中靶后点击停止（最长 12s）</span>
                </div>
                <div className="max-w-md mx-auto h-3 bg-slate-200 rounded overflow-hidden">
                  <div
                    className="h-full bg-red-600 transition-transform duration-75 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.02, liveLevel)})` }}
                  />
                </div>
                <div className="font-mono tabular-nums text-xs text-slate-500">
                  已录制 {recordingSec.toFixed(2)} s · 已关闭降噪与自动增益以保留瞬态尖峰
                </div>
              </div>
            ) : audioData ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{audioData.sourceLabel}</span>
                  <span className="font-mono tabular-nums">
                    拖拽 T1/T2 准线校准 · 双指捏合/滚轮缩放 · 空白处拖动平移
                  </span>
                </div>

                <div className="border border-slate-200 rounded-md bg-[#FAFBFC] overflow-hidden">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className={`w-full h-auto select-none touch-none ${
                      draggingMarker ? 'cursor-ew-resize' : isZoomedIn ? 'cursor-grab' : 'cursor-crosshair'
                    }`}
                    onPointerDown={handleWavePointerDown}
                    onPointerMove={handleWavePointerMove}
                    onPointerUp={handleWavePointerUp}
                    onPointerCancel={handleWavePointerUp}
                  >
                    <line
                      x1={padX}
                      y1={svgH / 2}
                      x2={svgW - padX}
                      y2={svgH / 2}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />

                    <rect
                      x={Math.max(padX, timeToX(tLow))}
                      y={16}
                      width={Math.max(
                        0,
                        Math.min(svgW - padX, timeToX(tHigh)) - Math.max(padX, timeToX(tLow))
                      )}
                      height={svgH - 34}
                      fill="rgba(29, 78, 216, 0.08)"
                    />

                    {waveformBars.map((norm, i) => {
                      const x = padX + ((i + 0.5) / waveformBars.length) * plotW;
                      const halfH = Math.max(1.5, norm * (svgH * 0.36));
                      const barT = viewStartS + ((i + 0.5) / waveformBars.length) * viewSpan;
                      const inSpan = barT >= tLow && barT <= tHigh;
                      return (
                        <line
                          key={i}
                          x1={x}
                          y1={svgH / 2 - halfH}
                          x2={x}
                          y2={svgH / 2 + halfH}
                          stroke={inSpan ? '#334155' : '#94A3B8'}
                          strokeWidth={Math.max(1.2, plotW / waveformBars.length - 0.8)}
                        />
                      );
                    })}

                    {playheadSec !== null && playheadSec >= viewStartS && playheadSec <= viewEndS && (
                      <line
                        x1={timeToX(playheadSec)}
                        y1={14}
                        x2={timeToX(playheadSec)}
                        y2={svgH - 18}
                        stroke="#047857"
                        strokeWidth="1.5"
                      />
                    )}

                    {t1Sec >= viewStartS && t1Sec <= viewEndS && (
                      <g>
                        <line
                          x1={timeToX(t1Sec)}
                          y1={14}
                          x2={timeToX(t1Sec)}
                          y2={svgH - 18}
                          stroke="#1D4ED8"
                          strokeWidth="2"
                        />
                        <rect
                          x={timeToX(t1Sec) - 24}
                          y={2}
                          width={48}
                          height={15}
                          rx={2}
                          fill="#1D4ED8"
                        />
                        <text
                          x={timeToX(t1Sec)}
                          y={12.5}
                          textAnchor="middle"
                          className="fill-white text-[9.5px] font-medium"
                        >
                          T1 撒放
                        </text>
                      </g>
                    )}

                    {t2Sec >= viewStartS && t2Sec <= viewEndS && (
                      <g>
                        <line
                          x1={timeToX(t2Sec)}
                          y1={14}
                          x2={timeToX(t2Sec)}
                          y2={svgH - 18}
                          stroke="#DC2626"
                          strokeWidth="2"
                        />
                        <rect
                          x={timeToX(t2Sec) - 24}
                          y={2}
                          width={48}
                          height={15}
                          rx={2}
                          fill="#DC2626"
                        />
                        <text
                          x={timeToX(t2Sec)}
                          y={12.5}
                          textAnchor="middle"
                          className="fill-white text-[9.5px] font-medium"
                        >
                          T2 命中
                        </text>
                      </g>
                    )}

                    {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                      const t = viewStartS + f * viewSpan;
                      return (
                        <text
                          key={f}
                          x={padX + f * plotW}
                          y={svgH - 4}
                          textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
                          className="fill-slate-400 text-[10px] font-mono"
                        >
                          {t.toFixed(2)}s
                        </text>
                      );
                    })}
                  </svg>

                  {/* Mini Full-Clip Overview Navigator when Zoomed In */}
                  {isZoomedIn && (
                    <div className="border-t border-slate-200 bg-white px-2 py-1.5">
                      <svg
                        ref={overviewRef}
                        viewBox={`0 0 ${svgW} 24`}
                        className="w-full h-5 select-none touch-none cursor-ew-resize"
                        onPointerDown={handleOverviewPointerDown}
                        onPointerMove={handleOverviewPointerMove}
                        onPointerUp={handleOverviewPointerUp}
                        onPointerCancel={handleOverviewPointerUp}
                      >
                        <rect x={0} y={4} width={svgW} height={16} rx={3} fill="#F1F5F9" />
                        {/* T1 & T2 markers on full timeline */}
                        <line
                          x1={(t1Sec / audioData.durationS) * svgW}
                          y1={4}
                          x2={(t1Sec / audioData.durationS) * svgW}
                          y2={20}
                          stroke="#1D4ED8"
                          strokeWidth="2"
                        />
                        <line
                          x1={(t2Sec / audioData.durationS) * svgW}
                          y1={4}
                          x2={(t2Sec / audioData.durationS) * svgW}
                          y2={20}
                          stroke="#DC2626"
                          strokeWidth="2"
                        />
                        {/* Current Viewport Window */}
                        <rect
                          x={(viewStartS / audioData.durationS) * svgW}
                          y={2}
                          width={Math.max(14, ((viewEndS - viewStartS) / audioData.durationS) * svgW)}
                          height={20}
                          rx={3}
                          fill="rgba(15, 23, 42, 0.14)"
                          stroke="#334155"
                          strokeWidth="1.2"
                        />
                      </svg>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setActiveMarker('t1')}
                      className={`px-2.5 py-1 rounded transition-colors font-mono tabular-nums ${
                        activeMarker === 't1'
                          ? 'bg-blue-700 text-white font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      微调 T1 撒放 ({(t1Sec * 1000).toFixed(0)} ms)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMarker('t2')}
                      className={`px-2.5 py-1 rounded transition-colors font-mono tabular-nums ${
                        activeMarker === 't2'
                          ? 'bg-red-600 text-white font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      微调 T2 命中 ({(t2Sec * 1000).toFixed(0)} ms)
                    </button>
                  </div>

                  <div className="flex items-center gap-1 font-mono">
                    {[-5, -1, 1, 5].map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => nudgeMarker(ms)}
                        className="px-2 py-1 text-xs bg-white border border-slate-200 hover:border-slate-400 rounded text-slate-700"
                      >
                        {ms > 0 ? `+${ms}ms` : `${ms}ms`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-slate-300 rounded-md bg-slate-50/60 py-8 px-4 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  点击“开始录音测速”录制一箭，或导入已有录音 / 生成演示波形
                </p>
                <p className="text-xs text-slate-500 max-w-xl mx-auto">
                  提示：把手机放在靶道中点时，撒放声与中靶声的传播延迟自动抵消；若放在射手身旁，系统会自动按当前气温（声速{' '}
                  {computeSpeedOfSound(params.temperatureC).toFixed(1)} m/s）扣除声学延迟。
                </p>
              </div>
            )}

            {audioData && (
              <div className="border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 grid grid-cols-2 sm:grid-cols-4 bg-white">
                <div className="p-3.5 space-y-1">
                  <div className="text-[11px] text-slate-500">波形时间差 Δt</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-slate-900">
                    {(measuredDeltaS * 1000).toFixed(1)}
                    <span className="text-xs text-slate-400 font-normal ml-1">ms</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    声速 {acousticResult.speedOfSoundMs.toFixed(1)} m/s
                  </div>
                </div>

                <div className="p-3.5 space-y-1">
                  <div className="text-[11px] text-slate-500">真实飞行时间</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-slate-900">
                    {acousticResult.trueFlightTimeS > 0
                      ? (acousticResult.trueFlightTimeS * 1000).toFixed(1)
                      : '--'}
                    <span className="text-xs text-slate-400 font-normal ml-1">ms</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    已修正 {acousticResult.soundDelayBiasS >= 0 ? '-' : '+'}
                    {Math.abs(acousticResult.soundDelayBiasS * 1000).toFixed(1)} ms
                  </div>
                </div>

                <div className="p-3.5 space-y-1">
                  <div className="text-[11px] text-slate-500">区间平均箭速</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-slate-900">
                    {acousticResult.isValid ? acousticResult.averageSpeedMs.toFixed(1) : '--'}
                    <span className="text-xs text-slate-400 font-normal ml-1">m/s</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {acousticResult.isValid
                      ? `${Math.round(acousticResult.averageSpeedMs * MPS_TO_FPS)} fps`
                      : '区间异常'}
                  </div>
                </div>

                <div className="p-3.5 space-y-1 bg-blue-50/40">
                  <div className="text-[11px] font-medium text-blue-800">反推离弦初速（含阻力补偿）</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-blue-700">
                    {acousticResult.isValid ? Math.round(acousticResult.initialSpeedFps) : '--'}
                    <span className="text-xs font-normal ml-1">fps</span>
                  </div>
                  <div className="text-[11px] font-mono text-blue-900/70">
                    {acousticResult.isValid
                      ? `${acousticResult.initialSpeedMs.toFixed(1)} m/s`
                      : '请校准标记'}
                  </div>
                </div>
              </div>
            )}

            {audioData && acousticResult.warning && (
              <div className="px-3.5 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded">
                {acousticResult.warning}
              </div>
            )}
          </div>

          {shotLog.length > 0 && (
            <div className="p-5 space-y-3 bg-slate-50/40">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  本组多箭测速记录（共 {shotLog.length} 箭）
                </span>
                {groupAvgMs !== null && (
                  <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                    组平均初速：{Math.round(groupAvgMs * MPS_TO_FPS)} fps ({groupAvgMs.toFixed(1)} m/s)
                  </span>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-1.5 px-3">序号</th>
                      <th className="py-1.5 px-3">靶距</th>
                      <th className="py-1.5 px-3">波形 Δt</th>
                      <th className="py-1.5 px-3">真实飞行</th>
                      <th className="py-1.5 px-3">反推离弦初速</th>
                      <th className="py-1.5 px-3 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {shotLog.map((shot, idx) => (
                      <tr key={shot.id}>
                        <td className="py-1.5 px-3 text-slate-500">#{idx + 1}</td>
                        <td className="py-1.5 px-3">{shot.distanceM} m</td>
                        <td className="py-1.5 px-3">{shot.deltaMs.toFixed(1)} ms</td>
                        <td className="py-1.5 px-3">{shot.flightMs.toFixed(1)} ms</td>
                        <td className="py-1.5 px-3 font-medium text-slate-900">
                          {Math.round(shot.initialSpeedFps)} fps ({shot.initialSpeedMs.toFixed(1)} m/s)
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setShotLog((prev) => prev.filter((r) => r.id !== shot.id))}
                            aria-label={`删除第 ${idx + 1} 箭记录`}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleLogShot}
            disabled={!audioData || !acousticResult.isValid}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded-md transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            记入本组求平均
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!groupAvgMs && (!audioData || !acousticResult.isValid)}
              onClick={() => {
                const targetSpeed = groupAvgMs ?? acousticResult.initialSpeedMs;
                if (targetSpeed > 0) {
                  onApplySpeed(Number(targetSpeed.toFixed(2)));
                  onClose();
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {groupAvgMs
                ? `应用并校准能量基准 (${Math.round(groupAvgMs * MPS_TO_FPS)} fps)`
                : acousticResult.isValid && audioData
                ? `应用并校准能量基准 (${Math.round(acousticResult.initialSpeedFps)} fps)`
                : '应用初速到弹道系统'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
