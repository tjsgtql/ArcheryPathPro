import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BallisticParams,
  generateSightTape,
  solveBallistics,
} from './lib/ballistics';
import { DEFAULT_PRESETS, EquipmentPreset } from './lib/presets';
import { ControlDeck } from './components/ControlDeck';
import { TrajectoryStage } from './components/TrajectoryStage';
import { TargetReticle } from './components/TargetReticle';
import { SightTapeTable } from './components/SightTapeTable';
import { AcousticChronographModal } from './components/AcousticChronographModal';

const STORAGE_KEY = 'arrow_trajectory_custom_presets_v1';

function loadCustomPresets(): EquipmentPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [params, setParams] = useState<BallisticParams>(DEFAULT_PRESETS[0].params);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [customPresets, setCustomPresets] = useState<EquipmentPreset[]>(() => loadCustomPresets());
  const [syncZeroToTarget, setSyncZeroToTarget] = useState<boolean>(true);
  const [chronographOpen, setChronographOpen] = useState<boolean>(false);

  // Playback animation state for arrow flight replay
  const [simProgress, setSimProgress] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 0.25>(0.25);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  const solution = useMemo(() => solveBallistics(params), [params]);
  const sightTapeRows = useMemo(() => generateSightTape(params), [params]);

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

  const handleUpdateParams = (patch: Partial<BallisticParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectPreset = (preset: EquipmentPreset) => {
    setParams(preset.params);
    setActivePresetId(preset.id);
    setSyncZeroToTarget(preset.params.targetDistanceM === preset.params.zeroDistanceM);
    setSimProgress(1);
    setIsPlaying(false);
  };

  const handleSaveCustomPreset = (name: string) => {
    const newPreset: EquipmentPreset = {
      id: `custom-${Date.now()}`,
      name,
      category: '自定义配置',
      summary: `${params.initialSpeedMs.toFixed(1)} m/s · ${params.arrowMassGrains} gr · ${params.shaftDiameterMm.toFixed(1)} mm`,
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

  const handleToggleSyncZero = (sync: boolean) => {
    setSyncZeroToTarget(sync);
    if (sync) {
      setParams((prev) => ({ ...prev, zeroDistanceM: prev.targetDistanceM }));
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

  const handleSelectDistanceFromTable = (distanceM: number) => {
    setParams((prev) =>
      syncZeroToTarget
        ? { ...prev, targetDistanceM: distanceM, zeroDistanceM: distanceM }
        : { ...prev, targetDistanceM: distanceM }
    );
  };

  const ringWidthCm = params.targetFaceCm / 20;
  const aimH = solution.recommendedAimPoint.xCm;
  const aimV = solution.recommendedAimPoint.yCm;
  const aimHRings = Math.abs(aimH) / ringWidthCm;
  const aimVRings = Math.abs(aimV) / ringWidthCm;

  const hLabel =
    Math.abs(aimH) < 0.2
      ? '无需左右偏移'
      : `${aimH > 0 ? '向右瞄' : '向左瞄'} ${Math.abs(aimH).toFixed(1)}`;
  const vLabel =
    Math.abs(aimV) < 0.2
      ? '无需高低补偿'
      : `${aimV > 0 ? '向上抬' : '向下压'} ${Math.abs(aimV).toFixed(1)}`;

  const sightH = solution.sightAdjustment.horizontalMm;
  const sightV = solution.sightAdjustment.verticalMm;

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            箭道 · ArrowTrajectory
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#trajectory-view"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              弹道视图
            </a>
            <a
              href="#aim-reticle"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              靶面瞄点
            </a>
            <a
              href="#sight-tape"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              全距刻度表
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

      {/* Main Split Ballistic Console */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-[356px_minmax(0,1fr)] gap-5 items-start">
          {/* Left Parameter Deck */}
          <ControlDeck
            params={params}
            solution={solution}
            activePresetId={activePresetId}
            customPresets={customPresets}
            syncZeroToTarget={syncZeroToTarget}
            onUpdateParams={handleUpdateParams}
            onSelectPreset={handleSelectPreset}
            onSaveCustomPreset={handleSaveCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onToggleSyncZero={handleToggleSyncZero}
            onResetWind={() => handleUpdateParams({ windSpeedMs: 0 })}
            onOpenChronograph={() => setChronographOpen(true)}
          />

          {/* Right Optical Stage & Telemetry Column */}
          <div className="space-y-5 min-w-0">
            {/* 4-Column Precision Metric Ribbon (Hairline separated, zero pills) */}
            <section
              aria-label="实时瞄点与弹道核心读数"
              className="bg-white border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
            >
              {/* KPI 1: Horizontal Aim Compensation */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">建议水平压风瞄点</div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {hLabel}
                  </span>
                  {Math.abs(aimH) >= 0.2 && (
                    <span className="text-xs font-mono text-slate-500">cm</span>
                  )}
                </div>
                <div className="text-xs font-mono tabular-nums text-emerald-700">
                  约 {aimHRings.toFixed(1)} 环 · 直瞄落点 {solution.centerAimImpact.scoreLabel}
                </div>
              </div>

              {/* KPI 2: Vertical Aim Compensation */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">建议高低补偿瞄点</div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {vLabel}
                  </span>
                  {Math.abs(aimV) >= 0.2 && (
                    <span className="text-xs font-mono text-slate-500">cm</span>
                  )}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  约 {aimVRings.toFixed(1)} 环 · 顺逆风影响{' '}
                  {solution.windVerticalShiftCm >= 0 ? '+' : ''}
                  {solution.windVerticalShiftCm.toFixed(1)} cm
                </div>
              </div>

              {/* KPI 3: Sight Pin Micrometer Adjustment */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">瞄具追箭微调参考</div>
                <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 pt-1">
                  左右 {Math.abs(sightH) < 0.05 ? '0.0' : `${sightH > 0 ? '右移' : '左移'} ${Math.abs(sightH).toFixed(1)}`} mm
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  高低 {Math.abs(sightV) < 0.05 ? '0.0' : `${sightV > 0 ? '上移' : '下移'} ${Math.abs(sightV).toFixed(1)}`} mm · 约{' '}
                  {Math.abs(solution.sightAdjustment.horizontalClicks)}/{Math.abs(solution.sightAdjustment.verticalClicks)} 格
                </div>
              </div>

              {/* KPI 4: Flight Time, Velocity & Energy */}
              <div className="p-4 space-y-1">
                <div className="text-xs text-slate-500">飞行时间与末端存速</div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                    {solution.flightTimeS.toFixed(2)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">s</span>
                  <span className="text-slate-300 mx-1">/</span>
                  <span className="text-base font-semibold font-mono tabular-nums text-slate-800">
                    {solution.terminalSpeedMs.toFixed(1)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">m/s</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  末端动能 {solution.kineticEnergyJ.toFixed(1)} J · 冲量 {solution.momentumNs.toFixed(2)} N·s
                </div>
              </div>
            </section>

            {/* Primary Optical Stage: Trajectory Profile + WA Target Face Reticle */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(310px,1fr)] gap-5 items-stretch">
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

              <TargetReticle
                params={params}
                solution={solution}
                simProgress={simProgress}
              />
            </div>

            {/* Bottom Multi-Distance Sight Tape & Wind Drift Table */}
            <SightTapeTable
              params={params}
              rows={sightTapeRows}
              onSelectDistance={handleSelectDistanceFromTable}
            />
          </div>
        </div>
      </main>

      {/* Acoustic Chronograph Modal */}
      <AcousticChronographModal
        isOpen={chronographOpen}
        params={params}
        onClose={() => setChronographOpen(false)}
        onApplySpeed={(initialSpeedMs) => handleUpdateParams({ initialSpeedMs })}
      />

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>箭道 ArrowTrajectory · 四阶龙格-库塔（RK4）三维空气动力学箭道估算</span>
          <span>模拟数据仅供靶场瞄点估算与风偏训练参考，实射请结合弓箭调校与现场阵风修正</span>
        </div>
      </footer>
    </div>
  );
}
