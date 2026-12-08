import React, { useMemo, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import {
  GapBallisticParams,
  GapBallisticSolution,
  TrajectoryPoint,
} from '../lib/ballistics';

interface TrajectoryStageProps {
  params: GapBallisticParams;
  solution: GapBallisticSolution;
  simProgress: number;
  isPlaying: boolean;
  playbackSpeed: 1 | 0.25;
  onTogglePlay: () => void;
  onReplay: () => void;
  onChangePlaybackSpeed: (speed: 1 | 0.25) => void;
}

function interpolatePointAtDist(points: TrajectoryPoint[], targetDist: number): TrajectoryPoint {
  if (points.length === 0) {
    return { t: 0, x: 0, y: 0, losDist: 0, losHeight: 0, speed: 0, dropFromBore: 0 };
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
    return { t: 0, x: 0, y: 0, losDist: 0, losHeight: 0, speed: 0, dropFromBore: 0 };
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
  const [showBullseyeAimArc, setShowBullseyeAimArc] = useState(true);

  const svgWidth = 760;
  const sideTop = 26;
  const sideHeight = 250;
  const svgHeight = sideTop + sideHeight + 34;

  const padLeft = 58;
  const padRight = 34;
  const plotWidth = svgWidth - padLeft - padRight;
  const maxD = Math.max(8, params.targetDistanceM);

  const toX = (distM: number) => padLeft + (distM / maxD) * plotWidth;

  // Dynamic vertical domain including bullseye, arrow arc, and eye-to-tip sight line
  const { yMinM, yMaxM } = useMemo(() => {
    const aimYM = solution.aimYCm / 100;
    const allHeights = [
      0,
      -params.eyeToNockCm / 100,
      aimYM,
      ...solution.hitBullseyeTrajectory.map((p) => p.losHeight),
      ...(showBullseyeAimArc ? solution.pointOnSightTrajectory.map((p) => p.losHeight) : []),
    ];
    const rawMin = Math.min(...allHeights);
    const rawMax = Math.max(...allHeights);
    const span = Math.max(0.8, rawMax - rawMin);
    return {
      yMinM: rawMin - span * 0.16,
      yMaxM: rawMax + span * 0.2,
    };
  }, [solution, params.eyeToNockCm, showBullseyeAimArc]);

  const toSideY = (heightM: number) => {
    const ratio = (heightM - yMinM) / Math.max(0.1, yMaxM - yMinM);
    return sideTop + sideHeight * (1 - ratio);
  };

  const buildSidePath = (pts: TrajectoryPoint[]) =>
    pts
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'}${toX(p.losDist).toFixed(1)},${toSideY(p.losHeight).toFixed(1)}`
      )
      .join(' ');

  const distStep = maxD <= 25 ? 5 : maxD <= 50 ? 10 : 15;
  const distTicks: number[] = [];
  for (let d = 0; d <= maxD; d += distStep) {
    distTicks.push(d);
  }
  if (distTicks[distTicks.length - 1] !== maxD) {
    distTicks.push(maxD);
  }

  const apexPt = useMemo(() => {
    let best = solution.hitBullseyeTrajectory[0];
    for (const pt of solution.hitBullseyeTrajectory) {
      if (pt.losHeight > best.losHeight) best = pt;
    }
    return best;
  }, [solution.hitBullseyeTrajectory]);

  const activeTime = simProgress * solution.flightTimeS;
  const animPt = interpolatePointAtTime(solution.hitBullseyeTrajectory, activeTime);
  const probePt =
    hoverDist !== null ? interpolatePointAtDist(solution.hitBullseyeTrajectory, hoverDist) : null;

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

  const aimYM = solution.aimYCm / 100;

  return (
    <section
      id="trajectory-view"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            侧视箭道与眼-箭头瞄准视线几何剖面
          </h2>
          <span className="hidden sm:inline text-xs text-slate-500 truncate">
            直观对比“箭道抛物线”与“眼睛穿过箭头的视线交点”
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none mr-1">
            <input
              type="checkbox"
              checked={showBullseyeAimArc}
              onChange={(e) => setShowBullseyeAimArc(e.target.checked)}
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="whitespace-nowrap">对比直瞄靶心箭道</span>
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

      {/* Legend + Live Probe Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2 bg-slate-50/70 border-b border-slate-200 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-4 h-0.5 bg-blue-700 inline-block" />
            命中靶心箭道
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-700 inline-block" />
            眼→箭头视线（指向差距瞄点）
          </span>
          {showBullseyeAimArc && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-4 h-0.5 border-t border-dashed border-amber-600 inline-block" />
              若箭头直瞄靶心的箭道
            </span>
          )}
        </div>

        <div className="font-mono tabular-nums text-[11px] text-slate-700">
          {probePt ? (
            <span>
              探针 {probePt.losDist.toFixed(1)}m · t={probePt.t.toFixed(2)}s · 相对靶心线{' '}
              {probePt.losHeight >= 0 ? '+' : ''}
              {(probePt.losHeight * 100).toFixed(1)}cm · 瞬时箭速 {probePt.speed.toFixed(1)}m/s · 下坠{' '}
              {(probePt.dropFromBore * 100).toFixed(0)}cm
            </span>
          ) : (
            <span className="text-slate-500">
              飞行 t={activeTime.toFixed(2)}s / {solution.flightTimeS.toFixed(2)}s · 离弦仰角{' '}
              {solution.launchPitchDeg.toFixed(2)}° · 视线俯角 {solution.tipSightAngleDeg.toFixed(2)}°
            </span>
          )}
        </div>
      </div>

      {/* Side Elevation SVG */}
      <div className="px-3 py-3">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverDist(null)}
        >
          <text x={padLeft} y={15} className="fill-slate-700 text-[11px] font-semibold">
            侧视剖面（纵轴为相对眼-靶心连线的垂直高度）
          </text>
          <text
            x={svgWidth - padRight}
            y={15}
            textAnchor="end"
            className="fill-slate-400 text-[10px] font-mono"
          >
            最高点 +{solution.maxApexAboveLosM.toFixed(2)}m · 重力下坠 {solution.totalGravityDropCm.toFixed(0)}cm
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

          {/* Vertical distance grid lines */}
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
                <text
                  x={gx}
                  y={sideTop + sideHeight + 17}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {d}m
                </text>
              </g>
            );
          })}

          {/* Horizontal Eye-to-Bullseye Line of Sight (y = 0) */}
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
            className="fill-slate-700 text-[10px] font-mono font-medium"
          >
            0.0m 靶心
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

          {/* Eye -> Arrow Tip Sight Ray extending down to Gap Aim Point on Target Plane */}
          <line
            x1={toX(0)}
            y1={toSideY(0)}
            x2={toX(maxD)}
            y2={toSideY(aimYM)}
            stroke="#047857"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
          <circle
            cx={toX(maxD)}
            cy={toSideY(aimYM)}
            r={4}
            fill="#047857"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
          <text
            x={toX(maxD) - 8}
            y={Math.min(sideTop + sideHeight - 6, toSideY(aimYM) + 14)}
            textAnchor="end"
            className="fill-emerald-800 text-[10px] font-mono font-medium"
          >
            箭头瞄点 {aimYM >= 0 ? '+' : ''}
            {aimYM.toFixed(2)}m
          </text>

          {/* Target face vertical marker on side view */}
          <line
            x1={toX(maxD)}
            y1={Math.max(sideTop + 4, toSideY(params.targetFaceCm / 200))}
            x2={toX(maxD)}
            y2={Math.min(sideTop + sideHeight - 4, toSideY(-params.targetFaceCm / 200))}
            stroke="#CA8A04"
            strokeWidth="4.5"
            strokeLinecap="round"
          />

          {/* Optional trajectory when aiming arrow tip directly at bullseye */}
          {showBullseyeAimArc && (
            <path
              d={buildSidePath(solution.pointOnSightTrajectory)}
              fill="none"
              stroke="#D97706"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              opacity={0.8}
            />
          )}

          {/* Actual trajectory hitting bullseye */}
          <path
            d={buildSidePath(solution.hitBullseyeTrajectory)}
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.4"
          />

          {/* Apex callout */}
          {apexPt && apexPt.losHeight > 0.06 && (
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
                stroke="#1D4ED8"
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

          {/* Animated arrow position */}
          <circle
            cx={toX(animPt.losDist)}
            cy={toSideY(animPt.losHeight)}
            r={4.5}
            fill="#1D4ED8"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />

          {/* Hover probe */}
          {probePt && (
            <g className="pointer-events-none">
              <line
                x1={toX(probePt.losDist)}
                y1={sideTop}
                x2={toX(probePt.losDist)}
                y2={sideTop + sideHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <circle
                cx={toX(probePt.losDist)}
                cy={toSideY(probePt.losHeight)}
                r={4}
                fill="#0F172A"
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
