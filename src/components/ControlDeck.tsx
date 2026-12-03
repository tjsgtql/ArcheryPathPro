import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Mic, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  BallisticParams,
  BallisticSolution,
  FletchingType,
  FPS_TO_MPS,
  getBeaufortLabel,
  MPS_TO_FPS,
  TargetFaceSize,
} from '../lib/ballistics';
import { DEFAULT_PRESETS, EquipmentPreset, TARGET_FACES, WA_DISTANCES } from '../lib/presets';
import { WindCompass } from './WindCompass';

interface ControlDeckProps {
  params: BallisticParams;
  solution: BallisticSolution;
  activePresetId: string;
  customPresets: EquipmentPreset[];
  syncZeroToTarget: boolean;
  onUpdateParams: (patch: Partial<BallisticParams>) => void;
  onSelectPreset: (preset: EquipmentPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onToggleSyncZero: (sync: boolean) => void;
  onResetWind: () => void;
  onOpenChronograph: () => void;
}

export const ControlDeck: React.FC<ControlDeckProps> = ({
  params,
  solution,
  activePresetId,
  customPresets,
  syncZeroToTarget,
  onUpdateParams,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onToggleSyncZero,
  onResetWind,
  onOpenChronograph,
}) => {
  const [speedUnit, setSpeedUnit] = useState<'fps' | 'ms'>('fps');
  const [showAtmosphere, setShowAtmosphere] = useState(false);
  const [savingName, setSavingName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  const allPresets = [...DEFAULT_PRESETS, ...customPresets];

  const displaySpeed =
    speedUnit === 'fps'
      ? Math.round(params.initialSpeedMs * MPS_TO_FPS)
      : Number(params.initialSpeedMs.toFixed(1));

  const handleSpeedSlider = (val: number) => {
    const ms = speedUnit === 'fps' ? val * FPS_TO_MPS : val;
    onUpdateParams({ initialSpeedMs: ms });
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = savingName.trim();
    if (!trimmed) return;
    onSaveCustomPreset(trimmed);
    setSavingName('');
    setShowSaveInput(false);
  };

  const arrowMassGrams = (params.arrowMassGrains * 0.06479891).toFixed(1);

  return (
    <aside
      id="equipment-panel"
      className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200"
    >
      {/* Section 0: Equipment Presets */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">装备预设</h2>
          <button
            type="button"
            onClick={() => setShowSaveInput((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            保存当前配置
          </button>
        </div>

        {showSaveInput && (
          <form onSubmit={handleSaveSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={savingName}
              onChange={(e) => setSavingName(e.target.value)}
              placeholder="输入预设名称，如 42磅 X10"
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

      {/* Section 1: Wind & Environment (Highest real-time utility on the range) */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">风场条件</h2>
          <button
            type="button"
            onClick={onResetWind}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            归零无风
          </button>
        </div>

        {/* Wind Speed */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <label htmlFor="wind-speed-slider" className="font-medium text-slate-700">
              风速
            </label>
            <div className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{params.windSpeedMs.toFixed(1)}</span>
              <span className="text-slate-500 ml-1">m/s</span>
              <span className="text-slate-400 mx-1.5">·</span>
              <span className="text-slate-600 font-sans">{getBeaufortLabel(params.windSpeedMs)}</span>
            </div>
          </div>
          <input
            id="wind-speed-slider"
            type="range"
            min={0}
            max={15}
            step={0.1}
            value={params.windSpeedMs}
            onChange={(e) => onUpdateParams({ windSpeedMs: parseFloat(e.target.value) })}
            className="precision-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-slate-400">
            <span>0</span>
            <span>5 m/s</span>
            <span>10 m/s</span>
            <span>15 m/s</span>
          </div>
        </div>

        <WindCompass
          windSpeedMs={params.windSpeedMs}
          windAngleDeg={params.windAngleDeg}
          crosswindMs={solution.crosswindMs}
          headTailwindMs={solution.headTailwindMs}
          onAngleChange={(angleDeg) => onUpdateParams({ windAngleDeg: angleDeg })}
        />
      </div>

      {/* Section 2: Range, Zeroing & Target Face */}
      <div className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">靶距与几何参数</h2>

        {/* Target Distance */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="target-dist-slider" className="font-medium text-slate-700">
              目标靶距
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{params.targetDistanceM}</span>
              <span className="text-slate-500 ml-1">m</span>
            </span>
          </div>
          <input
            id="target-dist-slider"
            type="range"
            min={10}
            max={100}
            step={1}
            value={params.targetDistanceM}
            onChange={(e) => {
              const d = parseInt(e.target.value, 10);
              onUpdateParams(
                syncZeroToTarget ? { targetDistanceM: d, zeroDistanceM: d } : { targetDistanceM: d }
              );
            }}
            className="precision-slider"
          />
          <div className="flex items-center gap-1">
            {WA_DISTANCES.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() =>
                  onUpdateParams(
                    syncZeroToTarget
                      ? { targetDistanceM: d, zeroDistanceM: d }
                      : { targetDistanceM: d }
                  )
                }
                className={`flex-1 py-1 text-xs font-mono tabular-nums rounded border transition-colors ${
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

        {/* Zeroing Distance */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="zero-dist-slider" className="font-medium text-slate-700">
              瞄具归零距离
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncZeroToTarget}
                onChange={(e) => onToggleSyncZero(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>同步靶距</span>
            </label>
          </div>
          <div className="flex items-center gap-3">
            <input
              id="zero-dist-slider"
              type="range"
              min={10}
              max={100}
              step={1}
              disabled={syncZeroToTarget}
              value={params.zeroDistanceM}
              onChange={(e) => onUpdateParams({ zeroDistanceM: parseInt(e.target.value, 10) })}
              className={`precision-slider ${syncZeroToTarget ? 'opacity-45 cursor-not-allowed' : ''}`}
            />
            <span className="font-mono tabular-nums text-xs font-medium text-slate-800 w-10 text-right shrink-0">
              {params.zeroDistanceM}m
            </span>
          </div>
        </div>

        {/* Slope Angle */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="slope-slider" className="font-medium text-slate-700">
              地形仰俯角
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              {params.slopeDeg > 0 ? `+${params.slopeDeg}° 仰射` : params.slopeDeg < 0 ? `${params.slopeDeg}° 俯射` : '0° 平地'}
            </span>
          </div>
          <input
            id="slope-slider"
            type="range"
            min={-30}
            max={30}
            step={1}
            value={params.slopeDeg}
            onChange={(e) => onUpdateParams({ slopeDeg: parseInt(e.target.value, 10) })}
            className="precision-slider"
          />
        </div>

        {/* Target Face Diameter */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-slate-700">WA 标准靶纸规格</span>
            <span className="font-mono tabular-nums text-slate-500">
              每环 {(params.targetFaceCm / 20).toFixed(1)} cm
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
      </div>

      {/* Section 3: Bow & Arrow Ballistic Parameters */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">弓箭弹道参数</h2>
          <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
            <button
              type="button"
              onClick={() => setSpeedUnit('fps')}
              className={`px-2 py-0.5 rounded font-mono transition-colors ${
                speedUnit === 'fps' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
              }`}
            >
              FPS
            </button>
            <button
              type="button"
              onClick={() => setSpeedUnit('ms')}
              className={`px-2 py-0.5 rounded font-mono transition-colors ${
                speedUnit === 'ms' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
              }`}
            >
              m/s
            </button>
          </div>
        </div>

        {/* Arrow Speed */}
        <div className="space-y-1.5">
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
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{displaySpeed}</span>
              <span className="text-slate-500 ml-1">{speedUnit === 'fps' ? 'fps' : 'm/s'}</span>
              <span className="text-slate-400 ml-1.5">
                ({speedUnit === 'fps'
                  ? `${params.initialSpeedMs.toFixed(1)} m/s`
                  : `${Math.round(params.initialSpeedMs * MPS_TO_FPS)} fps`})
              </span>
            </span>
          </div>
          <input
            id="speed-slider"
            type="range"
            min={speedUnit === 'fps' ? 120 : 36}
            max={speedUnit === 'fps' ? 350 : 107}
            step={speedUnit === 'fps' ? 1 : 0.5}
            value={displaySpeed}
            onChange={(e) => handleSpeedSlider(parseFloat(e.target.value))}
            className="precision-slider"
          />
        </div>

        {/* Arrow Mass */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="mass-slider" className="font-medium text-slate-700">
              整箭重量
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{params.arrowMassGrains}</span>
              <span className="text-slate-500 ml-1">gr</span>
              <span className="text-slate-400 ml-1.5">({arrowMassGrams} g)</span>
            </span>
          </div>
          <input
            id="mass-slider"
            type="range"
            min={240}
            max={650}
            step={5}
            value={params.arrowMassGrains}
            onChange={(e) => onUpdateParams({ arrowMassGrains: parseInt(e.target.value, 10) })}
            className="precision-slider"
          />
        </div>

        {/* Shaft Diameter */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between text-xs">
            <label htmlFor="diam-slider" className="font-medium text-slate-700">
              箭杆外径
            </label>
            <span className="font-mono tabular-nums text-slate-900">
              <span className="text-sm font-semibold">{params.shaftDiameterMm.toFixed(1)}</span>
              <span className="text-slate-500 ml-1">mm</span>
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

        {/* Fletching Profile */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-700">箭羽类型（风阻系数）</span>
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

        {/* Sight Geometry & Atmosphere Accordion */}
        <div className="pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowAtmosphere((v) => !v)}
            className="w-full flex items-center justify-between py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <span>瞄具几何与大气密度校准</span>
            {showAtmosphere ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAtmosphere && (
            <div className="mt-3 space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">眼箭垂直距（瞄线至箭台）</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {params.sightOffsetCm.toFixed(1)} cm
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={20}
                  step={0.5}
                  value={params.sightOffsetCm}
                  onChange={(e) => onUpdateParams({ sightOffsetCm: parseFloat(e.target.value) })}
                  className="precision-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">眼瞄水平距（用于计算微调格数）</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {params.eyeToSightCm} cm
                  </span>
                </div>
                <input
                  type="range"
                  min={55}
                  max={105}
                  step={1}
                  value={params.eyeToSightCm}
                  onChange={(e) => onUpdateParams({ eyeToSightCm: parseInt(e.target.value, 10) })}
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
                <span>空气密度 ρ = {solution.airDensity.toFixed(3)} kg/m³</span>
                <span>阻力因子 k = {(solution.dragFactorK * 1000).toFixed(2)}×10⁻³</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
