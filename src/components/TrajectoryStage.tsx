import React, { useMemo, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { BallisticParams, BallisticSolution, TrajectoryPoint } from '../lib/ballistics';

interface TrajectoryStageProps {
  params: BallisticParams;
  solution: BallisticSolution;
  simProgress: number; // 0..1
  isPlaying: boolean;
  playbackSpeed: 1 | 0.25;
  onTogglePlay: () => void;
  onReplay: () => void;
  onChangePlaybackSpeed: (speed: 1 | 0.25) => void;
}

function interpolatePointAtDist(points: TrajectoryPoint[], targetDist: number): TrajectoryPoint {
  if (points.length === 0) {
    return { t: 0, x: 0, y: 0, z: 0, losDist: 0, losHeight: 0, speed: 0, dropFromBore: 0 };
  }
  if (targetDist <= points[0].losDist) return points[0];
  const last = points[points.length - 1];
  if (targetDist >= last.losDist) return last;

  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    if (p1.losDist >= targetDist) {
      const span = p1.losDist - p0.losDist || 1;
      const f = (targetDist - p0.losDist) / span;
      return {
        t: p0.t + f * (p1.t - p0.t),
        x: p0.x + f * (p1.x - p0.x),
        y: p0.y + f * (p1.y - p0.y),
        z: p0.z + f * (p1.z - p0.z),
        losDist: targetDist,
        losHeight: p0.losHeight + f * (p1.losHeight - p0.losHeight),
        speed: p0.speed + f * (p1.speed - p0.speed),
        dropFromBore: p0.dropFromBore + f * (p1.dropFromBore - p0.dropFromBore),
      };
    }
  }
  return last;
}

function interpolatePointAtTime(points: TrajectoryPoint[], targetTime: number): TrajectoryPoint {
  if (points.length === 0) {
    return { t: 0, x: 0, y: 0, z: 0, losDist: 0, losHeight: 0, speed: 0, dropFromBore: 0 };
  }
  if (targetTime <= 0) return points[0];
  const last = points[points.length - 1];
  if (targetTime >= last.t) return last;

  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    if (p1.t >= targetTime) {
      const span = p1.t - p0.t || 1;
      const f = (targetTime - p0.t) / span;
      return {
        t: targetTime,
        x: p0.x + f * (p1.x - p0.x),
        y: p0.y + f * (p1.y - p0.y),
        z: p0.z + f * (p1.z - p0.z),
        losDist: p0.losDist + f * (p1.losDist - p0.losDist),
        losHeight: p0.losHeight + f * (p1.losHeight - p0.losHeight),
        speed: p0.speed + f * (p1.speed - p0.speed),
        dropFromBore: p0.dropFromBore + f * (p1.dropFromBore - p0.dropFromBore),
      };
    }
  }
  return last;
}

