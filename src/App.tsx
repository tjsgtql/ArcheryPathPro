import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeTheoreticalBowSpeedMs,
  GapBallisticParams,
  generateGapRangeCard,
  generateWeightComparison,
  solveGapBallistics,
} from './lib/ballistics';
import { DEFAULT_PRESETS, EquipmentPreset } from './lib/presets';
import { ControlDeck } from './components/ControlDeck';
import { WeightGapComparisonChart } from './components/WeightGapComparisonChart';
import { TargetReticle } from './components/TargetReticle';
import { TrajectoryStage } from './components/TrajectoryStage';
import { SightTapeTable } from './components/SightTapeTable';
import { AcousticChronographModal } from './components/AcousticChronographModal';

const STORAGE_KEY = 'arrow_trajectory_gap_presets_v2';

function loadCustomPresets(): EquipmentPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p: EquipmentPreset) => ({
      ...p,
      params: {
        ...DEFAULT_PRESETS[0].params,
        ...p.params,
      },
    }));
  } catch {
    return [];
  }
}

export default function App() {
  const [params, setParams] = useState<GapBallisticParams>(DEFAULT_PRESETS[0].params);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [customPresets, setCustomPresets] = useState<EquipmentPreset[]>(() => loadCustomPresets());
  const [chronographOpen, setChronographOpen] = useState<boolean>(false);

  // Playback animation state for arrow flight replay
  const [simProgress, setSimProgress] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 0.25>(0.25);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  const solution = useMemo(() => solveGapBallistics(params), [params]);
  const weightSeries = useMemo(
    () => generateWeightComparison(params, [100, 200, 300, 400, 500]),
    [params]
  );
  const rangeCardRows = useMemo(
    () => generateGapRangeCard(params, solution),
    [params, solution]
  );

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameRef.current = null;
      return;
    }

    const step = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtSec = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;

      const totalFlight = Math.max(0.18, solution.flightTimeS);
      const deltaProgress = (dtSec * playbackSpeed) / totalFlight;

      setSimProgress((prev) => {
        const next = prev + deltaProgress;
        if (next >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, playbackSpeed, solution.flightTimeS]);

  const handleUpdateParams = (patch: Partial<GapBallisticParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  /** Calibrate speed from manual slider or acoustic chronograph via efficiency multiplier */
  const handleCalibrateSpeed = (newSpeedMs: number) => {
    setParams((prev) => {
      const theory = Math.max(10, computeTheoreticalBowSpeedMs(prev));
      const factor = Math.max(0.65, Math.min(1.45, newSpeedMs / theory));
      return {
        ...prev,
        manualSpeedMs: newSpeedMs,
        speedCalibrationFactor: Number(factor.toFixed(4)),
      };
    });
  };

  const handleSelectPreset = (preset: EquipmentPreset) => {
    setParams(preset.params);
    setActivePresetId(preset.id);
    setSimProgress(1);
    setIsPlaying(false);
  };

  const handleSaveCustomPreset = (name: string) => {
    const newPreset: EquipmentPreset = {
      id: `custom-${Date.now()}`,
      name,
      category: '自定义配置',
      summary: `${params.pointWeightGrains}gr箭头 · ${Math.round(solution.effectiveSpeedFps)}fps · 眼尾距${params.eyeToNockCm}cm`,
      params: { ...params },
    };
    const updated = [...customPresets, newPreset];
    setCustomPresets(updated);
    setActivePresetId(newPreset.id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleDeleteCustomPreset = (id: string) => {
    const updated = customPresets.filter((p) => p.id !== id);
    setCustomPresets(updated);
    if (activePresetId === id) {
      setActivePresetId(DEFAULT_PRESETS[0].id);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleTriggerLaunch = () => {
    setSimProgress(0);
    setIsPlaying(true);
  };

  const handleTogglePlay = () => {
    if (simProgress >= 1) {
      setSimProgress(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((v) => !v);
    }
  };

  const aimDirLabel =
    Math.abs(solution.aimYCm) < 1
      ? '实瞄黄心'
      : solution.aimYCm < 0
      ? `靶心下 ${(Math.abs(solution.aimYCm) / 100).toFixed(2)}`
      : `靶心上 ${(Math.abs(solution.aimYCm) / 100).toFixed(2)}`;

  const gapDiff18vs30Cm = Math.abs(solution.gapAt30mCm - solution.gapAt18mCm);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 lg:static shrink-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            箭道 · ArrowTrajectory
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#weight-comparison"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              配重差距对比
            </a>
            <a
              href="#aim-reticle"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              靶架瞄点
            </a>
            <a
              href="#trajectory-view"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              弹道剖面
            </a>
            <button
              type="button"
              onClick={() => setChronographOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              录音测速
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleTriggerLaunch}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              发射模拟
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Ballistic Console with Independent Left/Right Scroll on Desktop */}
      <main
        id="top"
        className="flex-1 lg:min-h-0 lg:overflow-hidden max-w-[1440px] w-full mx-auto px-4 sm:px-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-[364px_minmax(0,1fr)] gap-5 lg:h-full">
          {/* Left Independent Scroll Column */}
          <div className="py-5 lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:pr-1 pane-scroll">
            <ControlDeck
              params={params}
              solution={solution}
              activePresetId={activePresetId}
              customPresets={customPresets}
              onUpdateParams={handleUpdateParams}
              onCalibrateSpeed={handleCalibrateSpeed}
              onSelectPreset={handleSelectPreset}
              onSaveCustomPreset={handleSaveCustomPreset}
              onDeleteCustomPreset={handleDeleteCustomPreset}
              onOpenChronograph={() => setChronographOpen(true)}
            />
          </div>

          {/* Right Independent Scroll Optical Analysis Stage */}
          <div className="pb-5 lg:py-5 lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:pr-1 pane-scroll space-y-5 min-w-0">
            {/* 4-Column Tabular KPI Strip */}
            <section
              aria-label="差距瞄准核心计算结果"
              className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
            >
              {/* KPI 1: Current Distance Gap */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">
                  {params.targetDistanceM}m 箭头压住位置（差距）
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-blue-700">
                    {aimDirLabel}
                  </span>
                  {Math.abs(solution.aimYCm) >= 1 && (
                    <span className="text-xs font-mono text-slate-500">m</span>
                  )}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  {solution.aimHeightAboveGroundCm >= 0
                    ? `瞄点距地面约 ${solution.aimHeightAboveGroundCm.toFixed(0)} cm`
                    : `低于地面 ${Math.abs(solution.aimHeightAboveGroundCm).toFixed(0)} cm`}
                </div>
              </div>

              {/* KPI 2: Point-On Distance (归零距离) */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">实瞄归零距离（Point-On）</div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {solution.pointOnDistanceM !== null
                      ? solution.pointOnDistanceM.toFixed(1)
                      : '> 120'}
                  </span>
                  <span className="text-xs font-mono text-slate-500">m</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-700">
                  最大差距峰顶 下 {(solution.maxGapBelowCm / 100).toFixed(2)}m @ {solution.maxGapDistanceM}m
                </div>
              </div>

              {/* KPI 3: 18m vs 30m Gap Snapshot */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">18m 与 30m 差距速览</div>
                <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 pt-1">
                  18m {solution.gapAt18mCm < 0 ? '下' : '上'} {(Math.abs(solution.gapAt18mCm) / 100).toFixed(2)}m
                  <span className="text-slate-300 mx-1.5">·</span>
                  30m {solution.gapAt30mCm < 0 ? '下' : '上'} {(Math.abs(solution.gapAt30mCm) / 100).toFixed(2)}m
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  两距落差 {gapDiff18vs30Cm.toFixed(0)} cm · 眼尾距 {params.eyeToNockCm.toFixed(1)} cm
                </div>
              </div>

              {/* KPI 4: Speed & FOC */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">
                  {params.pointWeightGrains}gr 配重初速与 FOC
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {Math.round(solution.effectiveSpeedFps)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">fps</span>
                  <span className="text-slate-300 mx-1">/</span>
                  <span className="text-base font-semibold font-mono tabular-nums text-slate-800">
                    {solution.foc.focPct.toFixed(1)}%
                  </span>
                  <span className="text-xs font-mono text-slate-500">FOC</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  {solution.effectiveSpeedMs.toFixed(1)} m/s · 总重 {solution.foc.totalMassGrains} gr ·{' '}
                  {solution.foc.statusLabel}
                </div>
              </div>
            </section>

            {/* Primary Dual Stage: Multi-Weight Gap Curves + Extended Target Stand View */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(310px,1fr)] gap-5 items-stretch">
              <WeightGapComparisonChart
                params={params}
                series={weightSeries}
                onSelectPointWeight={(pw) => handleUpdateParams({ pointWeightGrains: pw })}
              />

              <TargetReticle
                params={params}
                solution={solution}
                simProgress={simProgress}
              />
            </div>

            {/* Side-View Gap Geometry & Trajectory Profile */}
            <TrajectoryStage
              params={params}
              solution={solution}
              simProgress={simProgress}
              isPlaying={isPlaying}
              playbackSpeed={playbackSpeed}
              onTogglePlay={handleTogglePlay}
              onReplay={handleTriggerLaunch}
              onChangePlaybackSpeed={setPlaybackSpeed}
            />

            {/* Full-Distance Gap Range Card */}
            <SightTapeTable
              params={params}
              solution={solution}
              rows={rangeCardRows}
              onSelectDistance={(d) => handleUpdateParams({ targetDistanceM: d })}
            />

            {/* Quiet Footer inside right scroll stage */}
            <footer className="border-t border-slate-200 pt-4 pb-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span>箭道 ArrowTrajectory · 差距瞄准法（Gap Shooting）箭道与箭头配重估算系统</span>
              <span>模拟基于静风四阶龙格-库塔（RK4）空气动力学与弓能量守恒模型，实射请结合靠位一致性复核</span>
            </footer>
          </div>
        </div>
      </main>

      {/* Acoustic Chronograph Modal */}
      <AcousticChronographModal
        isOpen={chronographOpen}
        params={params}
        onClose={() => setChronographOpen(false)}
        onApplySpeed={handleCalibrateSpeed}
      />
    </div>
  );
}
