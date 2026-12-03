import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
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
  BallisticParams,
  computeSpeedOfSound,
  detectShotPeaks,
  MPS_TO_FPS,
  solveAcousticSpeed,
  solveBallistics,
} from '../lib/ballistics';

interface AcousticChronographModalProps {
  isOpen: boolean;
  params: BallisticParams;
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

  // Audio recording / loaded buffer state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [liveLevel, setLiveLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioData, setAudioData] = useState<AudioData | null>(null);

  // Waveform selection markers (in seconds)
  const [t1Sec, setT1Sec] = useState(0);
  const [t2Sec, setT2Sec] = useState(0);
  const [activeMarker, setActiveMarker] = useState<'t1' | 't2'>('t1');
  const [zoomed, setZoomed] = useState(false);
  const [draggingMarker, setDraggingMarker] = useState<'t1' | 't2' | null>(null);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);

  // Multi-shot log
  const [shotLog, setShotLog] = useState<RecordedShot[]>([]);

  // Refs for Web Audio capture and playback
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const playSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playRafRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync test distance when modal opens
  useEffect(() => {
    if (isOpen) {
      const clampedDist = Math.min(90, Math.max(10, params.targetDistanceM));
      setTestDistanceM(clampedDist);
      setMicDistanceM((prev) => Math.min(clampedDist, prev));
    }
  }, [isOpen, params.targetDistanceM]);

  // Clean up audio streams when closing or unmounting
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

  // Physical search bounds for auto peak detection
  const { minExpectedDeltaS, maxExpectedDeltaS } = useMemo(() => {
    const c = computeSpeedOfSound(params.temperatureC);
    const delay = (testDistanceM - 2 * Math.min(testDistanceM, micDistanceM)) / c;
    // Plausible bow speeds: 120 m/s (fastest) down to 32 m/s (slowest)
    const minFlight = testDistanceM / 120;
    const maxFlight = testDistanceM / 32;
    return {
      minExpectedDeltaS: Math.max(0.05, minFlight + delay),
      maxExpectedDeltaS: Math.max(0.25, maxFlight + delay),
    };
  }, [testDistanceM, micDistanceM, params.temperatureC]);

  const loadDecodedBuffer = (samples: Float32Array, sampleRate: number, sourceLabel: string) => {
    const durationS = samples.length / sampleRate;
    const peaks = detectShotPeaks(samples, sampleRate, minExpectedDeltaS, maxExpectedDeltaS);
    setAudioData({ samples, sampleRate, durationS, sourceLabel });
    setT1Sec(peaks.t1Sec);
    setT2Sec(peaks.t2Sec);
    setZoomed(durationS > 2.2);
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

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current && audioCtxRef.current.state !== 'closed'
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

        // Compute quick peak meter for visual feedback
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
          ? '未获得麦克风权限。请在浏览器地址栏允许麦克风访问，或点击“导入录音文件”/“生成演示波形”体验测速。'
          : '无法启动麦克风录音（当前设备可能无可用麦克风）。你可以导入手机录音文件或点击“生成演示波形”测试。';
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioCtxRef.current && audioCtxRef.current.state !== 'closed'
        ? audioCtxRef.current
        : new AudioCtx();
      audioCtxRef.current = ctx;

      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      // Mix down to mono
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

  /** Synthesize a physically realistic bow release + target impact shot using current bow settings */
  const handleGenerateDemoShot = () => {
    setErrorMsg(null);
    stopCaptureResources();

    const sampleRate = 44100;
    const simSol = solveBallistics({
      ...params,
      targetDistanceM: testDistanceM,
      zeroDistanceM: testDistanceM,
      slopeDeg: 0,
    });
    const c = computeSpeedOfSound(params.temperatureC);
    const soundDelay = (testDistanceM - 2 * Math.min(testDistanceM, micDistanceM)) / c;
    // Add slight realistic shot-to-shot variation (+/- 1.5%)
    const jitter = 1 + (Math.random() - 0.5) * 0.03;
    const trueDeltaS = Math.max(0.08, simSol.flightTimeS * jitter + soundDelay);

    const tRelease = 0.42;
    const tImpact = tRelease + trueDeltaS;
    const durationS = Math.max(1.8, tImpact + 0.55);
    const totalSamples = Math.floor(durationS * sampleRate);
    const samples = new Float32Array(totalSamples);

    // Subtle outdoor range wind noise floor
    for (let i = 0; i < totalSamples; i++) {
      samples[i] = (Math.random() * 2 - 1) * 0.012;
    }

    // 1. Bowstring release twang at tRelease (sharp click + damped 190Hz/380Hz string vibration)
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

    // 2. Target foam/straw thud at tImpact (low-frequency damped thump, attenuated by distance)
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

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = audioCtxRef.current && audioCtxRef.current.state !== 'closed'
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

  // Measured interval and physics speed inversion
  const measuredDeltaS = Math.max(0, Math.abs(t2Sec - t1Sec));
  const acousticResult = useMemo(
    () => solveAcousticSpeed(params, testDistanceM, micDistanceM, measuredDeltaS),
    [params, testDistanceM, micDistanceM, measuredDeltaS]
  );

  // Waveform visible time window
  const { viewStartS, viewEndS } = useMemo(() => {
    if (!audioData) return { viewStartS: 0, viewEndS: 1 };
    if (!zoomed) return { viewStartS: 0, viewEndS: audioData.durationS };
    const low = Math.min(t1Sec, t2Sec);
    const high = Math.max(t1Sec, t2Sec);
    const span = Math.max(0.25, high - low);
    const pad = span * 0.45;
    const s = Math.max(0, low - pad);
    const e = Math.min(audioData.durationS, high + pad);
    return { viewStartS: s, viewEndS: Math.max(s + 0.1, e) };
  }, [audioData, zoomed, t1Sec, t2Sec]);

  // Downsample visible waveform into crisp min/max vertical bars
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
  const viewSpan = Math.max(0.05, viewEndS - viewStartS);

  const timeToX = (t: number) => padX + ((t - viewStartS) / viewSpan) * plotW;
  const clientXToTime = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || !audioData) return 0;
    const rect = svg.getBoundingClientRect();
    const xSvg = ((clientX - rect.left) / rect.width) * svgW;
    const ratio = (xSvg - padX) / plotW;
    const t = viewStartS + ratio * viewSpan;
    return Math.max(0, Math.min(audioData.durationS, t));
  };

  const handleWavePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!audioData) return;
    const clickedT = clientXToTime(e.clientX);
    const dist1 = Math.abs(clickedT - t1Sec);
    const dist2 = Math.abs(clickedT - t2Sec);
    const target: 't1' | 't2' = dist1 <= dist2 ? 't1' : 't2';
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveMarker(target);
    setDraggingMarker(target);
    if (target === 't1') setT1Sec(clickedT);
    else setT2Sec(clickedT);
  };

  const handleWavePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingMarker || !audioData) return;
    const t = clientXToTime(e.clientX);
    if (draggingMarker === 't1') setT1Sec(t);
    else setT2Sec(t);
  };

  const handleWavePointerUp = () => {
    setDraggingMarker(null);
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
              录制撒放与中靶声音，自动扣除声速传播延迟并结合当前箭支风阻反推真实离弦初速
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

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Step 1: Test Geometry (Distance + Mic Placement) */}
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
                max={90}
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

          {/* Step 2: Capture Controls & Oscilloscope Waveform */}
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
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePlaySegment}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    听选段确认
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
                  >
                    {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                    {zoomed ? '全景波形' : '局部放大'}
                  </button>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                {errorMsg}
              </div>
            )}

            {/* Live Recording Meter OR Interactive Waveform */}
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
                  已录制 {recordingSec.toFixed(2)} s · 采样已关闭降噪与自动增益以保留瞬态尖峰
                </div>
              </div>
            ) : audioData ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{audioData.sourceLabel}</span>
                  <span className="font-mono tabular-nums">
                    在波形上点击或拖拽蓝色 T1（撒放）与红色 T2（命中）准线校准起点
                  </span>
                </div>

                <div className="border border-slate-200 rounded-md bg-[#FAFBFC] overflow-hidden">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-auto select-none touch-none cursor-crosshair"
                    onPointerDown={handleWavePointerDown}
                    onPointerMove={handleWavePointerMove}
                    onPointerUp={handleWavePointerUp}
                    onPointerCancel={handleWavePointerUp}
                  >
                    {/* Center zero axis */}
                    <line
                      x1={padX}
                      y1={svgH / 2}
                      x2={svgW - padX}
                      y2={svgH / 2}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />

                    {/* Highlighted flight window between T1 and T2 */}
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

                    {/* Amplitude bars */}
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

                    {/* Playhead */}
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

                    {/* T1 Release Marker */}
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

                    {/* T2 Impact Marker */}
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

                    {/* Time axis labels */}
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
                </div>

                {/* Millisecond Fine-Nudge Bar */}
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
                  提示：把手机放在靶道中点时，撒放声与中靶声的传播延迟自动抵消，测速误差最小；若放在射手身旁，系统会自动按当前气温（声速 {computeSpeedOfSound(params.temperatureC).toFixed(1)} m/s）扣除回声延迟。
                </p>
              </div>
            )}

            {/* Step 3: Live Acoustic Speed Inversion Readout */}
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
                  <div className="text-[11px] font-medium text-blue-800">反推离弦初速（含风阻补偿）</div>
                  <div className="text-lg font-mono tabular-nums font-bold text-blue-700">
                    {acousticResult.isValid ? Math.round(acousticResult.initialSpeedFps) : '--'}
                    <span className="text-xs font-normal ml-1">fps</span>
                  </div>
                  <div className="text-[11px] font-mono text-blue-900/70">
                    {acousticResult.isValid ? `${acousticResult.initialSpeedMs.toFixed(1)} m/s` : '请校准标记'}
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

          {/* Step 4: Multi-Shot Averaging Log */}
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

        {/* Footer Actions */}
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
                ? `应用组平均初速 (${Math.round(groupAvgMs * MPS_TO_FPS)} fps)`
                : acousticResult.isValid && audioData
                ? `应用当前初速 (${Math.round(acousticResult.initialSpeedFps)} fps)`
                : '应用初速到弹道系统'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