export const TrajectoryStage: React.FC<TrajectoryStageProps> = ({
  params,
  solution,
  simProgress,
  isPlaying,
  playbackSpeed,
  onTogglePlay,
  onReplay,
  onChangePlaybackSpeed,
}) => {
  const [hoverDist, setHoverDist] = useState<number | null>(null);
  const [showCompensated, setShowCompensated] = useState(true);

  const svgWidth = 760;
  const sideTop = 26;
  const sideHeight = 230;
  const gapBetween = 34;
  const topViewTop = sideTop + sideHeight + gapBetween;
  const topViewHeight = 148;
  const svgHeight = topViewTop + topViewHeight + 34;

  const padLeft = 56;
  const padRight = 28;
  const plotWidth = svgWidth - padLeft - padRight;
  const maxD = Math.max(10, params.targetDistanceM);

  const toX = (distM: number) => padLeft + (distM / maxD) * plotWidth;

  // Dynamic vertical domain for side elevation (relative to line-of-sight)
  const { yMinM, yMaxM } = useMemo(() => {
    const allHeights = [
      0,
      -params.sightOffsetCm / 100,
      ...solution.calmTrajectory.map((p) => p.losHeight),
      ...solution.windTrajectory.map((p) => p.losHeight),
      ...(showCompensated ? solution.compensatedTrajectory.map((p) => p.losHeight) : []),
    ];
    const rawMin = Math.min(...allHeights);
    const rawMax = Math.max(...allHeights);
    const span = Math.max(0.6, rawMax - rawMin);
    return {
      yMinM: rawMin - span * 0.18,
      yMaxM: rawMax + span * 0.22,
    };
  }, [solution, params.sightOffsetCm, showCompensated]);

  const toSideY = (heightM: number) => {
    const ratio = (heightM - yMinM) / (yMaxM - yMinM);
    return sideTop + sideHeight * (1 - ratio);
  };

  // Dynamic symmetric lateral domain for top-down drift (in cm)
  const zHalfSpanCm = useMemo(() => {
    const maxAbsZ = Math.max(
      25,
      ...solution.windTrajectory.map((p) => Math.abs(p.z * 100)),
      ...solution.compensatedTrajectory.map((p) => Math.abs(p.z * 100))
    );
    // Clean round scale: 30, 50, 80, 120, 200, ...
    const padded = maxAbsZ * 1.25;
    if (padded <= 30) return 30;
    if (padded <= 60) return 60;
    if (padded <= 100) return 100;
    if (padded <= 150) return 150;
    return Math.ceil(padded / 50) * 50;
  }, [solution]);

  // Top-down view: looking from above, LEFT of range is top (-z), RIGHT of range is bottom (+z)
  const toTopY = (zCm: number) => {
    const center = topViewTop + topViewHeight / 2;
    return center + (zCm / zHalfSpanCm) * (topViewHeight * 0.44);
  };

  const buildSidePath = (pts: TrajectoryPoint[]) =>
    pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.losDist).toFixed(1)},${toSideY(p.losHeight).toFixed(1)}`)
      .join(' ');

  const buildTopPath = (pts: TrajectoryPoint[]) =>
    pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.losDist).toFixed(1)},${toTopY(p.z * 100).toFixed(1)}`)
      .join(' ');

  // Distance tick marks
  const distStep = maxD <= 30 ? 5 : maxD <= 60 ? 10 : 15;
  const distTicks: number[] = [];
  for (let d = 0; d <= maxD; d += distStep) {
    distTicks.push(d);
  }
  if (distTicks[distTicks.length - 1] !== maxD) {
    distTicks.push(maxD);
  }

  // Apex point on actual wind trajectory
  const apexPt = useMemo(() => {
    let best = solution.windTrajectory[0];
    for (const pt of solution.windTrajectory) {
      if (pt.losHeight > best.losHeight) best = pt;
    }
    return best;
  }, [solution.windTrajectory]);

  // Live animated arrow position
  const activeTime = simProgress * solution.flightTimeS;
  const animWindPt = interpolatePointAtTime(solution.windTrajectory, activeTime);
  const animCompPt = interpolatePointAtTime(solution.compensatedTrajectory, activeTime);

  // Hovered probe point
  const probeWind = hoverDist !== null ? interpolatePointAtDist(solution.windTrajectory, hoverDist) : null;
  const probeCalm = hoverDist !== null ? interpolatePointAtDist(solution.calmTrajectory, hoverDist) : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = svgWidth / rect.width;
    const svgX = (e.clientX - rect.left) * scaleX;
    if (svgX < padLeft || svgX > svgWidth - padRight) {
      setHoverDist(null);
      return;
    }
    const dist = ((svgX - padLeft) / plotWidth) * maxD;
    setHoverDist(Math.max(0, Math.min(maxD, dist)));
  };

  // Wind streamlines vector for top-down view
  const windRad = (params.windAngleDeg * Math.PI) / 180;
  // In top-down SVG: +x is downrange (right), +y is range-right (down)
  // Wind velocity: wx = -W*cos(phi), wz = -W*sin(phi)
  const wUnitX = -Math.cos(windRad);
  const wUnitY = -Math.sin(windRad);
  const hasWind = params.windSpeedMs > 0.1;

  return (
    <section
      id="trajectory-view"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            箭道弹道剖面与风偏轨迹
          </h2>
          <span className="hidden sm:inline text-xs text-slate-500 truncate">
            悬停轨迹可逐米探针测速与查偏 · 仰俯角 {params.slopeDeg > 0 ? `+${params.slopeDeg}°` : `${params.slopeDeg}°`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none mr-1">
            <input
              type="checkbox"
              checked={showCompensated}
              onChange={(e) => setShowCompensated(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span className="whitespace-nowrap">显示修正箭道</span>
          </label>

          <div className="inline-flex rounded border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
            <button
              type="button"
              onClick={() => onChangePlaybackSpeed(1)}
              className={`px-2 py-0.5 rounded font-mono transition-colors ${
                playbackSpeed === 1 ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
              }`}
            >
              1×
            </button>
            <button
              type="button"
              onClick={() => onChangePlaybackSpeed(0.25)}
              className={`px-2 py-0.5 rounded font-mono transition-colors ${
                playbackSpeed === 0.25 ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-500'
              }`}
            >
              0.25× 慢放
            </button>
          </div>

          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? '暂停' : '回放'}
          </button>

          <button
            type="button"
            onClick={onReplay}
            aria-label="重新发射模拟"
            className="p-1.5 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
            title="重新发射"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Legend + Live Probe Readout Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 bg-slate-50/70 border-b border-slate-200 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-4 h-0.5 bg-slate-400 border-t border-dashed border-slate-500 inline-block" />
            无风基准
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-4 h-0.5 bg-red-600 inline-block" />
            直瞄靶心实测轨
          </span>
          {showCompensated && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-4 h-0.5 bg-emerald-700 inline-block" />
              修正瞄点命中轨
            </span>
          )}
        </div>

        <div className="font-mono tabular-nums text-[11px] text-slate-700">
          {probeWind && probeCalm ? (
            <span>
              探针 {probeWind.losDist.toFixed(1)}m · t={probeWind.t.toFixed(2)}s · 高低{' '}
              {probeWind.losHeight >= 0 ? '+' : ''}
              {(probeWind.losHeight * 100).toFixed(1)}cm · 风偏{' '}
              {probeWind.z >= 0 ? '右' : '左'}
              {Math.abs(probeWind.z * 100).toFixed(1)}cm · 箭速 {probeWind.speed.toFixed(1)}m/s
            </span>
          ) : (
            <span className="text-slate-500">
              飞行 t={activeTime.toFixed(2)}s / {solution.flightTimeS.toFixed(2)}s · 离弦仰角{' '}
              {solution.launchPitchDeg.toFixed(2)}°
            </span>
          )}
        </div>
      </div>

      {/* Dual Synchronized SVG Viewport */}
      <div className="px-3 py-3">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverDist(null)}
        >
          <defs>
            <marker
              id="streamline-arrow"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0.8 L5.5,3 L0,5.2 Z" fill="#93C5FD" />
            </marker>
          </defs>

          {/* ================= TOP PANEL: SIDE ELEVATION ================= */}
          <text
            x={padLeft}
            y={15}
            className="fill-slate-700 text-[11px] font-semibold"
          >
            侧视高低剖面（相对瞄准线高度）
          </text>
          <text
            x={svgWidth - padRight}
            y={15}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            最高点 +{solution.maxApexAboveLosM.toFixed(2)} m · 重力总下坠 {solution.totalGravityDropCm.toFixed(0)} cm
          </text>

          <rect
            x={padLeft}
            y={sideTop}
            width={plotWidth}
            height={sideHeight}
            fill="#FAFBFC"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {/* Vertical distance grid lines spanning BOTH panels */}
          {distTicks.map((d) => {
            const gx = toX(d);
            return (
              <g key={`grid-d-${d}`}>
                <line
                  x1={gx}
                  y1={sideTop}
                  x2={gx}
                  y2={sideTop + sideHeight}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray={d === 0 || d === maxD ? undefined : '2 3'}
                />
                <line
                  x1={gx}
                  y1={topViewTop}
                  x2={gx}
                  y2={topViewTop + topViewHeight}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray={d === 0 || d === maxD ? undefined : '2 3'}
                />
                <text
                  x={gx}
                  y={topViewTop + topViewHeight + 17}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {d}m
                </text>
              </g>
            );
          })}

          {/* Horizontal Line of Sight (losHeight = 0) */}
          <line
            x1={padLeft}
            y1={toSideY(0)}
            x2={svgWidth - padRight}
            y2={toSideY(0)}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x={padLeft - 6}
            y={toSideY(0) + 3}
            textAnchor="end"
            className="fill-slate-600 text-[10px] font-mono font-medium"
          >
            0.0m
          </text>
          <text
            x={padLeft - 6}
            y={sideTop + 10}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            +{yMaxM.toFixed(1)}m
          </text>
          <text
            x={padLeft - 6}
            y={sideTop + sideHeight - 3}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            {yMinM.toFixed(1)}m
          </text>

          {/* Target face vertical marker on side view */}
          <line
            x1={toX(maxD)}
            y1={Math.max(sideTop + 4, toSideY(params.targetFaceCm / 200))}
            x2={toX(maxD)}
            y2={Math.min(sideTop + sideHeight - 4, toSideY(-params.targetFaceCm / 200))}
            stroke="#CA8A04"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Calm reference trajectory */}
          <path
            d={buildSidePath(solution.calmTrajectory)}
            fill="none"
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />

          {/* Compensated trajectory */}
          {showCompensated && (
            <path
              d={buildSidePath(solution.compensatedTrajectory)}
              fill="none"
              stroke="#047857"
              strokeWidth="1.75"
              opacity={0.85}
            />
          )}

          {/* Live uncompensated wind trajectory */}
          <path
            d={buildSidePath(solution.windTrajectory)}
            fill="none"
            stroke="#DC2626"
            strokeWidth="2.25"
          />

          {/* Apex callout */}
          {apexPt && apexPt.losHeight > 0.08 && (
            <g>
              <line
                x1={toX(apexPt.losDist)}
                y1={toSideY(apexPt.losHeight)}
                x2={toX(apexPt.losDist)}
                y2={toSideY(0)}
                stroke="#CBD5E1"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={toX(apexPt.losDist)}
                cy={toSideY(apexPt.losHeight)}
                r={3.5}
                fill="#FFFFFF"
                stroke="#DC2626"
                strokeWidth="1.75"
              />
              <text
                x={toX(apexPt.losDist)}
                y={Math.max(sideTop + 14, toSideY(apexPt.losHeight) - 8)}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-mono"
              >
                顶点 +{(apexPt.losHeight * 100).toFixed(0)}cm @ {apexPt.losDist.toFixed(0)}m
              </text>
            </g>
          )}

          {/* Animated arrow position in side view */}
          <circle
            cx={toX(animWindPt.losDist)}
            cy={toSideY(animWindPt.losHeight)}
            r={4.5}
            fill="#DC2626"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />
          {showCompensated && (
            <circle
              cx={toX(animCompPt.losDist)}
              cy={toSideY(animCompPt.losHeight)}
              r={3.5}
              fill="#047857"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          )}

          {/* ================= BOTTOM PANEL: TOP-DOWN WIND DRIFT ================= */}
          <text
            x={padLeft}
            y={topViewTop - 10}
            className="fill-slate-700 text-[11px] font-semibold"
          >
            俯视水平风偏轨迹（左偏向上 / 右偏向下）
          </text>
          <text
            x={svgWidth - padRight}
            y={topViewTop - 10}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            终端横偏 {solution.centerAimImpact.xCm >= 0 ? '右' : '左'}
            {Math.abs(solution.centerAimImpact.xCm).toFixed(1)} cm
          </text>

          <rect
            x={padLeft}
            y={topViewTop}
            width={plotWidth}
            height={topViewHeight}
            fill="#FAFBFC"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {/* Subtle directional wind streamlines in top-down panel */}
          {hasWind &&
            [0.2, 0.4, 0.6, 0.8].map((fx, i) => {
              const cx = padLeft + plotWidth * fx;
              const cy = topViewTop + topViewHeight * (i % 2 === 0 ? 0.32 : 0.68);
              const len = 18 + Math.min(20, params.windSpeedMs * 1.4);
              return (
                <line
                  key={`wind-stream-${i}`}
                  x1={cx - wUnitX * len * 0.5}
                  y1={cy - wUnitY * len * 0.5}
                  x2={cx + wUnitX * len * 0.5}
                  y2={cy + wUnitY * len * 0.5}
                  stroke="#BFDBFE"
                  strokeWidth="1.25"
                  markerEnd="url(#streamline-arrow)"
                />
              );
            })}

          {/* Centerline z = 0 */}
          <line
            x1={padLeft}
            y1={toTopY(0)}
            x2={svgWidth - padRight}
            y2={toTopY(0)}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Top-down Y-axis labels */}
          <text
            x={padLeft - 6}
            y={topViewTop + 12}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            左{zHalfSpanCm}
          </text>
          <text
            x={padLeft - 6}
            y={toTopY(0) + 3}
            textAnchor="end"
            className="fill-slate-600 text-[10px] font-mono font-medium"
          >
            0cm
          </text>
          <text
            x={padLeft - 6}
            y={topViewTop + topViewHeight - 4}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            右{zHalfSpanCm}
          </text>

          {/* Target face width bar in top-down view */}
          <line
            x1={toX(maxD)}
            y1={Math.max(topViewTop + 4, toTopY(-params.targetFaceCm / 2))}
            x2={toX(maxD)}
            y2={Math.min(topViewTop + topViewHeight - 4, toTopY(params.targetFaceCm / 2))}
            stroke="#CA8A04"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Compensated top-down curve */}
          {showCompensated && (
            <path
              d={buildTopPath(solution.compensatedTrajectory)}
              fill="none"
              stroke="#047857"
              strokeWidth="1.75"
              opacity={0.85}
            />
          )}

          {/* Uncompensated top-down wind drift curve */}
          <path
            d={buildTopPath(solution.windTrajectory)}
            fill="none"
            stroke="#DC2626"
            strokeWidth="2.25"
          />

          {/* Animated arrow in top-down view */}
          <circle
            cx={toX(animWindPt.losDist)}
            cy={toTopY(animWindPt.z * 100)}
            r={4.5}
            fill="#DC2626"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />
          {showCompensated && (
            <circle
              cx={toX(animCompPt.losDist)}
              cy={toTopY(animCompPt.z * 100)}
              r={3.5}
              fill="#047857"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          )}

          {/* Synchronized vertical hover probe */}
          {probeWind && (
            <g className="pointer-events-none">
              <line
                x1={toX(probeWind.losDist)}
                y1={sideTop}
                x2={toX(probeWind.losDist)}
                y2={sideTop + sideHeight}
                stroke="#1D4ED8"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <line
                x1={toX(probeWind.losDist)}
                y1={topViewTop}
                x2={toX(probeWind.losDist)}
                y2={topViewTop + topViewHeight}
                stroke="#1D4ED8"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <circle
                cx={toX(probeWind.losDist)}
                cy={toSideY(probeWind.losHeight)}
                r={4}
                fill="#1D4ED8"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <circle
                cx={toX(probeWind.losDist)}
                cy={toTopY(probeWind.z * 100)}
                r={4}
                fill="#1D4ED8"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
            </g>
          )}
        </svg>
      </div>
    </section>
  );
};
