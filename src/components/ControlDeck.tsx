import React, { useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Mic,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  BOW_TYPE_SPECS,
  BowType,
  computeBowStoredEnergyJ,
  FletchingType,
  FPS_TO_MPS,
  GapBallisticParams,
  GapBallisticSolution,
  getTotalArrowMassGrains,
  INCH_TO_CM,
  MPS_TO_FPS,
  solveEyeToNockFromObservedGap,
  TargetFaceSize,
} from '../lib/ballistics';
import {
  DEFAULT_PRESETS,
  EquipmentPreset,
  QUICK_DISTANCES,
  QUICK_POINT_WEIGHTS,
  TARGET_FACES,
} from '../lib/presets';

interface ControlDeckProps {
  params: GapBallisticParams;
  solution: GapBallisticSolution;
  activePresetId: string;
  customPresets: EquipmentPreset[];
  onUpdateParams: (patch: Partial<GapBallisticParams>) => void;
  onCalibrateSpeed: (newSpeedMs: number) => void;
  onSelectPreset: (preset: EquipmentPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onOpenChronograph: () => void;
}

export const ControlDeck: React.FC<ControlDeckProps> = ({
  params,
  solution,
  activePresetId,
  customPresets,
  onUpdateParams,
  onCalibrateSpeed,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onOpenChronograph,
}) => {
  const [speedUnit, setSpeedUnit] = useState<'fps' | 'ms'>('fps');
  const [showReverseCal, setShowReverseCal] = useState(false);
  const [obsDistM, setObsDistM] = useState<number>(18);
  const [obsGapM, setObsGapM] = useState<number>(1.2);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [savingName, setSavingName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const allPresets = [...DEFAULT_PRESETS, ...customPresets];
  const totalMassGr = getTotalArrowMassGrains(params);

  const displaySpeed =
    speedUnit === 'fps'
      ? Math.round(solution.effectiveSpeedFps)
      : Number(solution.effectiveSpeedMs.toFixed(1));

  const handleSpeedSlider = (val: number) => {
    const ms = speedUnit === 'fps' ? val * FPS_TO_MPS : val;
    onCalibrateSpeed(ms);
  };

  const handleReverseCalibrate = (e: React.FormEvent) => {
    e.preventDefault();
    const clampedD = Math.max(5, Math.min(80, obsDistM));
    const clampedGapCm = Math.max(-50, Math.min(300, obsGapM * 100));
    const solvedH = solveEyeToNockFromObservedGap(params, clampedD, clampedGapCm);
    const boundedH = Math.max(3.0, Math.min(18.0, solvedH));
    onUpdateParams({ eyeToNockCm: boundedH });
    setShowReverseCal(false);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = savingName.trim();
    if (!trimmed) return;
    onSaveCustomPreset(trimmed);
    setSavingName('');
    setShowSaveInput(false);
  };

  const arrowLengthInches = (params.arrowLengthCm / INCH_TO_CM).toFixed(1);
  const storedEnergyJ = computeBowStoredEnergyJ(params);
  const gpp = totalMassGr / Math.max(1, params.drawWeightLbs);
  const isCalibrated = Math.abs(params.speedCalibrationFactor - 1) > 0.005;

  return (
    <aside
      id="equipment-panel"
      className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200"
    >
      {/* Section 0: Equipment Presets */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">差距瞄装备预设</h2>
          <button
            type="button"
            onClick={() => setShowSaveInput((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            保存配置
          </button>
        </div>

        {showSaveInput && (
          <form onSubmit={handleSaveSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={savingName}
              onChange={(e) => setSavingName(e.target.value)}
              placeholder="输入预设名称，如 38磅美猎 150gr"
              maxLength={24}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800 whitespace-nowrap"
            >
              保存
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {allPresets.map((preset) => {
            const isSelected = activePresetId === preset.id;
            const isCustom = !DEFAULT_PRESETS.some((d) => d.id === preset.id);
            return (
              <div key={preset.id} className="relative group">
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`w-full text-left px-2.5 py-2 rounded border text-xs transition-colors truncate ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 font-medium'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-white'
                  } ${isCustom ? 'pr-7' : ''}`}
                  title={preset.summary}
                >
                  {preset.name}
                </button>
                {isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(preset.id)}
                    aria-label={`删除预设 ${preset.name}`}
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded ${
                      isSelected
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-400 hover:text-red-600'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 0.5: Bow Draw Weight, Draw Length & Type */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">弓具参数（弓型与磅数）</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            储能 {storedEnergyJ.toFixed(1)} J · {gpp.toFixed(1)} GPP
          </span>
        </div>

        {/* Bow Architecture */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'hunting', label: '美猎反曲' },
              { id: 'ilf', label: '现代光弓' },
              { id: 'trad', label: '传统/长弓' },
            ] as Array<{ id: BowType; label: string }>
          ).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() =>
                onUpdateParams({
                  bowType: b.id,
                  virtualLimbMassGrains: BOW_TYPE_SPECS[b.id].defaultLimbMassGr,
                })
              }
              className={`py-1.5 text-xs rounded border transition-colors whitespace-nowrap ${
                params.bowType === b.id
                  ? 'bg-slate-900 text-white border-slate-900 font-medium'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        {/* Draw Weight (lbs) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="draw-weight-slider" className="font-medium text-slate-700">
              实拉磅数
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={18}
                max={75}
                step={1}
                value={params.drawWeightLbs}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v)) {
                    onUpdateParams({ drawWeightLbs: Math.max(18, Math.min(75, v)) });
                  }
                }}
                aria-label="实拉磅数"
                className="w-14 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded focus:outline-none focus:border-blue-600"
              />
              <span className="font-mono text-slate-500">lbs</span>
            </div>
          </div>
          <input
            id="draw-weight-slider"
            type="range"
            min={18}
            max={70}
            step={1}
            value={params.drawWeightLbs}
            onChange={(e) => onUpdateParams({ drawWeightLbs: parseInt(e.target.value, 10) })}
            className="precision-slider"
          />
        </div>

        {gpp < 7.5 && (
          <p className="text-[11px] text-amber-700">
            当前箭重比仅 {gpp.toFixed(1)} GPP（&lt;7.5），传统/美猎弓使用过轻箭易伤弓片，建议适当增重。
          </p>
        )}
      </div>

      {/* Section 1: Arrow Point Weight, Mass Breakdown & FOC */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">箭头配重与重心（FOC）</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            总重 {totalMassGr} gr ({solution.foc.totalMassGrams.toFixed(1)} g)
          </span>
        </div>

        {/* Arrow Point + Brass Insert Weight */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="point-weight-slider" className="font-medium text-slate-700">
              前端总重（箭头 + 铜座）
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={50}
                max={500}
                step={5}
                value={params.pointWeightGrains}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onUpdateParams({ pointWeightGrains: Math.max(50, Math.min(500, v)) });
                  }
                }}
                aria-label="前端总配重格令数"
                className="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-semibold text-blue-700 bg-slate-50 border border-slate-300 rounded focus:outline-none focus:border-blue-600"
              />
              <span className="font-mono text-slate-500">gr</span>
              <span className="font-mono tabular-nums text-slate-400">
                ({(params.pointWeightGrains * 0.06479891).toFixed(1)}g)
              </span>
            </div>
          </div>
          <input
            id="point-weight-slider"
            type="range"
            min={50}
            max={500}
            step={5}
            value={params.pointWeightGrains}
            onChange={(e) =>
              onUpdateParams({ pointWeightGrains: parseInt(e.target.value, 10) })
            }
            className="precision-slider"
          />
          <div className="grid grid-cols-4 gap-1">
            {QUICK_POINT_WEIGHTS.map((pw) => (
              <button
                key={pw}
                type="button"
                onClick={() => onUpdateParams({ pointWeightGrains: pw })}
                className={`py-1 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap ${
                  params.pointWeightGrains === pw
                    ? 'bg-blue-700 text-white border-blue-700 font-medium'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                }`}
              >
                {pw}gr
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            含箭头、铜/铝内插座与护头环（铜座合并计入误差 &lt;0.6% FOC）。
          </p>
        </div>

        {/* Shaft + Rear Weight Breakdown */}
        <div className="space-y-2 pt-0.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="shaft-weight-slider" className="text-slate-600">
                  纯裸杆重
                </label>
                <span className="font-mono tabular-nums text-slate-900">{params.shaftGrains} gr</span>
              </div>
              <input
                id="shaft-weight-slider"
                type="range"
                min={150}
                max={480}
                step={5}
                value={params.shaftGrains}
                onChange={(e) => onUpdateParams({ shaftGrains: parseInt(e.target.value, 10) })}
                className="precision-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <label htmlFor="rear-weight-slider" className="text-slate-600">
                  尾端（羽+尾+尾座）
                </label>
                <span className="font-mono tabular-nums text-slate-900">{params.rearGrains} gr</span>
              </div>
              <input
                id="rear-weight-slider"
                type="range"
                min={10}
                max={80}
                step={1}
                value={params.rearGrains}
                onChange={(e) => onUpdateParams({ rearGrains: parseInt(e.target.value, 10) })}
                className="precision-slider"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            纯裸杆仅算截杆后的杆身（GPI×英寸），不含箭头、箭头座与箭尾座；三段相加即整箭总重。
          </p>
        </div>

        {/* FOC Live Readout Strip */}
        <div className="pt-2.5 border-t border-slate-100 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600">估算前置重心（FOC）</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {solution.foc.focPct.toFixed(1)}%
              <span className="text-slate-400 font-normal mx-1.5">·</span>
              <span
                className={`font-sans ${
                  solution.foc.focPct > 20
                    ? 'text-amber-700'
                    : solution.foc.focPct >= 10
                    ? 'text-emerald-700'
                    : 'text-slate-700'
                }`}
              >
                {solution.foc.statusLabel}
              </span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">{solution.foc.advice}</p>
        </div>

        {/* Launch Speed (Energy Model + Manual Override + Acoustic Chrono) */}
        <div className="pt-2.5 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <label htmlFor="speed-slider" className="font-medium text-slate-700">
                离弦初速
              </label>
              <button
                type="button"
                onClick={onOpenChronograph}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap"
              >
                <Mic className="w-3 h-3" />
                录音测速
              </button>
            </div>

            <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
              <button
                type="button"
                onClick={() => setSpeedUnit('fps')}
                className={`px-1.5 py-0.5 rounded font-mono transition-colors ${
                  speedUnit === 'fps' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
                }`}
              >
                FPS
              </button>
              <button
                type="button"
                onClick={() => setSpeedUnit('ms')}
                className={`px-1.5 py-0.5 rounded font-mono transition-colors ${
                  speedUnit === 'ms' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
                }`}
              >
                m/s
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={params.autoSpeedFromEnergy}
                onChange={(e) =>
                  onUpdateParams({
                    autoSpeedFromEnergy: e.target.checked,
                    manualSpeedMs: solution.effectiveSpeedMs,
                  })
                }
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>随配重按弓能量自动推算</span>
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{displaySpeed}</span>
              <span className="text-slate-500 ml-1">{speedUnit === 'fps' ? 'fps' : 'm/s'}</span>
            </span>
          </div>

          <input
            id="speed-slider"
            type="range"
            min={speedUnit === 'fps' ? 80 : 24}
            max={speedUnit === 'fps' ? 280 : 85}
            step={speedUnit === 'fps' ? 1 : 0.5}
            value={displaySpeed}
            onChange={(e) => handleSpeedSlider(parseFloat(e.target.value))}
            className="precision-slider"
          />
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">
              {isCalibrated
                ? `已按实测校准（效率系数 ×${params.speedCalibrationFactor.toFixed(2)}）`
                : '默认按 28" 拉距，结合实拉磅数、弓型与整箭重推算'}
            </span>
            {isCalibrated && (
              <button
                type="button"
                onClick={() => onUpdateParams({ speedCalibrationFactor: 1.0 })}
                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                恢复理论推算
              </button>
            )}
          </div>
        </div>

        {/* Shaft Diameter & Fletching */}
        <div className="pt-2.5 border-t border-slate-100 space-y-3">
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <label htmlFor="diam-slider" className="text-slate-600">
                箭杆外径（影响空气阻力）
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {params.shaftDiameterMm.toFixed(1)} mm
              </span>
            </div>
            <input
              id="diam-slider"
              type="range"
              min={3.8}
              max={9.5}
              step={0.1}
              value={params.shaftDiameterMm}
              onChange={(e) => onUpdateParams({ shaftDiameterMm: parseFloat(e.target.value) })}
              className="precision-slider"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'spin', label: '低阻旋羽' },
                { id: 'vane', label: '标准塑羽' },
                { id: 'feather', label: '天然真羽' },
              ] as Array<{ id: FletchingType; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onUpdateParams({ fletching: f.id })}
                className={`py-1.5 text-xs rounded border transition-colors whitespace-nowrap ${
                  params.fletching === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 2: Gap Geometry (Eye-to-Nock & Arrow Length + Reverse Calibration) */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">靠位与箭长（差距几何）</h2>
          <button
            type="button"
            onClick={() => setShowReverseCal((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5" />
            由实射差距反推
          </button>
        </div>

        {/* Reverse Calibration Helper */}
        {showReverseCal && (
          <form
            onSubmit={handleReverseCalibrate}
            className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2.5 text-xs"
          >
            <p className="text-slate-600 leading-relaxed">
              若不确定眼尾靠位高度，输入你实射时目测的靶距与靶心下方差距，系统自动反推真实眼尾距：
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 block">
                <span className="text-slate-500">实射距离 (m)</span>
                <input
                  type="number"
                  min={5}
                  max={70}
                  step={1}
                  value={obsDistM}
                  onChange={(e) => setObsDistM(parseFloat(e.target.value) || 18)}
                  className="w-full px-2 py-1.5 font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-slate-500">靶心下差距 (m)</span>
                <input
                  type="number"
                  min={-0.5}
                  max={2.8}
                  step={0.05}
                  value={obsGapM}
                  onChange={(e) => setObsGapM(parseFloat(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 font-mono bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReverseCal(false)}
                className="px-2.5 py-1 text-slate-600 hover:text-slate-900"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-3 py-1 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
              >
                反推并应用眼尾距
              </button>
            </div>
          </form>
        )}

        {/* Eye-to-Nock Vertical Distance */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="eye-nock-slider" className="font-medium text-slate-700">
              箭尾到眼睛垂直距离
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={3.0}
                max={18.0}
                step={0.1}
                value={params.eyeToNockCm}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v)) {
                    onUpdateParams({ eyeToNockCm: Math.max(3, Math.min(18, v)) });
                  }
                }}
                aria-label="箭尾到眼睛垂直距离厘米数"
                className="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded focus:outline-none focus:border-blue-600"
              />
              <span className="font-mono text-slate-500">cm</span>
            </div>
          </div>
          <input
            id="eye-nock-slider"
            type="range"
            min={3.0}
            max={16.0}
            step={0.1}
            value={params.eyeToNockCm}
            onChange={(e) => onUpdateParams({ eyeToNockCm: parseFloat(e.target.value) })}
            className="precision-slider"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>高靠位/三指下 ~5.5cm</span>
            <span>嘴角/下巴 ~8–13cm</span>
          </div>
        </div>

        {/* Arrow Length */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="arrow-len-slider" className="font-medium text-slate-700">
              箭长（箭尾槽至箭头）
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="font-semibold">{params.arrowLengthCm.toFixed(1)}</span>
              <span className="text-slate-500 ml-1">cm</span>
              <span className="text-slate-400 ml-1.5">({arrowLengthInches}&quot;)</span>
            </span>
          </div>
          <input
            id="arrow-len-slider"
            type="range"
            min={66.0}
            max={84.0}
            step={0.2}
            value={params.arrowLengthCm}
            onChange={(e) => onUpdateParams({ arrowLengthCm: parseFloat(e.target.value) })}
            className="precision-slider"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>视线俯角 α = {solution.tipSightAngleDeg.toFixed(2)}°</span>
            <span>比值 h/L = {(params.eyeToNockCm / params.arrowLengthCm).toFixed(3)}</span>
          </div>
        </div>
      </div>

      {/* Section 3: Range & Target Stand Setup */}
      <div className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">靶距与靶架设置</h2>

        {/* Target Distance */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="target-dist-slider" className="font-medium text-slate-700">
              当前目标靶距
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{params.targetDistanceM}</span>
              <span className="text-slate-500 ml-1">m</span>
            </span>
          </div>
          <input
            id="target-dist-slider"
            type="range"
            min={8}
            max={70}
            step={1}
            value={params.targetDistanceM}
            onChange={(e) => onUpdateParams({ targetDistanceM: parseInt(e.target.value, 10) })}
            className="precision-slider"
          />
          <div className="grid grid-cols-6 gap-1">
            {QUICK_DISTANCES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onUpdateParams({ targetDistanceM: d })}
                className={`py-1 text-xs font-mono tabular-nums rounded border transition-colors ${
                  params.targetDistanceM === d
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                }`}
              >
                {d}m
              </button>
            ))}
          </div>
        </div>

        {/* Target Face Diameter */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-slate-700">WA 靶纸直径</span>
            <span className="font-mono tabular-nums text-slate-500">
              半幅 {params.targetFaceCm / 2} cm · 每环 {(params.targetFaceCm / 20).toFixed(1)} cm
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {TARGET_FACES.map((face) => (
              <button
                key={face.size}
                type="button"
                onClick={() => onUpdateParams({ targetFaceCm: face.size as TargetFaceSize })}
                className={`py-1.5 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap ${
                  params.targetFaceCm === face.size
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                }`}
              >
                {face.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bullseye Height Above Ground */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="center-height-slider" className="font-medium text-slate-700">
              靶心离地高度（用于靶架标尺）
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {params.targetCenterHeightCm} cm
            </span>
          </div>
          <input
            id="center-height-slider"
            type="range"
            min={90}
            max={160}
            step={5}
            value={params.targetCenterHeightCm}
            onChange={(e) =>
              onUpdateParams({ targetCenterHeightCm: parseInt(e.target.value, 10) })
            }
            className="precision-slider"
          />
        </div>

        {/* Advanced Physics Calibration */}
        <div className="pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <span>高级参数（弓臂等效质量 / 坡度 / 气温海拔）</span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">弓臂等效虚拟质量（影响换重掉速斜率）</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {params.virtualLimbMassGrains} gr
                  </span>
                </div>
                <input
                  type="range"
                  min={90}
                  max={260}
                  step={5}
                  value={params.virtualLimbMassGrains}
                  onChange={(e) =>
                    onUpdateParams({ virtualLimbMassGrains: parseInt(e.target.value, 10) })
                  }
                  className="precision-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">地形仰俯角</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {params.slopeDeg > 0
                      ? `+${params.slopeDeg}° 仰射`
                      : params.slopeDeg < 0
                      ? `${params.slopeDeg}° 俯射`
                      : '0° 平地'}
                  </span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={params.slopeDeg}
                  onChange={(e) => onUpdateParams({ slopeDeg: parseInt(e.target.value, 10) })}
                  className="precision-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">气温</span>
                    <span className="font-mono tabular-nums text-slate-900">{params.temperatureC}°C</span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={45}
                    step={1}
                    value={params.temperatureC}
                    onChange={(e) => onUpdateParams({ temperatureC: parseInt(e.target.value, 10) })}
                    className="precision-slider"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">海拔</span>
                    <span className="font-mono tabular-nums text-slate-900">{params.altitudeM} m</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={3500}
                    step={50}
                    value={params.altitudeM}
                    onChange={(e) => onUpdateParams({ altitudeM: parseInt(e.target.value, 10) })}
                    className="precision-slider"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                <span>
                  {params.drawWeightLbs}lbs @ 28&quot; · 校准 ×
                  {params.speedCalibrationFactor.toFixed(2)}
                </span>
                <span>ρ = {solution.airDensity.toFixed(3)} kg/m³</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
