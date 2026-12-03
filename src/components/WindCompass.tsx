import React, { useRef, useState } from 'react';
import { getWindDirectionLabel } from '../lib/ballistics';

interface WindCompassProps {
  windSpeedMs: number;
  windAngleDeg: number;
  crosswindMs: number;
  headTailwindMs: number;
  onAngleChange: (angleDeg: number) => void;
}

export const WindCompass: React.FC<WindCompassProps> = ({
  windSpeedMs,
  windAngleDeg,
  crosswindMs,
  headTailwindMs,
  onAngleChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const updateAngleFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    // 0 deg at 12 o'clock (top), clockwise positive
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    // Snap to 5-degree increments for clean range operation
    const snapped = Math.round(deg / 5) * 5;
    onAngleChange(snapped % 360);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const { clockText, typeText } = getWindDirectionLabel(windAngleDeg);
  const rad = (windAngleDeg * Math.PI) / 180;
  const cx = 100;
  const cy = 100;
  const rOuter = 74;
  // Wind source point on compass ring
  const srcX = cx + rOuter * Math.sin(rad);
  const srcY = cy - rOuter * Math.cos(rad);
  // Wind blowing toward opposite side through center
  const dstX = cx - 34 * Math.sin(rad);
  const dstY = cy + 34 * Math.cos(rad);

  const hasWind = windSpeedMs > 0.05;
  const crossAbs = Math.abs(crosswindMs);
  const headAbs = Math.abs(headTailwindMs);

  const quickDirections = [
    { label: '正逆风', angle: 0 },
    { label: '右横风', angle: 90 },
    { label: '正顺风', angle: 180 },
    { label: '左横风', angle: 270 },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">风向罗盘（拖拽设定来风方向）</span>
        <span className="font-mono tabular-nums text-slate-600">
          {clockText} · {typeText} ({Math.round(windAngleDeg)}°)
        </span>
      </div>

      <div className="flex items-center gap-4">
        <svg
          ref={svgRef}
          viewBox="0 0 200 200"
          className="w-36 h-36 shrink-0 select-none touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="slider"
          aria-label="来风方向角度"
          aria-valuemin={0}
          aria-valuemax={355}
          aria-valuenow={Math.round(windAngleDeg)}
        >
          <defs>
            <marker
              id="wind-arrowhead"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill={hasWind ? '#1D4ED8' : '#94A3B8'} />
            </marker>
          </defs>

          {/* Outer calibrated dial */}
          <circle
            cx={cx}
            cy={cy}
            r={rOuter}
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="1.25"
          />
          <circle
            cx={cx}
            cy={cy}
            r={44}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* 12 clock ticks */}
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i * 30 * Math.PI) / 180;
            const isMajor = i % 3 === 0;
            const r1 = rOuter - (isMajor ? 8 : 4);
            const r2 = rOuter;
            return (
              <line
                key={i}
                x1={cx + r1 * Math.sin(a)}
                y1={cy - r1 * Math.cos(a)}
                x2={cx + r2 * Math.sin(a)}
                y2={cy - r2 * Math.cos(a)}
                stroke={isMajor ? '#64748B' : '#CBD5E1'}
                strokeWidth={isMajor ? 1.5 : 1}
              />
            );
          })}

          {/* Range axis: Archer (bottom) -> Target (top) */}
          <line
            x1={cx}
            y1={cy + 58}
            x2={cx}
            y2={cy - 58}
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={cx}
            y={16}
            textAnchor="middle"
            className="fill-slate-600 text-[10px] font-medium"
          >
            靶位 12点
          </text>
          <text
            x={cx}
            y={192}
            textAnchor="middle"
            className="fill-slate-500 text-[10px]"
          >
            射手 6点
          </text>
          <text
            x={14}
            y={104}
            textAnchor="middle"
            className="fill-slate-400 text-[9px] font-mono"
          >
            9
          </text>
          <text
            x={186}
            y={104}
            textAnchor="middle"
            className="fill-slate-400 text-[9px] font-mono"
          >
            3
          </text>

          {/* Wind flow vector from source into range center */}
          <line
            x1={srcX}
            y1={srcY}
            x2={dstX}
            y2={dstY}
            stroke={hasWind ? '#1D4ED8' : '#94A3B8'}
            strokeWidth={hasWind ? 2.25 : 1.5}
            markerEnd="url(#wind-arrowhead)"
          />

          {/* Draggable wind origin handle */}
          <circle
            cx={srcX}
            cy={srcY}
            r={7}
            fill={hasWind ? '#1D4ED8' : '#64748B'}
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* Center shooter-target crossing marker */}
          <circle cx={cx} cy={cy} r={2.5} fill="#0F172A" />
        </svg>

        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">横风分量</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {crossAbs < 0.05
                  ? '0.0 m/s'
                  : `${crosswindMs < 0 ? '偏左' : '偏右'} ${crossAbs.toFixed(1)} m/s`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">顺逆风</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {headAbs < 0.05
                  ? '0.0 m/s'
                  : `${headTailwindMs < 0 ? '逆风' : '顺风'} ${headAbs.toFixed(1)} m/s`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {quickDirections.map((d) => {
              const active = Math.abs(((windAngleDeg - d.angle + 540) % 360) - 180) <= 5;
              return (
                <button
                  key={d.angle}
                  type="button"
                  onClick={() => onAngleChange(d.angle)}
                  className={`px-2 py-1.5 text-xs rounded border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
