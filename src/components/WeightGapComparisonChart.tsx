import React, { useMemo, useRef, useState } from 'react';
import { GapBallisticParams, WeightComparisonSeries } from '../lib/ballistics';

interface WeightGapComparisonChartProps {
  params: GapBallisticParams;
  series: WeightComparisonSeries[];
  onSelectPointWeight: (pointWeightGrains: number) => void;
}

const SERIES_COLORS = ['#64748B', '#047857', '#B45309', '#7C3AED', '#0F766E'];

function interpolateAimY(
  curve: Array<{ distanceM: number; aimYCm: number }>,
  distM: number
): number {
  if (curve.length === 0) return 0;
  if (distM <= curve[0].distanceM) return curve[0].aimYCm;
  const last = curve[curve.length - 1];
  if (distM >= last.distanceM) return last.aimYCm;
  for (let i = 1; i < curve.length; i++) {
    const p0 = curve[i - 1];
    const p1 = curve[i];
    if (p1.distanceM >= distM) {
      const f = (distM - p0.distanceM) / Math.max(0.001, p1.distanceM - p0.distanceM);
      return p0.aimYCm + f * (p1.aimYCm - p0.aimYCm);
    }
  }
  return last.aimYCm;
}

export const WeightGapComparisonChart: React.FC<WeightGapComparisonChartProps> = ({
  params,
  series,
  onSelectPointWeight,
}) => {
  const [hoverDistM, setHoverDistM] = useState<number | null>(null);
  const draggingPointerIdRef = useRef<number | null>(null);

  const svgW = 740;
  const svgH = 292;
  const padLeft = 58;
  const padRight = 62;
  const padTop = 24;
  const padBottom = 34;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;

  const minD = 5;
  const maxD = 65;

  // Dynamic Y domain (cm): positive = above bullseye, negative = below bullseye
  const { yMinCm, yMaxCm, yTicks } = useMemo(() => {
    let lowest = -120;
    let highest = 40;
    for (const s of series) {
      for (const pt of s.curve) {
        if (pt.distanceM <= 60) {
          if (pt.aimYCm < lowest) lowest = pt.aimYCm;
          if (pt.aimYCm > highest) highest = pt.aimYCm;
        }
      }
    }
    const minClamped = Math.floor((Math.max(-280, lowest - 20)) / 40) * 40;
    const maxClamped = Math.min(160, Math.ceil((Math.max(40, highest + 15)) / 40) * 40);
    const ticks: number[] = [];
    for (let y = minClamped; y <= maxClamped; y += 40) {
      ticks.push(y);
    }
    return { yMinCm: minClamped, yMaxCm: maxClamped, yTicks: ticks };
  }, [series]);

  const toX = (d: number) => padLeft + ((d - minD) / (maxD - minD)) * plotW;
  const toYRaw = (cm: number) => {
    const ratio = (cm - yMinCm) / Math.max(1, yMaxCm - yMinCm);
    return padTop + plotH * (1 - ratio);
  };
  const toY = (cm: number) => {
    const clamped = Math.max(yMinCm, Math.min(yMaxCm, cm));
    return toYRaw(clamped);
  };

  const getSeriesColor = (s: WeightComparisonSeries, idx: number) =>
    s.isCurrent ? '#1D4ED8' : SERIES_COLORS[idx % SERIES_COLORS.length];

  const updateDistFromClientX = (
    svgEl: SVGSVGElement,
    clientX: number,
    clampOutside: boolean
  ) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const xSvg = ((clientX - rect.left) / rect.width) * svgW;
    if (!clampOutside && (xSvg < padLeft || xSvg > svgW - padRight)) {
      setHoverDistM(null);
      return;
    }
    const clampedX = Math.max(padLeft, Math.min(svgW - padRight, xSvg));
    const dist = minD + ((clampedX - padLeft) / plotW) * (maxD - minD);
    setHoverDistM(Math.max(minD, Math.min(maxD, Math.round(dist))));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    draggingPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on unsupported environments
    }
    updateDistFromClientX(e.currentTarget, e.clientX, true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPointerIdRef.current === e.pointerId) {
      updateDistFromClientX(e.currentTarget, e.clientX, true);
    } else if (e.pointerType === 'mouse') {
      updateDistFromClientX(e.currentTarget, e.clientX, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPointerIdRef.current === e.pointerId) {
      draggingPointerIdRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && draggingPointerIdRef.current === null) {
      setHoverDistM(null);
    }
  };

  const formatGapShort = (aimYCm: number) => {
    if (Math.abs(aimYCm) < 1) return '0.00 m';
    const meters = Math.abs(aimYCm) / 100;
    return `${aimYCm < 0 ? '下 ' : '上 '}${meters.toFixed(2)} m`;
  };

  const activeHoverD = hoverDistM ?? params.targetDistanceM;
  const currentSeries = series.find((s) => s.isCurrent);
  const currentProbeGapCm = currentSeries
    ? interpolateAimY(currentSeries.curve, activeHoverD)
    : null;

  return (
    <section
      id="weight-comparison"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            多箭头配重差距曲线与归零距离（Point-On）对比
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            纵轴为箭头瞄点相对靶心高度（0m 为实瞄归零线）· 左右滑动或悬停查看各配重差距，点击下方行切换配重
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-700">
          探针 {activeHoverD} m
          {currentProbeGapCm !== null && currentSeries && (
            <span className="text-blue-700 font-semibold ml-2">
              {currentSeries.pointWeightGrains}gr：{formatGapShort(currentProbeGapCm)}
            </span>
          )}
        </div>
      </div>

      {/* Interactive SVG Curve Stage */}
      <div className="px-3 pt-3 pb-2 bg-[#FAFBFC]">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto select-none touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        >
          <clipPath id="gap-curve-clip">
            <rect x={padLeft} y={padTop} width={plotW} height={plotH} />
          </clipPath>

          {/* Plot border */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill="#FFFFFF"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {/* Horizontal Y gridlines */}
          {yTicks.map((yCm) => {
            const py = toY(yCm);
            const isZero = yCm === 0;
            return (
              <g key={`y-${yCm}`}>
                <line
                  x1={padLeft}
                  y1={py}
                  x2={svgW - padRight}
                  y2={py}
                  stroke={isZero ? '#0F172A' : '#E2E8F0'}
                  strokeWidth={isZero ? 1.25 : 1}
                  strokeDasharray={isZero ? '5 4' : '2 3'}
                />
                <text
                  x={padLeft - 7}
                  y={py + 3.5}
                  textAnchor="end"
                  className={`text-[10px] font-mono ${
                    isZero ? 'fill-slate-900 font-semibold' : 'fill-slate-400'
                  }`}
                >
                  {isZero ? '0.0m 归零' : `${(yCm / 100).toFixed(1)}m`}
                </text>
              </g>
            );
          })}

          {/* Vertical distance gridlines */}
          {[10, 18, 20, 30, 40, 50, 60].map((d) => {
            const px = toX(d);
            const isKeyRef = d === 18 || d === 30;
            return (
              <g key={`x-${d}`}>
                <line
                  x1={px}
                  y1={padTop}
                  x2={px}
                  y2={padTop + plotH}
                  stroke={isKeyRef ? '#CBD5E1' : '#F1F5F9'}
                  strokeWidth={isKeyRef ? 1.2 : 1}
                  strokeDasharray={isKeyRef ? '3 3' : undefined}
                />
                {d !== 20 && (
                  <text
                    x={px}
                    y={padTop + plotH + 16}
                    textAnchor="middle"
                    className={`text-[10px] font-mono ${
                      isKeyRef ? 'fill-slate-700 font-semibold' : 'fill-slate-400'
                    }`}
                  >
                    {d}m
                  </text>
                )}
              </g>
            );
          })}

          {/* Label 18m & 30m bands subtly at top */}
          <text
            x={toX(18)}
            y={padTop - 7}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] font-mono"
          >
            18m
          </text>
          <text
            x={toX(30)}
            y={padTop - 7}
            textAnchor="middle"
            className="fill-slate-500 text-[10px] font-mono"
          >
            30m
          </text>

          {/* Clipped Multi-weight Gap Curves */}
          <g clipPath="url(#gap-curve-clip)">
            {series.map((s, idx) => {
              const color = getSeriesColor(s, idx);
              const pathD = s.curve
                .map(
                  (pt, i) =>
                    `${i === 0 ? 'M' : 'L'}${toX(pt.distanceM).toFixed(1)},${toYRaw(pt.aimYCm).toFixed(1)}`
                )
                .join(' ');
              return (
                <path
                  key={`path-${s.pointWeightGrains}`}
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth={s.isCurrent ? 2.6 : 1.5}
                  opacity={s.isCurrent ? 1 : 0.78}
                />
              );
            })}
          </g>

          {/* Point-On dots & right-edge labels */}
          {series.map((s, idx) => {
            const color = getSeriesColor(s, idx);
            const lastPt = s.curve[s.curve.length - 1];
            const poInView =
              s.pointOnDistanceM !== null &&
              s.pointOnDistanceM >= minD &&
              s.pointOnDistanceM <= maxD;
            const showRightLabel = lastPt.aimYCm <= yMaxCm && lastPt.aimYCm >= yMinCm;

            return (
              <g key={`meta-${s.pointWeightGrains}`}>
                {poInView && s.pointOnDistanceM !== null && (
                  <g>
                    <circle
                      cx={toX(s.pointOnDistanceM)}
                      cy={toY(0)}
                      r={s.isCurrent ? 4.5 : 3.2}
                      fill={color}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    {s.isCurrent && (
                      <text
                        x={toX(s.pointOnDistanceM)}
                        y={toY(0) - 9}
                        textAnchor="middle"
                        className="fill-blue-700 text-[10px] font-mono font-semibold"
                      >
                        归零 {s.pointOnDistanceM.toFixed(1)}m
                      </text>
                    )}
                  </g>
                )}

                {showRightLabel && (
                  <text
                    x={svgW - padRight + 6}
                    y={toY(lastPt.aimYCm) + 3.5}
                    className={`text-[10px] font-mono ${s.isCurrent ? 'font-semibold' : ''}`}
                    fill={color}
                  >
                    {s.pointWeightGrains}gr
                  </text>
                )}
              </g>
            );
          })}

          {/* Active / Hovered vertical probe line */}
          {activeHoverD >= minD && activeHoverD <= maxD && (
            <g className="pointer-events-none">
              <line
                x1={toX(activeHoverD)}
                y1={padTop}
                x2={toX(activeHoverD)}
                y2={padTop + plotH}
                stroke="#1D4ED8"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              {series.map((s, idx) => {
                const yVal = interpolateAimY(s.curve, activeHoverD);
                if (yVal > yMaxCm || yVal < yMinCm) return null;
                return (
                  <circle
                    key={`probe-${s.pointWeightGrains}`}
                    cx={toX(activeHoverD)}
                    cy={toY(yVal)}
                    r={s.isCurrent ? 4.2 : 3}
                    fill={getSeriesColor(s, idx)}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                );
              })}
            </g>
          )}
        </svg>
      </div>

      {/* Multi-Weight Summary Table (Click any row to switch point weight) */}
      <div className="border-t border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-medium">
              <th className="py-2 px-3.5 whitespace-nowrap">箭头配重</th>
              <th className="py-2 px-3 whitespace-nowrap">整箭重 / 初速</th>
              <th className="py-2 px-3 whitespace-nowrap">FOC</th>
              <th className="py-2 px-3 whitespace-nowrap">18m 差距</th>
              <th className="py-2 px-3 whitespace-nowrap">30m 差距</th>
              <th className="py-2 px-3 whitespace-nowrap">最大差距峰顶</th>
              <th className="py-2 px-3.5 whitespace-nowrap">归零距 (Point-On)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
            {series.map((s, idx) => {
              const color = getSeriesColor(s, idx);
              return (
                <tr
                  key={s.pointWeightGrains}
                  onClick={() => onSelectPointWeight(s.pointWeightGrains)}
                  className={`cursor-pointer transition-colors ${
                    s.isCurrent
                      ? 'bg-blue-50/75 text-slate-900 font-medium'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <td className="py-2 px-3.5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className={s.isCurrent ? 'text-blue-700 font-semibold' : 'text-slate-900'}>
                        {s.pointWeightGrains} gr
                      </span>
                      {s.isCurrent && (
                        <span className="text-[11px] font-sans text-blue-700">当前</span>
                      )}
                    </span>
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {s.totalMassGrains}gr · {Math.round(s.speedFps)}fps
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {s.focPct.toFixed(1)}%
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {formatGapShort(s.gap18mCm)}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {formatGapShort(s.gap30mCm)}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                    下 {(s.maxGapBelowCm / 100).toFixed(2)}m @ {Math.round(s.maxGapDistM)}m
                  </td>
                  <td className="py-2 px-3.5 whitespace-nowrap font-semibold text-slate-900">
                    {s.pointOnDistanceM !== null ? `${s.pointOnDistanceM.toFixed(1)} m` : '> 120 m'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
