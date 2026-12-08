import React, { useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import {
  GapBallisticParams,
  GapBallisticSolution,
  simulateFullPointOnTrajectory,
  TrajectoryPoint,
} from '../lib/ballistics';

type ProfileViewMode = 'schematic' | 'true-scale' | 'point-on';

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
  const [viewMode, setViewMode] = useState<ProfileViewMode>('schematic');
  const [hoverDist, setHoverDist] = useState<number | null>(null);
  const [showBullseyeAimArc, setShowBullseyeAimArc] = useState(true);
  const draggingPointerIdRef = useRef<number | null>(null);

  const fullPointOn = useMemo(
    () => simulateFullPointOnTrajectory(params, solution),
    [params, solution]
  );

  const isSchematic = viewMode === 'schematic';
  const isTrueScale = viewMode === 'true-scale';
  const isPointOnMode = viewMode === 'point-on';

  const svgWidth = 760;
  const sideTop = 30;
  const sideHeight = 264;
  const svgHeight = sideTop + sideHeight + 36;

  const padLeft = 56;
  const padRight = isSchematic ? 102 : isPointOnMode ? 76 : 64;
  const plotWidth = svgWidth - padLeft - padRight;

  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const aimYM = isPointOnMode ? 0 : solution.aimYCm / 100;
  const maxD = isPointOnMode
    ? Math.max(10, fullPointOn.endDistanceM)
    : Math.max(8, params.targetDistanceM);

  const activeTrajectory = isPointOnMode ? fullPointOn.points : solution.hitBullseyeTrajectory;
  const activeFlightTimeS = isPointOnMode ? fullPointOn.flightTimeS : solution.flightTimeS;
  const activeLaunchPitchDeg = isPointOnMode ? fullPointOn.launchPitchDeg : solution.launchPitchDeg;
  const activeRelPitchRad = ((activeLaunchPitchDeg - params.slopeDeg) * Math.PI) / 180;
  const boreEndM = -eyeToNockM + maxD * Math.tan(activeRelPitchRad);

  // Coordinate mapping per mode (including strict 1:1 isotropic scale for 'true-scale')
  const { yMinM, yMaxM, trueScalePxPerM } = useMemo(() => {
    if (isTrueScale) {
      const faceHalfM = params.targetFaceCm / 200;
      const allHeights = [
        0,
        -eyeToNockM,
        aimYM,
        boreEndM,
        faceHalfM,
        -faceHalfM,
        ...solution.hitBullseyeTrajectory.map((p) => p.losHeight),
        ...(showBullseyeAimArc ? solution.pointOnSightTrajectory.map((p) => p.losHeight) : []),
      ];
      const rawMin = Math.min(...allHeights);
      const rawMax = Math.max(...allHeights);
      const requiredVertSpan = Math.max(0.8, (rawMax - rawMin) * 1.24);
      const pxPerM = Math.min(plotWidth / maxD, sideHeight / requiredVertSpan);
      const totalVertSpanM = sideHeight / pxPerM;
      const midM = (rawMin + rawMax) * 0.5;
      return {
        yMinM: midM - totalVertSpanM * 0.5,
        yMaxM: midM + totalVertSpanM * 0.5,
        trueScalePxPerM: pxPerM,
      };
    }

    if (isPointOnMode) {
      const apexM = Math.max(0.3, fullPointOn.maxApexAboveLosM);
      const boreCapM = Math.min(boreEndM, Math.max(apexM * 1.85, apexM + 0.6));
      const allHeights = [
        0,
        -Math.max(0.35, eyeToNockM * 2),
        boreCapM,
        ...fullPointOn.points.map((p) => p.losHeight),
      ];
      const rawMin = Math.min(...allHeights);
      const rawMax = Math.max(...allHeights);
      const span = Math.max(1.0, rawMax - rawMin);
      return {
        yMinM: rawMin - span * 0.14,
        yMaxM: rawMax + span * 0.16,
        trueScalePxPerM: 0,
      };
    }

    // Schematic mode: include magnified archer room + aim point + trajectory + reasonable bore headroom
    const apexM = Math.max(0.25, solution.maxApexAboveLosM);
    const boreHintM = Math.min(boreEndM, Math.max(0.9, apexM * 2.4));
    const allHeights = [
      0,
      -0.55,
      aimYM,
      boreHintM,
      ...solution.hitBullseyeTrajectory.map((p) => p.losHeight),
      ...(showBullseyeAimArc ? solution.pointOnSightTrajectory.map((p) => p.losHeight) : []),
    ];
    const rawMin = Math.min(...allHeights);
    const rawMax = Math.max(...allHeights);
    const span = Math.max(0.95, rawMax - rawMin);
    return {
      yMinM: rawMin - span * 0.16,
      yMaxM: rawMax + span * 0.2,
      trueScalePxPerM: 0,
    };
  }, [
    isTrueScale,
    isPointOnMode,
    params.targetFaceCm,
    eyeToNockM,
    aimYM,
    boreEndM,
    solution,
    fullPointOn,
    showBullseyeAimArc,
    plotWidth,
    maxD,
    sideHeight,
  ]);

  const toSideY = (heightM: number) => {
    const ratio = (heightM - yMinM) / Math.max(0.1, yMaxM - yMinM);
    return sideTop + sideHeight * (1 - ratio);
  };

  // Horizontal layout for all 3 modes
  const eyeX = padLeft + 62;
  const arrowLenPx = 114 + ((Math.max(66, Math.min(84, params.arrowLengthCm)) - 66) / 18) * 38;
  const tipX = eyeX + arrowLenPx;
  const breakX = tipX + 20;
  const targetX = isTrueScale ? padLeft + maxD * trueScalePxPerM : svgWidth - padRight;
  const flightSpanPx = Math.max(120, targetX - tipX);

  const linearToX = (distM: number) =>
    isTrueScale
      ? padLeft + distM * trueScalePxPerM
      : padLeft + (distM / maxD) * plotWidth;

  const toSchematicX = (distM: number) => tipX + (distM / maxD) * flightSpanPx;
  const toX = isSchematic ? toSchematicX : linearToX;

  const losY = toSideY(0);
  const aimTargetY = toSideY(aimYM);

  // Schematic Collinear Eye -> Arrow Tip -> Target Aim Point ray
  const tipFrac = (tipX - eyeX) / Math.max(1, targetX - eyeX);
  const tipY = losY + tipFrac * (aimTargetY - losY);

  // Magnified Eye-to-Nock geometry
  const hPxVisual = Math.max(24, Math.min(78, params.eyeToNockCm * 4.8));
  const minPitchRisePx =
    solution.launchPitchDeg > 0
      ? Math.max(4, Math.min(34, solution.launchPitchDeg * 2.8))
      : solution.launchPitchDeg * 2.5;
  const nockY = Math.min(
    sideTop + sideHeight - 14,
    Math.max(losY + hPxVisual, tipY + minPitchRisePx)
  );

  // Match the exact linear (1 - u) warp of the straight arrow-shaft extension line
  // so trajectory stays strictly below the bore line by exact physical gravity drop at every point
  const toSchematicY = (pts: TrajectoryPoint[], p: TrajectoryPoint, startAnchorY: number) => {
    const u = Math.max(0, Math.min(1, p.losDist / maxD));
    const startOffset = startAnchorY - toSideY(pts[0]?.losHeight ?? 0);
    return toSideY(p.losHeight) + startOffset * (1 - u);
  };

  const buildActivePath = () =>
    activeTrajectory
      .map((p, i) => {
        const px = toX(p.losDist);
        const py = isSchematic
          ? toSchematicY(activeTrajectory, p, tipY)
          : toSideY(p.losHeight);
        return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');

  const buildPointOnComparisonPath = () =>
    solution.pointOnSightTrajectory
      .map((p, i) => {
        const px = toX(p.losDist);
        const py = isSchematic
          ? toSchematicY(solution.pointOnSightTrajectory, p, losY)
          : toSideY(p.losHeight);
        return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');

  // Arrow shaft extension line (箭杆延长线) endpoints
  const boreStartX = isSchematic ? tipX : linearToX(0);
  const boreStartY = isSchematic ? tipY : toSideY(-eyeToNockM);
  const boreEndX = targetX;
  const boreEndY = toSideY(boreEndM);

  // Compute label position along the arrow shaft extension line (either at target or where it exits top edge)
  const boreLabelPos = useMemo(() => {
    if (boreEndY >= sideTop + 12 && boreEndY <= sideTop + sideHeight - 10) {
      return {
        x: boreEndX - 8,
        y: Math.max(sideTop + 13, boreEndY - 6),
        anchor: 'end' as const,
        atTarget: true,
      };
    }
    // Line exits top edge y = sideTop + 12
    const targetY = sideTop + 13;
    const dy = boreEndY - boreStartY;
    const t = Math.abs(dy) > 1e-3 ? (targetY - boreStartY) / dy : 0.5;
    const clampedT = Math.max(0.12, Math.min(0.92, t));
    const ex = boreStartX + clampedT * (boreEndX - boreStartX);
    return {
      x: Math.min(targetX - 10, Math.max(padLeft + 10, ex + 8)),
      y: sideTop + 14,
      anchor: (ex > targetX - 120 ? 'end' : 'start') as 'start' | 'end',
      atTarget: false,
    };
  }, [boreStartX, boreStartY, boreEndX, boreEndY, sideTop, sideHeight, targetX, padLeft]);

  // Distance axis ticks
  const distStep = maxD <= 25 ? 5 : maxD <= 55 ? 10 : 15;
  const distTicks: number[] = [];
  for (let d = 0; d < maxD; d += distStep) {
    distTicks.push(d);
  }
  // Avoid overlapping last tick with maxD label
  if (distTicks.length > 0 && maxD - distTicks[distTicks.length - 1] < distStep * 0.45) {
    distTicks.pop();
  }
  distTicks.push(maxD);

  const visibleTicks = isSchematic
    ? distTicks.filter((d) => d === maxD || toSchematicX(d) > breakX + 26)
    : distTicks;

  const apexPt = useMemo(() => {
    let best = activeTrajectory[0];
    for (const pt of activeTrajectory) {
      if (pt.losHeight > best.losHeight) best = pt;
    }
    return best;
  }, [activeTrajectory]);

  const activeTime = simProgress * activeFlightTimeS;
  const animPt = interpolatePointAtTime(activeTrajectory, activeTime);
  const probePt = hoverDist !== null ? interpolatePointAtDist(activeTrajectory, hoverDist) : null;

  // Reference point at user's current targetDistanceM when viewing Point-On mode
  const currentDistOnPointOnPt =
    isPointOnMode && params.targetDistanceM < maxD - 1.5
      ? interpolatePointAtDist(fullPointOn.points, params.targetDistanceM)
      : null;

  const updateProbeFromClientX = (
    svgEl: SVGSVGElement,
    clientX: number,
    clampOutside: boolean
  ) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const scaleX = svgWidth / rect.width;
    const svgX = (clientX - rect.left) * scaleX;
    const minX = isSchematic ? tipX : padLeft;
    const maxX = targetX;
    if (!clampOutside && (svgX < minX || svgX > maxX)) {
      setHoverDist(null);
      return;
    }
    const clampedX = Math.max(minX, Math.min(maxX, svgX));
    const span = Math.max(1, maxX - minX);
    const dist = ((clampedX - minX) / span) * maxD;
    setHoverDist(Math.max(0, Math.min(maxD, dist)));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    draggingPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on unsupported environments
    }
    updateProbeFromClientX(e.currentTarget, e.clientX, true);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPointerIdRef.current === e.pointerId) {
      updateProbeFromClientX(e.currentTarget, e.clientX, true);
    } else if (e.pointerType === 'mouse') {
      updateProbeFromClientX(e.currentTarget, e.clientX, false);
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
      setHoverDist(null);
    }
  };

  // Archer schematic vector helpers
  const shaftDx = tipX - eyeX;
  const shaftDy = tipY - nockY;
  const shaftAngleRad = Math.atan2(shaftDy, shaftDx);
  const shaftAngleDeg = (shaftAngleRad * 180) / Math.PI;
  const bowHandX = eyeX + shaftDx * 0.78;
  const bowHandY = nockY + shaftDy * 0.78;
  const headScale = 1 + ((params.pointWeightGrains - 100) / 400) * 0.65;

  // Sight angle arc at Eye (between horizontal LOS and Eye -> Tip -> Aim Point sight line)
  const sightRayAngleRad = Math.atan2(tipY - losY, tipX - eyeX);
  const trueSightDepressionDeg = Math.abs((Math.atan2(aimYM, maxD) * 180) / Math.PI);
  const arcRadius = 40;
  const arcEndX = eyeX + arcRadius * Math.cos(sightRayAngleRad);
  const arcEndY = losY + arcRadius * Math.sin(sightRayAngleRad);
  const showSightArc = Math.abs(sightRayAngleRad) > 0.04;

  // Ground line Y (only drawn if inside plot bounds)
  const groundHeightM = -params.targetCenterHeightCm / 100;
  const groundY = toSideY(groundHeightM);
  const showGroundLine = groundY >= sideTop + 8 && groundY <= sideTop + sideHeight - 4;

  const animX = toX(animPt.losDist);
  const animY = isSchematic
    ? toSchematicY(activeTrajectory, animPt, tipY)
    : toSideY(animPt.losHeight);

  const probeX = probePt ? toX(probePt.losDist) : 0;
  const probeY = probePt
    ? isSchematic
      ? toSchematicY(activeTrajectory, probePt, tipY)
      : toSideY(probePt.losHeight)
    : 0;

  const apexX = apexPt ? toX(apexPt.losDist) : 0;
  const apexY = apexPt
    ? isSchematic
      ? toSchematicY(activeTrajectory, apexPt, tipY)
      : toSideY(apexPt.losHeight)
    : 0;

  // True-scale miniature arrow tip coordinates
  const trueArrowTipX = linearToX(arrowLengthM * Math.cos(activeRelPitchRad));
  const trueArrowTipY = toSideY(-eyeToNockM + arrowLengthM * Math.sin(activeRelPitchRad));

  const formatDistTick = (d: number) =>
    Number.isInteger(d) ? `${d}m` : `${d.toFixed(1)}m`;

  const modeButtons: Array<{ id: ProfileViewMode; label: string }> = [
    { id: 'schematic', label: '缩比（放大左侧）' },
    { id: 'true-scale', label: '真实比例（绘制到靶子）' },
    { id: 'point-on', label: '归零距离（绘制到归零距离）' },
  ];

  return (
    <section
      id="trajectory-view"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Top Header & Playback Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            侧视箭道与眼-箭头瞄准视线几何剖面
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isPointOnMode && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={showBullseyeAimArc}
                onChange={(e) => setShowBullseyeAimArc(e.target.checked)}
                className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span className="whitespace-nowrap">对比直瞄靶心箭道</span>
            </label>
          )}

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

      {/* Mode Switcher Bar Directly Above Image */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 bg-slate-50/70 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="侧视剖面视图模式">
          {modeButtons.map((btn) => {
            const active = viewMode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setViewMode(btn.id);
                  setHoverDist(null);
                }}
                className={`px-3 py-1.5 text-xs rounded border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 font-medium'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="font-mono tabular-nums text-[11px] text-slate-700">
          {probePt ? (
            <span>
              探针 {probePt.losDist.toFixed(1)}m · t={probePt.t.toFixed(2)}s · 相对靶心线{' '}
              {probePt.losHeight >= 0 ? '+' : ''}
              {(probePt.losHeight * 100).toFixed(1)}cm · 瞬时箭速 {probePt.speed.toFixed(1)}m/s · 离箭杆线{' '}
              {(probePt.dropFromBore * 100).toFixed(0)}cm
            </span>
          ) : (
            <span className="text-slate-500">
              飞行 t={activeTime.toFixed(2)}s / {activeFlightTimeS.toFixed(2)}s · 离弦仰角{' '}
              {activeLaunchPitchDeg.toFixed(2)}° · 眼-箭头夹角 {solution.tipSightAngleDeg.toFixed(2)}°
            </span>
          )}
        </div>
      </div>

      {/* Legend Strip */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-1.5 border-b border-slate-100 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-4 h-0.5 bg-blue-700 inline-block" />
          {isPointOnMode ? '实瞄归零箭道' : '命中靶心箭道'}
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-4 h-0.5 border-t-2 border-dashed border-violet-600 inline-block" />
          箭杆延长线（无重力基准）
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-700 inline-block" />
          {isPointOnMode ? '眼→箭头→靶心水平视线' : '眼→箭头视线（指向差距瞄点）'}
        </span>
        {!isPointOnMode && showBullseyeAimArc && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-4 h-0.5 border-t border-dashed border-amber-600 inline-block" />
            若箭头直瞄靶心的箭道
          </span>
        )}
      </div>

      {/* Side Elevation SVG */}
      <div className="px-3 py-3">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        >
          <defs>
            <clipPath id="traj-plot-clip">
              <rect x={padLeft} y={sideTop} width={plotWidth} height={sideHeight} />
            </clipPath>
          </defs>

          {/* Header Micro-Annotations */}
          {isSchematic && (
            <>
              <text x={padLeft} y={17} className="fill-slate-700 text-[11px] font-semibold">
                射手端几何放大（眼尾距 h / 箭长 L）
              </text>
              <text x={breakX + 10} y={17} className="fill-slate-500 text-[10px] font-mono">
                // 中段弹道压缩示意（0 → {maxD}m）
              </text>
              <text
                x={targetX}
                y={17}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                最高点 +{solution.maxApexAboveLosM.toFixed(2)}m · 下坠 {solution.totalGravityDropCm.toFixed(0)}cm
              </text>
            </>
          )}

          {isTrueScale && (
            <>
              <text x={padLeft} y={17} className="fill-slate-700 text-[11px] font-semibold">
                1:1 真实等比剖面（水平 1m = 垂直 1m · 绘制到 {maxD}m 靶面）
              </text>
              <text
                x={svgWidth - padRight}
                y={17}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                比例 {trueScalePxPerM.toFixed(1)}px/m · 下坠 {solution.totalGravityDropCm.toFixed(0)}cm
              </text>
            </>
          )}

          {isPointOnMode && (
            <>
              <text x={padLeft} y={17} className="fill-slate-700 text-[11px] font-semibold">
                {fullPointOn.isExactPointOn
                  ? `归零全程剖面（实瞄靶心 · 归零距离 ${fullPointOn.endDistanceM.toFixed(1)}m）`
                  : '归零全程剖面（归零距 > 120m，当前绘制至 100m）'}
              </text>
              <text
                x={svgWidth - padRight}
                y={17}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                最高点 +{fullPointOn.maxApexAboveLosM.toFixed(2)}m · 归零总下坠{' '}
                {fullPointOn.totalGravityDropCm.toFixed(0)}cm
              </text>
            </>
          )}

          {/* Main Plot Surface */}
          <rect
            x={padLeft}
            y={sideTop}
            width={plotWidth}
            height={sideHeight}
            fill="#FAFBFC"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {/* Schematic Mode: Magnified Archer Zone Tint + Scale Break Line */}
          {isSchematic && (
            <g>
              <rect
                x={padLeft + 0.5}
                y={sideTop + 0.5}
                width={breakX - padLeft}
                height={sideHeight - 1}
                fill="#F1F5F9"
                fillOpacity={0.62}
              />
              <line
                x1={breakX}
                y1={sideTop}
                x2={breakX}
                y2={sideTop + sideHeight}
                stroke="#CBD5E1"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <rect
                x={breakX - 7}
                y={sideTop + sideHeight - 6}
                width={14}
                height={12}
                fill="#FFFFFF"
              />
              <path
                d={`M ${breakX - 5} ${sideTop + sideHeight + 6} L ${breakX - 1} ${sideTop + sideHeight - 6} M ${breakX + 1} ${sideTop + sideHeight + 6} L ${breakX + 5} ${sideTop + sideHeight - 6}`}
                stroke="#64748B"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <text
                x={padLeft + (breakX - padLeft) / 2}
                y={sideTop + sideHeight + 17}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono"
              >
                射手放大区（L={params.arrowLengthCm.toFixed(0)}cm）
              </text>
            </g>
          )}

          {/* Vertical distance grid lines */}
          {visibleTicks.map((d) => {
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
                  {formatDistTick(d)}
                </text>
              </g>
            );
          })}

          {/* Optional Ground Line Reference */}
          {showGroundLine && (
            <g>
              <line
                x1={isSchematic ? breakX : padLeft}
                y1={groundY}
                x2={targetX}
                y2={groundY}
                stroke="#CBD5E1"
                strokeWidth="1"
                strokeDasharray="6 3"
              />
              <text
                x={isSchematic ? breakX + 8 : padLeft + 8}
                y={groundY - 4}
                className="fill-slate-400 text-[9px] font-mono"
              >
                地面线（靶心下 {(params.targetCenterHeightCm / 100).toFixed(2)}m）
              </text>
            </g>
          )}

          {/* Horizontal Eye-to-Bullseye Line of Sight (y = 0) */}
          <line
            x1={isSchematic ? eyeX : padLeft}
            y1={losY}
            x2={targetX}
            y2={losY}
            stroke={isPointOnMode ? '#047857' : '#94A3B8'}
            strokeWidth={isPointOnMode ? 1.6 : 1}
            strokeDasharray={isPointOnMode ? '5 4' : '4 4'}
          />

          {/* Y-Axis labels */}
          {!isSchematic && (
            <text
              x={padLeft - 6}
              y={losY + 3}
              textAnchor="end"
              className="fill-slate-700 text-[10px] font-mono font-medium"
            >
              0.0m 靶心
            </text>
          )}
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

          {/* Eye -> Arrow Tip Sight Ray (Schematic & True-Scale; Point-On is already on horizontal LOS) */}
          {!isPointOnMode && (
            <line
              x1={isSchematic ? eyeX : linearToX(0)}
              y1={losY}
              x2={targetX}
              y2={aimTargetY}
              stroke="#047857"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />
          )}

          {/* Arrow Shaft Extension Line (箭杆延长线 — Straight Zero-Gravity Bore Line) */}
          <g clipPath="url(#traj-plot-clip)">
            <line
              x1={boreStartX}
              y1={boreStartY}
              x2={boreEndX}
              y2={boreEndY}
              stroke="#7C3AED"
              strokeWidth="1.5"
              strokeDasharray="6 3"
              opacity={0.85}
            />
          </g>

          {/* Arrow Shaft Extension Endpoint & Label */}
          {boreLabelPos.atTarget && (
            <circle
              cx={boreEndX}
              cy={boreEndY}
              r={3}
              fill="#FFFFFF"
              stroke="#7C3AED"
              strokeWidth="1.5"
            />
          )}
          <text
            x={boreLabelPos.x}
            y={boreLabelPos.y}
            textAnchor={boreLabelPos.anchor}
            className="fill-violet-700 text-[9.5px] font-mono font-medium"
          >
            {boreLabelPos.atTarget
              ? `箭杆延长线 +${(boreEndM * 100).toFixed(0)}cm`
              : '箭杆延长线（无重力）'}
          </text>

          {/* Optional trajectory when aiming arrow tip directly at bullseye (non Point-On modes) */}
          {!isPointOnMode && showBullseyeAimArc && (
            <path
              d={buildPointOnComparisonPath()}
              fill="none"
              stroke="#D97706"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              opacity={0.82}
              clipPath="url(#traj-plot-clip)"
            />
          )}

          {/* Primary Active Trajectory */}
          <path
            d={buildActivePath()}
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.4"
            clipPath="url(#traj-plot-clip)"
          />

          {/* Point-On Mode: Current Selected Target Distance Reference Line */}
          {currentDistOnPointOnPt && (
            <g>
              <line
                x1={toX(params.targetDistanceM)}
                y1={toSideY(currentDistOnPointOnPt.losHeight)}
                x2={toX(params.targetDistanceM)}
                y2={losY}
                stroke="#D97706"
                strokeWidth="1.4"
                strokeDasharray="3 2"
              />
              <circle
                cx={toX(params.targetDistanceM)}
                cy={toSideY(currentDistOnPointOnPt.losHeight)}
                r={3.5}
                fill="#D97706"
                stroke="#FFFFFF"
                strokeWidth="1.4"
              />
              <text
                x={toX(params.targetDistanceM) + 5}
                y={Math.min(
                  losY - 6,
                  Math.max(sideTop + 26, (toSideY(currentDistOnPointOnPt.losHeight) + losY) / 2 + 3)
                )}
                className="fill-amber-700 text-[9.5px] font-mono font-semibold"
              >
                当前 {params.targetDistanceM}m：直瞄高 +{(currentDistOnPointOnPt.losHeight * 100).toFixed(0)}cm
              </text>
            </g>
          )}

          {/* True-Scale & Point-On Mode: Miniature Archer/Arrow Origin Marker */}
          {!isSchematic && (
            <g>
              <line
                x1={linearToX(0)}
                y1={toSideY(-eyeToNockM)}
                x2={trueArrowTipX}
                y2={trueArrowTipY}
                stroke="#0F172A"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle
                cx={linearToX(0)}
                cy={losY}
                r={2.5}
                fill="#0F172A"
              />
            </g>
          )}

          {/* Magnified Archer Sight-Geometry Assembly (Schematic Mode Only) */}
          {isSchematic && (
            <g>
              <g clipPath="url(#traj-plot-clip)">
                <path
                  d={`M ${bowHandX - 10} ${bowHandY - 50} Q ${bowHandX + 10} ${bowHandY - 25}, ${bowHandX + 2} ${bowHandY} Q ${bowHandX + 10} ${bowHandY + 25}, ${bowHandX - 10} ${bowHandY + 50}`}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  opacity={0.75}
                />
                <polyline
                  points={`${bowHandX - 10},${bowHandY - 50} ${eyeX},${nockY} ${bowHandX - 10},${bowHandY + 50}`}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth="1.2"
                />
              </g>

              {/* Eye-to-Nock vertical dimension bracket (h) */}
              <line
                x1={eyeX - 11}
                y1={losY}
                x2={eyeX - 11}
                y2={nockY}
                stroke="#475569"
                strokeWidth="1.2"
              />
              <line x1={eyeX - 15} y1={losY} x2={eyeX - 7} y2={losY} stroke="#475569" strokeWidth="1.2" />
              <line x1={eyeX - 15} y1={nockY} x2={eyeX - 7} y2={nockY} stroke="#475569" strokeWidth="1.2" />
              <text
                x={eyeX - 16}
                y={(losY + nockY) / 2 + 3}
                textAnchor="end"
                className="fill-slate-800 text-[9.5px] font-mono font-semibold"
              >
                h={params.eyeToNockCm.toFixed(1)}cm
              </text>

              {/* Sight Angle Arc at Eye (between Horizontal LOS and Eye -> Aim Point ray) */}
              {showSightArc && (
                <g>
                  <path
                    d={`M ${eyeX + arcRadius} ${losY} A ${arcRadius} ${arcRadius} 0 0 ${
                      sightRayAngleRad > 0 ? 1 : 0
                    } ${arcEndX.toFixed(1)} ${arcEndY.toFixed(1)}`}
                    fill="none"
                    stroke="#047857"
                    strokeWidth="1.2"
                  />
                  <text
                    x={eyeX + arcRadius + 5}
                    y={losY + (sightRayAngleRad > 0 ? 12 : -5)}
                    className="fill-emerald-800 text-[9px] font-mono font-medium"
                  >
                    {aimYM < 0 ? '俯角' : '仰角'} {trueSightDepressionDeg.toFixed(1)}°
                  </text>
                </g>
              )}

              {/* Drawn Arrow Assembly (Nock -> Fletching -> Shaft -> Weighted Arrowhead) */}
              <g transform={`translate(${eyeX}, ${nockY}) rotate(${shaftAngleDeg})`}>
                <polygon points="8,-1 28,-6 32,-1" fill="#94A3B8" opacity={0.75} />
                <polygon points="8,1 28,6 32,1" fill="#94A3B8" opacity={0.75} />
                <line
                  x1={0}
                  y1={0}
                  x2={Math.hypot(shaftDx, shaftDy) - 8 * headScale}
                  y2={0}
                  stroke="#0F172A"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx={0} cy={0} r={3} fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.6" />
                <polygon
                  points={`${Math.hypot(shaftDx, shaftDy) - 10 * headScale},${-3.4 * headScale} ${Math.hypot(
                    shaftDx,
                    shaftDy
                  ) + 1},0 ${Math.hypot(shaftDx, shaftDy) - 10 * headScale},${3.4 * headScale}`}
                  fill="#1D4ED8"
                />
              </g>

              {/* Eye Icon */}
              <g transform={`translate(${eyeX}, ${losY})`}>
                <path
                  d="M -9 0 Q 0 -6.5 9 0 Q 0 6.5 -9 0 Z"
                  fill="#FFFFFF"
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
                <circle cx={1.5} cy={0} r={2.6} fill="#0F172A" />
              </g>
              <text
                x={eyeX - 14}
                y={losY - 8}
                textAnchor="end"
                className="fill-slate-800 text-[10px] font-semibold"
              >
                人眼
              </text>
              <text
                x={eyeX - 14}
                y={nockY + 11}
                textAnchor="end"
                className="fill-slate-500 text-[9px]"
              >
                箭尾靠位
              </text>
              <text
                x={tipX - 4}
                y={Math.min(sideTop + sideHeight - 6, Math.max(sideTop + 14, tipY + (tipY > losY ? 18 : -10)))}
                textAnchor="end"
                className="fill-blue-800 text-[10px] font-semibold"
              >
                箭头 ({params.pointWeightGrains}gr)
              </text>
            </g>
          )}

          {/* Target Face Vertical Marker & Right-Side Annotations */}
          <g>
            {isSchematic && (
              <rect
                x={targetX + 2}
                y={Math.max(sideTop + 4, toSideY(params.targetFaceCm / 200) - 8)}
                width={9}
                height={Math.max(
                  20,
                  Math.min(sideTop + sideHeight - 4, toSideY(-params.targetFaceCm / 200) + 8) -
                    Math.max(sideTop + 4, toSideY(params.targetFaceCm / 200) - 8)
                )}
                fill="#E2E8F0"
                stroke="#94A3B8"
                strokeWidth="1"
                rx={1}
              />
            )}

            {/* WA Target Face Vertical Edge */}
            <line
              x1={targetX}
              y1={Math.max(sideTop + 4, toSideY(params.targetFaceCm / 200))}
              x2={targetX}
              y2={Math.min(sideTop + sideHeight - 4, toSideY(-params.targetFaceCm / 200))}
              stroke="#CA8A04"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx={targetX} cy={losY} r={3.2} fill="#FACC15" stroke="#0F172A" strokeWidth="1.2" />

            {/* Gap Aim Point Dot */}
            <circle
              cx={targetX}
              cy={aimTargetY}
              r={4.2}
              fill="#047857"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />

            {isPointOnMode ? (
              <g>
                <text
                  x={targetX + 10}
                  y={losY - 2}
                  className="fill-emerald-800 text-[10px] font-mono font-semibold"
                >
                  {fullPointOn.isExactPointOn ? '实瞄归零' : '100m'}
                </text>
                <text
                  x={targetX + 10}
                  y={losY + 11}
                  className="fill-slate-600 text-[10px] font-mono"
                >
                  {fullPointOn.endDistanceM.toFixed(1)}m
                </text>
              </g>
            ) : isSchematic ? (
              <g>
                <text
                  x={targetX + 16}
                  y={losY + 3}
                  className="fill-slate-800 text-[10px] font-mono font-semibold"
                >
                  靶心 0.0m
                </text>
                {Math.abs(aimTargetY - losY) > 10 ? (
                  <>
                    <line
                      x1={targetX + 18}
                      y1={losY + (aimTargetY > losY ? 8 : -8)}
                      x2={targetX + 18}
                      y2={aimTargetY}
                      stroke="#047857"
                      strokeWidth="1.5"
                    />
                    <line
                      x1={targetX + 14}
                      y1={aimTargetY}
                      x2={targetX + 22}
                      y2={aimTargetY}
                      stroke="#047857"
                      strokeWidth="1.5"
                    />
                    <text
                      x={targetX + 24}
                      y={(losY + aimTargetY) / 2 + 4}
                      className="fill-emerald-800 text-[10px] font-mono font-semibold"
                    >
                      差距 {aimYM < 0 ? '下' : '上'}
                    </text>
                    <text
                      x={targetX + 24}
                      y={(losY + aimTargetY) / 2 + 16}
                      className="fill-emerald-700 text-[10px] font-mono font-semibold"
                    >
                      {Math.abs(aimYM).toFixed(2)}m
                    </text>
                  </>
                ) : (
                  <text
                    x={targetX + 16}
                    y={losY + 16}
                    className="fill-emerald-700 text-[10px] font-mono font-semibold"
                  >
                    接近实瞄归零
                  </text>
                )}
              </g>
            ) : (
              <g>
                <text
                  x={targetX + 8}
                  y={losY + 3}
                  className="fill-slate-700 text-[9.5px] font-mono font-semibold"
                >
                  靶心
                </text>
                <text
                  x={targetX + 8}
                  y={
                    Math.abs(aimTargetY - losY) < 12
                      ? losY + 15
                      : Math.min(sideTop + sideHeight - 6, Math.max(sideTop + 12, aimTargetY + 3))
                  }
                  className="fill-emerald-800 text-[9.5px] font-mono font-medium"
                >
                  {aimYM >= 0 ? `+${aimYM.toFixed(2)}m` : `${aimYM.toFixed(2)}m`}
                </text>
              </g>
            )}
          </g>

          {/* Apex callout */}
          {apexPt && apexPt.losHeight > 0.06 && (!isSchematic || apexY < losY - 4) && (
            <g>
              <line
                x1={apexX}
                y1={apexY}
                x2={apexX}
                y2={losY}
                stroke="#CBD5E1"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={apexX}
                cy={apexY}
                r={3.5}
                fill="#FFFFFF"
                stroke="#1D4ED8"
                strokeWidth="1.75"
              />
              <text
                x={apexX}
                y={Math.max(sideTop + 14, apexY - 8)}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-mono"
              >
                顶点 +{(apexPt.losHeight * 100).toFixed(0)}cm @ {apexPt.losDist.toFixed(0)}m
              </text>
            </g>
          )}

          {/* Animated arrow flight marker */}
          <circle
            cx={animX}
            cy={animY}
            r={4.5}
            fill="#1D4ED8"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />

          {/* Hover probe */}
          {probePt && (
            <g className="pointer-events-none">
              <line
                x1={probeX}
                y1={sideTop}
                x2={probeX}
                y2={sideTop + sideHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              <circle
                cx={probeX}
                cy={probeY}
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
