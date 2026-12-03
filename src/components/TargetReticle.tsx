import React, { useMemo, useRef, useState } from 'react';
import { Crosshair, RotateCcw } from 'lucide-react';
import {
  BallisticParams,
  BallisticSolution,
  simulateCustomAim,
  TargetCoordinate,
} from '../lib/ballistics';

interface TargetReticleProps {
  params: BallisticParams;
  solution: BallisticSolution;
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
  const [zoomMode, setZoomMode] = useState<'full' | 'gold'>('full');
  const [customAim, setCustomAim] = useState<{ xCm: number; yCm: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const faceRadiusCm = params.targetFaceCm / 2;
  // Visible radius in cm: full target shows 115% of face radius; gold zoom shows 55% (rings 6-10)
  const viewHalfSpanCm = zoomMode === 'full' ? faceRadiusCm * 1.18 : faceRadiusCm * 0.54;
  const viewSize = 340;
  const center = viewSize / 2;
  const pxPerCm = (viewSize * 0.46) / viewHalfSpanCm;

  const toSvgX = (xCm: number) => center + xCm * pxPerCm;
  const toSvgY = (yCm: number) => center - yCm * pxPerCm;

  const customResult = useMemo<{ impact: TargetCoordinate } | null>(() => {
    if (!customAim) return null;
    const zeroRad = (solution.zeroPinAngleDeg * Math.PI) / 180;
    const res = simulateCustomAim(
      params,
      zeroRad,
      solution.dragFactorK,
      customAim.xCm,
      customAim.yCm,
      false
    );
    return { impact: res.impact };
  }, [customAim, params, solution.zeroPinAngleDeg, solution.dragFactorK]);

  const updateCustomAimFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * viewSize;
    const sy = ((clientY - rect.top) / rect.height) * viewSize;
    const xCm = (sx - center) / pxPerCm;
    const yCm = (center - sy) / pxPerCm;
    const limit = viewHalfSpanCm * 1.05;
    setCustomAim({
      xCm: Math.max(-limit, Math.min(limit, xCm)),
      yCm: Math.max(-limit, Math.min(limit, yCm)),
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateCustomAimFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    updateCustomAimFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const activeAim = customAim ?? {
    xCm: solution.recommendedAimPoint.xCm,
    yCm: solution.recommendedAimPoint.yCm,
  };
  const activeImpact = customResult ? customResult.impact : solution.centerAimImpact;

  // Clamp off-target marker to viewport edge with an off-face indicator
  const clampToSvg = (xCm: number, yCm: number) => {
    const maxCm = viewHalfSpanCm * 0.98;
    const mag = Math.hypot(xCm, yCm);
    const outOfView = mag > maxCm;
    const clampedX = outOfView ? (xCm / mag) * maxCm : xCm;
    const clampedY = outOfView ? (yCm / mag) * maxCm : yCm;
    return { x: toSvgX(clampedX), y: toSvgY(clampedY), outOfView };
  };

  const aimPos = clampToSvg(activeAim.xCm, activeAim.yCm);
  const impactPos = clampToSvg(
    customResult ? customResult.impact.xCm : solution.centerAimImpact.xCm,
    customResult ? customResult.impact.yCm : solution.centerAimImpact.yCm
  );

  const arrowLanded = simProgress >= 0.98;

  const formatOffsetDir = (xCm: number, yCm: number) => {
    const h = Math.abs(xCm) < 0.2 ? '水平居中' : `${xCm > 0 ? '右' : '左'} ${Math.abs(xCm).toFixed(1)}cm`;
    const v = Math.abs(yCm) < 0.2 ? '高低居中' : `${yCm > 0 ? '上' : '下'} ${Math.abs(yCm).toFixed(1)}cm`;
    return `${h} · ${v}`;
  };

  return (
    <section
      id="aim-reticle"
      className="bg-white border border-slate-200 rounded-lg flex flex-col justify-between overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">WA 靶面瞄点模拟器</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {params.targetFaceCm}cm 靶纸 · 点击或拖拽靶面可自由试瞄
          </p>
        </div>

        <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => setZoomMode('full')}
            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
              zoomMode === 'full' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
            }`}
          >
            全靶
          </button>
          <button
            type="button"
            onClick={() => setZoomMode('gold')}
            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
              zoomMode === 'gold' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
            }`}
          >
            黄心特写
          </button>
        </div>
      </div>

      {/* Target Face SVG */}
      <div className="p-4 flex flex-col items-center justify-center bg-[#FAFBFC]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${viewSize} ${viewSize}`}
          className="w-full max-w-[330px] aspect-square select-none touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Target paper backing */}
          <rect
            x={8}
            y={8}
            width={viewSize - 16}
            height={viewSize - 16}
            rx={6}
            fill="#F1F5F9"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          <clipPath id="target-clip">
            <rect x={8} y={8} width={viewSize - 16} height={viewSize - 16} rx={6} />
          </clipPath>

          <g clipPath="url(#target-clip)">
            {/* 10 WA concentric scoring rings */}
            {WA_RINGS.map((r) => {
              const radiusPx = ((11 - r.ring) / 10) * faceRadiusCm * pxPerCm;
              return (
                <circle
                  key={r.ring}
                  cx={center}
                  cy={center}
                  r={radiusPx}
                  fill={r.fill}
                  stroke={r.stroke}
                  strokeWidth={r.ring === 1 ? 1.25 : 0.75}
                />
              );
            })}

            {/* Inner X-ring */}
            <circle
              cx={center}
              cy={center}
              r={(0.05) * faceRadiusCm * pxPerCm}
              fill="none"
              stroke="#A16207"
              strokeWidth="0.75"
            />

            {/* Subtle center crosshair */}
            <line
              x1={center - 8}
              y1={center}
              x2={center + 8}
              y2={center}
              stroke="#713F12"
              strokeWidth="0.75"
              opacity={0.7}
            />
            <line
              x1={center}
              y1={center - 8}
              x2={center}
              y2={center + 8}
              stroke="#713F12"
              strokeWidth="0.75"
              opacity={0.7}
            />

            {/* Vector guide line */}
            {customAim ? (
              <line
                x1={aimPos.x}
                y1={aimPos.y}
                x2={impactPos.x}
                y2={impactPos.y}
                stroke="#0F172A"
                strokeWidth="1.25"
                strokeDasharray="3 3"
                opacity={0.6}
              />
            ) : (
              <>
                <line
                  x1={center}
                  y1={center}
                  x2={aimPos.x}
                  y2={aimPos.y}
                  stroke="#047857"
                  strokeWidth="1.5"
                  strokeDasharray="3 2"
                />
                <line
                  x1={center}
                  y1={center}
                  x2={impactPos.x}
                  y2={impactPos.y}
                  stroke="#DC2626"
                  strokeWidth="1.25"
                  strokeDasharray="2 3"
                  opacity={0.75}
                />
              </>
            )}

            {/* Impact Marker (Arrow Landing Point) */}
            <g transform={`translate(${impactPos.x}, ${impactPos.y})`}>
              {arrowLanded && (
                <circle
                  r={12}
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth="1.5"
                  opacity={0.45}
                />
              )}
              <circle r={6} fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
              <line x1={-3.5} y1={-3.5} x2={3.5} y2={3.5} stroke="#FFFFFF" strokeWidth="1.5" />
              <line x1={3.5} y1={-3.5} x2={-3.5} y2={3.5} stroke="#FFFFFF" strokeWidth="1.5" />
            </g>

            {/* Aim Point Reticle (Sight Pin) */}
            <g transform={`translate(${aimPos.x}, ${aimPos.y})`}>
              <circle
                r={10.5}
                fill="rgba(4, 120, 87, 0.16)"
                stroke="#FFFFFF"
                strokeWidth="3.5"
              />
              <circle
                r={10.5}
                fill="none"
                stroke="#047857"
                strokeWidth="2"
              />
              <circle r={2.5} fill="#047857" stroke="#FFFFFF" strokeWidth="1" />
            </g>
          </g>

          {/* Scale indicator in bottom corner */}
          <text
            x={viewSize - 16}
            y={viewSize - 16}
            textAnchor="end"
            className="fill-slate-500 text-[10px] font-mono"
          >
            Ø{params.targetFaceCm}cm · 1环={(params.targetFaceCm / 20).toFixed(1)}cm
          </text>
        </svg>
      </div>

      {/* Bottom Readout Footer */}
      <div className="px-5 py-3.5 border-t border-slate-200 space-y-2.5 text-xs bg-white">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-emerald-700 inline-block shrink-0" />
              <span className="font-medium text-slate-800">
                {customAim ? '当前试瞄点' : '建议压风瞄点（命中 X 环）'}
              </span>
            </div>
            <p className="font-mono tabular-nums text-slate-600 pl-4.5">
              {formatOffsetDir(activeAim.xCm, activeAim.yCm)}
              {aimPos.outOfView && '（已超出当前视口）'}
            </p>
          </div>
          {customAim ? (
            <button
              type="button"
              onClick={() => setCustomAim(null)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              恢复建议瞄点
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCustomAim({ xCm: 0, yCm: 0 })}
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
              {customAim ? '该瞄点预测落点' : '若直瞄靶心将落于'}
            </span>
          </div>
          <div className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
            {activeImpact.scoreLabel}
            <span className="text-slate-400 font-normal ml-1.5">
              ({formatOffsetDir(activeImpact.xCm, activeImpact.yCm)})
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
