import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { BallisticParams, getWindDirectionLabel, SightTapeRow } from '../lib/ballistics';

interface SightTapeTableProps {
  params: BallisticParams;
  rows: SightTapeRow[];
  onSelectDistance: (distanceM: number) => void;
}

export const SightTapeTable: React.FC<SightTapeTableProps> = ({
  params,
  rows,
  onSelectDistance,
}) => {
  const [copied, setCopied] = useState(false);
  const { clockText, typeText } = getWindDirectionLabel(params.windAngleDeg);

  const buildCsvContent = () => {
    const header = [
      '距离(m)',
      '飞行时间(s)',
      '存速(m/s)',
      '存速比(%)',
      `相对${params.zeroDistanceM}m归零落差(cm)`,
      '相对18m瞄尺下移(mm)',
      '风偏偏移(cm)',
      `风偏环数(${params.targetFaceCm}cm靶)`,
      '直瞄黄心落点',
    ];
    const lines = rows.map((r) => [
      r.distanceM,
      r.flightTimeS.toFixed(2),
      r.terminalSpeedMs.toFixed(1),
      r.speedRetentionPct.toFixed(1),
      r.dropBelowZeroLineCm.toFixed(1),
      r.sightScaleMm.toFixed(2),
      r.windDriftCm.toFixed(1),
      r.windDriftRings.toFixed(1),
      r.uncompensatedScore,
    ]);
    return '\uFEFF' + [header, ...lines].map((line) => line.join(',')).join('\n');
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvContent();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ArrowTrajectory_${Math.round(params.initialSpeedMs)}ms_${params.windSpeedMs.toFixed(1)}ms.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopySummary = async () => {
    const text = rows
      .map(
        (r) =>
          `${r.distanceM}m | 飞行 ${r.flightTimeS.toFixed(2)}s | 瞄尺 ${
            r.sightScaleMm >= 0 ? '+' : ''
          }${r.sightScaleMm.toFixed(1)}mm | 风偏 ${r.windDriftCm >= 0 ? '右' : '左'}${Math.abs(
            r.windDriftCm
          ).toFixed(1)}cm (${r.windDriftRings.toFixed(1)}环)`
      )
      .join('\n');

    try {
      await navigator.clipboard.writeText(
        `ArrowTrajectory 全距刻度速查 (${params.initialSpeedMs.toFixed(1)} m/s, 风速 ${params.windSpeedMs.toFixed(
          1
        )} m/s ${clockText}${typeText})\n` + text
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
          <h2 className="text-sm font-semibold text-slate-900">全距离瞄尺刻度与风偏速查表</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            当前风场 {params.windSpeedMs.toFixed(1)} m/s · {clockText} {typeText} · 眼瞄距{' '}
            {params.eyeToSightCm} cm · 点击任意距离行可快速切换模拟靶距
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-400 rounded transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? '已复制速查卡' : '复制速查文本'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            导出 CSV 刻度表
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs text-slate-500 font-medium">
              <th className="py-2.5 px-4 whitespace-nowrap">靶距</th>
              <th className="py-2.5 px-4 whitespace-nowrap">飞行时间</th>
              <th className="py-2.5 px-4 whitespace-nowrap">终端箭速 / 存速</th>
              <th className="py-2.5 px-4 whitespace-nowrap">相对 {params.zeroDistanceM}m 归零落差</th>
              <th className="py-2.5 px-4 whitespace-nowrap">瞄尺刻度 (基准 18m)</th>
              <th className="py-2.5 px-4 whitespace-nowrap">横向风偏</th>
              <th className="py-2.5 px-4 whitespace-nowrap">直瞄靶心预估环数</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {rows.map((row) => {
              const isCurrent = row.distanceM === params.targetDistanceM;
              const driftDir =
                Math.abs(row.windDriftCm) < 0.2
                  ? '无偏'
                  : `${row.windDriftCm > 0 ? '右偏' : '左偏'} ${Math.abs(row.windDriftCm).toFixed(1)} cm`;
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
                    <span className={isCurrent ? 'text-blue-700 font-semibold' : 'text-slate-900 font-medium'}>
                      {row.distanceM} m
                    </span>
                    {isCurrent && (
                      <span className="ml-2 text-[11px] font-sans text-blue-700">当前</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {row.flightTimeS.toFixed(2)} s
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {row.terminalSpeedMs.toFixed(1)} m/s
                    <span className="text-slate-400 ml-1.5">({row.speedRetentionPct.toFixed(0)}%)</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {Math.abs(row.dropBelowZeroLineCm) < 0.2
                      ? '0.0 cm (归零)'
                      : `${row.dropBelowZeroLineCm > 0 ? '+' : ''}${row.dropBelowZeroLineCm.toFixed(1)} cm`}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {Math.abs(row.sightScaleMm) < 0.05
                      ? '0.0 mm'
                      : `${row.sightScaleMm > 0 ? '下移 ' : '上移 '}${Math.abs(row.sightScaleMm).toFixed(1)} mm`}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    <span>{driftDir}</span>
                    {Math.abs(row.windDriftCm) >= 0.2 && (
                      <span className="text-slate-400 ml-1.5">
                        ({row.windDriftRings.toFixed(1)} 环)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    <span
                      className={
                        row.uncompensatedScore.includes('脱靶')
                          ? 'text-red-600 font-medium'
                          : row.uncompensatedScore.includes('10') || row.uncompensatedScore.includes('9')
                          ? 'text-emerald-700 font-medium'
                          : 'text-slate-800'
                      }
                    >
                      {row.uncompensatedScore}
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
