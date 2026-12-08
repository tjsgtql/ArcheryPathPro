import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  GapBallisticParams,
  GapBallisticSolution,
  GapRangeCardRow,
} from '../lib/ballistics';

interface SightTapeTableProps {
  params: GapBallisticParams;
  solution: GapBallisticSolution;
  rows: GapRangeCardRow[];
  onSelectDistance: (distanceM: number) => void;
}

export const SightTapeTable: React.FC<SightTapeTableProps> = ({
  params,
  solution,
  rows,
  onSelectDistance,
}) => {
  const [copied, setCopied] = useState(false);

  const formatAimText = (aimYCm: number) => {
    if (Math.abs(aimYCm) < 1) return '0.00 m（实瞄黄心）';
    return `${aimYCm < 0 ? '靶心下 ' : '靶心上 '}${(Math.abs(aimYCm) / 100).toFixed(2)} m`;
  };

  const buildCsvContent = () => {
    const header = [
      '靶距(m)',
      '飞行时间(s)',
      '终端箭速(m/s)',
      '存速比(%)',
      '建议箭头瞄点相对靶心(cm)',
      '瞄点距地面高度(cm)',
      '若直瞄靶心落点高低(cm)',
      '区间说明',
    ];
    const lines = rows.map((r) => [
      r.distanceM,
      r.flightTimeS.toFixed(2),
      r.terminalSpeedMs.toFixed(1),
      r.speedRetentionPct.toFixed(1),
      r.aimYCm.toFixed(1),
      r.aimHeightAboveGroundCm.toFixed(1),
      r.bullseyeAimImpactYCm.toFixed(1),
      r.note,
    ]);
    return '\uFEFF' + [header, ...lines].map((line) => line.join(',')).join('\n');
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvContent();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ArrowTrajectory_Gap_${params.pointWeightGrains}gr_${Math.round(
      solution.effectiveSpeedFps
    )}fps.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = async () => {
    const poStr =
      solution.pointOnDistanceM !== null
        ? `${solution.pointOnDistanceM.toFixed(1)}m`
        : '>120m';
    const text = rows
      .map(
        (r) =>
          `${r.distanceM}m | ${formatAimText(r.aimYCm)} (${r.aimYCm >= 0 ? '+' : ''}${r.aimYCm.toFixed(
            0
          )}cm) | 离地 ${r.aimHeightAboveGroundCm.toFixed(0)}cm | 飞行 ${r.flightTimeS.toFixed(2)}s`
      )
      .join('\n');

    try {
      await navigator.clipboard.writeText(
        `箭道差距瞄速查卡 (${params.pointWeightGrains}gr箭头 / 总重${solution.foc.totalMassGrains}gr / ${Math.round(
          solution.effectiveSpeedFps
        )}fps / 眼尾距${params.eyeToNockCm}cm / 箭长${params.arrowLengthCm.toFixed(
          1
        )}cm / 归零距${poStr})\n` + text
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored safely
    }
  };

  return (
    <section
      id="sight-tape"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">全距离差距瞄点速查表</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            当前配重 {params.pointWeightGrains} gr · 初速 {Math.round(solution.effectiveSpeedFps)} fps ·
            估算归零距离（Point-On）{' '}
            <span className="font-mono font-semibold text-slate-800">
              {solution.pointOnDistanceM !== null
                ? `${solution.pointOnDistanceM.toFixed(1)} m`
                : '> 120 m'}
            </span>{' '}
            · 点击任意行切换目标靶距
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? '已复制速查卡' : '复制速查卡'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            导出 CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500 font-medium">
              <th className="py-2.5 px-4 whitespace-nowrap">靶距</th>
              <th className="py-2.5 px-4 whitespace-nowrap">建议箭头瞄点（相对靶心）</th>
              <th className="py-2.5 px-4 whitespace-nowrap">瞄点距地面高度</th>
              <th className="py-2.5 px-4 whitespace-nowrap">若直瞄靶心箭落点</th>
              <th className="py-2.5 px-4 whitespace-nowrap">飞行时间</th>
              <th className="py-2.5 px-4 whitespace-nowrap">末端箭速 / 存速</th>
              <th className="py-2.5 px-4 whitespace-nowrap">区间特征</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((row) => {
              const isCurrent = row.distanceM === params.targetDistanceM;
              const isNearPointOn = Math.abs(row.aimYCm) <= 10;
              return (
                <tr
                  key={row.distanceM}
                  onClick={() => onSelectDistance(row.distanceM)}
                  className={`cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-blue-50/70 text-slate-900 font-medium'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={
                        isCurrent ? 'text-blue-700 font-semibold' : 'text-slate-900 font-medium'
                      }
                    >
                      {row.distanceM} m
                    </span>
                    {isCurrent && (
                      <span className="ml-2 text-[11px] font-sans text-blue-700">当前</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap font-medium text-slate-900">
                    {formatAimText(row.aimYCm)}
                    <span className="text-slate-400 font-normal ml-1.5">
                      ({row.aimYCm >= 0 ? '+' : ''}
                      {row.aimYCm.toFixed(0)} cm)
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {row.aimHeightAboveGroundCm >= 0 ? (
                      <span>{row.aimHeightAboveGroundCm.toFixed(0)} cm</span>
                    ) : (
                      <span className="text-amber-700">
                        低于地面 {Math.abs(row.aimHeightAboveGroundCm).toFixed(0)} cm
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {Math.abs(row.bullseyeAimImpactYCm) < 1
                      ? '0 cm (正中)'
                      : `${row.bullseyeAimImpactYCm > 0 ? '偏高 +' : '偏低 '}${row.bullseyeAimImpactYCm.toFixed(
                          0
                        )} cm`}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {row.flightTimeS.toFixed(2)} s
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {row.terminalSpeedMs.toFixed(1)} m/s
                    <span className="text-slate-400 ml-1.5">
                      ({row.speedRetentionPct.toFixed(0)}%)
                    </span>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span
                      className={
                        isNearPointOn
                          ? 'text-emerald-700 font-medium'
                          : row.note.includes('峰顶')
                          ? 'text-blue-700 font-medium'
                          : 'text-slate-500'
                      }
                    >
                      {row.note}
                    </span>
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
