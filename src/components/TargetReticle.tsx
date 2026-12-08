import React, { useMemo, useRef, useState } from 'react';
import { Crosshair, RotateCcw } from 'lucide-react';
import {
  GapBallisticParams,
  GapBallisticSolution,
  simulateGapCustomAim,
} from '../lib/ballistics';

interface TargetReticleProps {
  params: GapBallisticParams;
  solution: GapBallisticSolution;
  simProgress: number;
}

const WA_RINGS = [
  { ring: 1, fill: '#FFFFFF', stroke: '#CBD5E1' },
  { ring: 2, fill: '#FFFFFF', stroke: '#94A3B8' },
  { ring: 3, fill: '#1E293B', stroke: '#475569' },
  { ring: 4, fill: '#1E293B', stroke: '#475569' },
  { ring: 5, fill: '#0EA5E9', stroke: '#0284C7' },
  { ring: 6, fill: '#0EA5E9', stroke: '#0284C7' },
  { ring: 7, fill: '#EF4444', stroke: '#DC2626' },
  { ring: 8, fill: '#EF4444', stroke: '#DC2626' },
  { ring: 9, fill: '#FACC15', stroke: '#CA8A04' },
  { ring: 10, fill: '#FACC15', stroke: '#CA8A04' },
];

export const TargetReticle: React.FC<TargetReticleProps> = ({
  params,
  solution,
  simProgress,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewMode, setViewMode] = useState<'stand' | 'face' | 'gold'>('stand');
  const [customAimYCm, setCustomAimYCm] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const faceRadiusCm = params.targetFaceCm / 2;
  const buttHalfCm = Math.max(faceRadiusCm + 12, 56);
  const groundYCm = -params.targetCenterHeightCm;

  // Dynamic vertical domain for each view mode (cm relative to bullseye y = 0)
  const { yTopCm, yBottomCm, centerX, svgW, svgH, pxPerCm } = useMemo(() => {
    const w = 340;
    const h = 420;
    if (viewMode === 'stand') {
      const neededLow = Math.min(groundYCm - 24, solution.aimYCm - 24, -155);
      const neededHigh = Math.max(faceRadiusCm + 28, solution.aimYCm + 28, 72);
      const spanCm = neededHigh - neededLow;
      const scale = (h - 28) / spanCm;
      return {
        yTopCm: neededHigh,
        yBottomCm: neededLow,
        centerX: 192,
        svgW: w,
        svgH: h,
        pxPerCm: scale,
      };
    }

    const halfSpan = viewMode === 'face' ? faceRadiusCm * 1.25 : faceRadiusCm * 0.52;
    const scale = Math.min((w - 76) / (halfSpan * 2), (h - 36) / (halfSpan * 2));
    const vertHalf = (h - 28) / (2 * scale);
    return {
      yTopCm: vertHalf,
      yBottomCm: -vertHalf,
      centerX: 192,
      svgW: w,
      svgH: h,
      pxPerCm: scale,
    };
  }, [viewMode, groundYCm, solution.aimYCm, faceRadiusCm]);

  const toSvgY = (yCm: number) => 14 + (yTopCm - yCm) * pxPerCm;

  const activeAimYCm = customAimYCm ?? solution.aimYCm;

  const customSim = useMemo(() => {
    if (customAimYCm === null) return null;
    return simulateGapCustomAim(params, customAimYCm);
  }, [customAimYCm, params]);

  // If using recommended aim point, arrow lands dead center (0 cm). If custom, lands at customSim.impactYCm.
  const activeImpactYCm = customSim ? customSim.impactYCm : 0;

  const updateAimFromPointer = (clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sy = ((clientY - rect.top) / rect.height) * svgH;
    const yCm = yTopCm - (sy - 14) / pxPerCm;
    setCustomAimYCm(Math.max(yBottomCm + 4, Math.min(yTopCm - 4, yCm)));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateAimFromPointer(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    updateAimFromPointer(e.clientY);
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const clampY = (yCm: number) => {
    const clamped = Math.max(yBottomCm + 6, Math.min(yTopCm - 6, yCm));
    return { yPx: toSvgY(clamped), outOfView: Math.abs(clamped - yCm) > 1 };
  };

  const aimMarker = clampY(activeAimYCm);
  const impactMarker = clampY(activeImpactYCm);
  const arrowLanded = simProgress >= 0.98;

  // Ruler ticks every 20cm (or 10cm in gold zoom)
  const rulerStep = viewMode === 'gold' ? 5 : viewMode === 'face' ? 10 : 20;
  const rulerTicks: number[] = [];
  const startTick = Math.ceil(yBottomCm / rulerStep) * rulerStep;
  for (let y = startTick; y <= yTopCm; y += rulerStep) {
    rulerTicks.push(y);
  }

  // Human-readable landmark description of aim point
  const aimLandmarkText = useMemo(() => {
    const y = activeAimYCm;
    const belowFaceEdge = -y - faceRadiusCm;
    const aboveGround = params.targetCenterHeightCm + y;

    if (Math.abs(y) < 1.5) return '正压黄心（接近归零）';
    if (y > 0) return `靶心上方 ${(y / 100).toFixed(2)} m`;
    if (Math.abs(y) <= faceRadiusCm) {
      const ring = Math.max(1, 11 - Math.ceil(Math.abs(y) / (params.targetFaceCm / 20)));
      return `靶纸内 · 约下方 ${ring} 环处`;
    }
    if (aboveGround < 0) {
      return `靶心下 ${(-y / 100).toFixed(2)} m · 低于地面 ${Math.abs(aboveGround).toFixed(0)} cm`;
    }
    return `靶纸下沿下方 ${belowFaceEdge.toFixed(0)} cm · 离地约 ${aboveGround.toFixed(0)} cm`;
  }, [activeAimYCm, faceRadiusCm, params.targetCenterHeightCm, params.targetFaceCm]);

  const groundYPx = toSvgY(groundYCm);
  const buttTopPx = toSvgY(buttHalfCm);
  const buttBottomPx = toSvgY(-buttHalfCm);
  const buttWidthPx = buttHalfCm * 2 * pxPerCm;

  return (
    <section
      id="aim-reticle"
      className="bg-white border border-slate-200 rounded-lg flex flex-col justify-between overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">
            靶架全景与箭头瞄点视野
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {params.targetDistanceM}m · {params.targetFaceCm}cm靶纸 · 上下拖拽箭头可自由试瞄
          </p>
        </div>

        <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50 text-[11px] shrink-0">
          {(
            [
              { id: 'stand', label: '靶架全景' },
              { id: 'face', label: '全靶' },
              { id: 'gold', label: '黄心' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                viewMode === m.id
                  ? 'bg-white text-slate-900 shadow-xs font-medium'
                  : 'text-slate-500'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Extended Vertical Stand SVG */}
      <div className="px-3 py-3 flex items-center justify-center bg-[#FAFBFC]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full max-w-[340px] h-auto select-none touch-none cursor-ns-resize"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <clipPath id="stand-viewport-clip">
            <rect x={54} y={10} width={svgW - 64} height={svgH - 20} rx={5} />
          </clipPath>

          {/* Left vertical precision ruler */}
          <line x1={50} y1={14} x2={50} y2={svgH - 14} stroke="#CBD5E1" strokeWidth="1" />
          {rulerTicks.map((yCm) => {
            const py = toSvgY(yCm);
            const isZero = yCm === 0;
            const isMajor = yCm % 40 === 0 || viewMode !== 'stand';
            return (
              <g key={`ruler-${yCm}`}>
                <line
                  x1={isMajor || isZero ? 43 : 46}
                  y1={py}
                  x2={50}
                  y2={py}
                  stroke={isZero ? '#0F172A' : '#94A3B8'}
                  strokeWidth={isZero ? 1.5 : 1}
                />
                {(isMajor || isZero) && (
                  <text
                    x={40}
                    y={py + 3}
                    textAnchor="end"
                    className={`text-[9.5px] font-mono ${
                      isZero ? 'fill-slate-900 font-semibold' : 'fill-slate-400'
                    }`}
                  >
                    {isZero
                      ? '0'
                      : viewMode === 'stand'
                      ? `${(yCm / 100).toFixed(1)}m`
                      : `${yCm > 0 ? '+' : ''}${yCm}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Main viewport background */}
          <rect
            x={54}
            y={10}
            width={svgW - 64}
            height={svgH - 20}
            rx={5}
            fill="#F8FAFC"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          <g clipPath="url(#stand-viewport-clip)">
            {/* Ground fill & line in Stand View */}
            {viewMode === 'stand' && (
              <g>
                <rect
                  x={54}
                  y={groundYPx}
                  width={svgW - 64}
                  height={Math.max(0, svgH - groundYPx)}
                  fill="#ECFDF5"
                />
                <line
                  x1={54}
                  y1={groundYPx}
                  x2={svgW - 10}
                  y2={groundYPx}
                  stroke="#059669"
                  strokeWidth="1.25"
                  strokeDasharray="4 3"
                />
                <text
                  x={svgW - 16}
                  y={groundYPx - 5}
                  textAnchor="end"
                  className="fill-emerald-700 text-[9.5px] font-mono"
                >
                  地面基准 (-{(params.targetCenterHeightCm / 100).toFixed(2)}m)
                </text>

                {/* Tripod stand wooden legs extending from target butt to ground */}
                <line
                  x1={centerX - buttWidthPx * 0.34}
                  y1={buttBottomPx - 4}
                  x2={centerX - buttWidthPx * 0.56}
                  y2={groundYPx}
                  stroke="#94A3B8"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <line
                  x1={centerX + buttWidthPx * 0.34}
                  y1={buttBottomPx - 4}
                  x2={centerX + buttWidthPx * 0.56}
                  y2={groundYPx}
                  stroke="#94A3B8"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <line
                  x1={centerX}
                  y1={buttBottomPx}
                  x2={centerX}
                  y2={groundYPx - 6}
                  stroke="#CBD5E1"
                  strokeWidth="3"
                  strokeLinecap="round"
                />

                {/* Straw / Foam Target Butt */}
                <rect
                  x={centerX - buttWidthPx / 2}
                  y={buttTopPx}
                  width={buttWidthPx}
                  height={buttWidthPx}
                  rx={4}
                  fill="#E2E8F0"
                  stroke="#94A3B8"
                  strokeWidth="1.25"
                />
              </g>
            )}

            {/* Subtle horizontal reference line at bullseye y=0 */}
            <line
              x1={54}
              y1={toSvgY(0)}
              x2={svgW - 10}
              y2={toSvgY(0)}
              stroke="#CBD5E1"
              strokeWidth="0.9"
              strokeDasharray="3 3"
            />

            {/* WA 10-Ring Target Face */}
            {WA_RINGS.map((r) => {
              const radiusPx = ((11 - r.ring) / 10) * faceRadiusCm * pxPerCm;
              return (
                <circle
                  key={r.ring}
                  cx={centerX}
                  cy={toSvgY(0)}
                  r={radiusPx}
                  fill={r.fill}
                  stroke={r.stroke}
                  strokeWidth={r.ring === 1 ? 1.2 : 0.65}
                />
              );
            })}
            <circle
              cx={centerX}
              cy={toSvgY(0)}
              r={0.05 * faceRadiusCm * pxPerCm}
              fill="none"
              stroke="#A16207"
              strokeWidth="0.7"
            />

            {/* Gap vertical dimension bracket from Bullseye (0) to Aim Point */}
            {Math.abs(activeAimYCm) >= 3 && (
              <g>
                <line
                  x1={centerX + buttWidthPx * 0.58 + 10}
                  y1={toSvgY(0)}
                  x2={centerX + buttWidthPx * 0.58 + 10}
                  y2={aimMarker.yPx}
                  stroke="#1D4ED8"
                  strokeWidth="1.25"
                />
                <line
                  x1={centerX + buttWidthPx * 0.58 + 5}
                  y1={toSvgY(0)}
                  x2={centerX + buttWidthPx * 0.58 + 15}
                  y2={toSvgY(0)}
                  stroke="#1D4ED8"
                  strokeWidth="1.25"
                />
                <line
                  x1={centerX + buttWidthPx * 0.58 + 5}
                  y1={aimMarker.yPx}
                  x2={centerX + buttWidthPx * 0.58 + 15}
                  y2={aimMarker.yPx}
                  stroke="#1D4ED8"
                  strokeWidth="1.25"
                />
                <text
                  x={centerX + buttWidthPx * 0.58 + 18}
                  y={(toSvgY(0) + aimMarker.yPx) / 2 + 3.5}
                  className="fill-blue-700 text-[10px] font-mono font-semibold"
                >
                  {activeAimYCm < 0 ? '-' : '+'}
                  {(Math.abs(activeAimYCm) / 100).toFixed(2)}m
                </text>
              </g>
            )}

            {/* Horizontal dashed guide at Aim Point */}
            <line
              x1={54}
              y1={aimMarker.yPx}
              x2={centerX + buttWidthPx * 0.58 + 10}
              y2={aimMarker.yPx}
              stroke="#1D4ED8"
              strokeWidth="1"
              strokeDasharray="3 2"
              opacity={0.75}
            />

            {/* Impact Marker (where arrow actually hits) */}
            <g transform={`translate(${centerX}, ${impactMarker.yPx})`}>
              {arrowLanded && (
                <circle r={11} fill="none" stroke="#DC2626" strokeWidth="1.5" opacity={0.45} />
              )}
              <circle r={5.5} fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.8" />
              <line x1={-3} y1={-3} x2={3} y2={3} stroke="#FFFFFF" strokeWidth="1.4" />
              <line x1={3} y1={-3} x2={-3} y2={3} stroke="#FFFFFF" strokeWidth="1.4" />
            </g>

            {/* Arrow Tip Aim Point Marker (Draggable) */}
            <g transform={`translate(${centerX}, ${aimMarker.yPx})`}>
              {/* Sight ring + upward arrow point silhouette */}
              <circle
                r={9.5}
                fill="rgba(29, 78, 216, 0.14)"
                stroke="#FFFFFF"
                strokeWidth="3"
              />
              <circle r={9.5} fill="none" stroke="#1D4ED8" strokeWidth="2" />
              <path
                d="M0,-6 L4.5,4.5 L0,2 L-4.5,4.5 Z"
                fill="#1D4ED8"
                stroke="#FFFFFF"
                strokeWidth="0.9"
              />
            </g>
          </g>
        </svg>
      </div>

      {/* Bottom Readout Footer */}
      <div className="px-5 py-3.5 border-t border-slate-200 space-y-2.5 text-xs bg-white">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-blue-700 inline-block shrink-0" />
              <span className="font-medium text-slate-800">
                {customAimYCm !== null ? '当前试瞄箭头位置' : '建议箭头压住位置（命中黄心）'}
              </span>
            </div>
            <p className="font-mono tabular-nums text-slate-600 pl-4.5 truncate">
              {aimLandmarkText}
              {aimMarker.outOfView && '（超出当前缩放）'}
            </p>
          </div>

          {customAimYCm !== null ? (
            <button
              type="button"
              onClick={() => setCustomAimYCm(null)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              恢复建议瞄点
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCustomAimYCm(0)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3 h-3" />
              试瞄黄心
            </button>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block shrink-0" />
            <span className="text-slate-600 truncate">
              {customAimYCm !== null ? '该瞄点预测箭落点' : '命中靶心预测落点'}
            </span>
          </div>
          <div className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
            {Math.abs(activeImpactYCm) < 1
              ? '黄心 X 环 (0.0 cm)'
              : `${activeImpactYCm > 0 ? '偏高 +' : '偏低 '}${activeImpactYCm.toFixed(1)} cm`}
            {impactMarker.outOfView && '（脱靶）'}
          </div>
        </div>
      </div>
    </section>
  );
};
