import React from 'react';
import { formatCurrency } from '../utils';
import { TH, TD } from './tableStyles';

interface HeirNetComparisonTableProps {
  heirCount: number;
  getLabel: (index: number) => string;
  getCurrentNet: (index: number) => number;
  getProposedNet: (index: number) => number;
  totalCurrentNet: number;
  totalProposedNet: number;
  totalDiff: number;
  title?: string;
  description?: string;
}

function formatTriangleDelta(diff: number): string {
  if (diff > 0) return `+${formatCurrency(diff)}`;
  if (diff < 0) return `△${formatCurrency(Math.abs(diff))}`;
  return '±0';
}

export const HeirNetComparisonTable: React.FC<HeirNetComparisonTableProps> = ({
  heirCount,
  getLabel,
  getCurrentNet,
  getProposedNet,
  totalCurrentNet,
  totalProposedNet,
  totalDiff,
  title = '相続人別 引き継げる財産の比較',
  description,
}) => {
  return (
    <div>
      <h4 className="text-base font-bold text-gray-700 mb-2">{title}</h4>
      {description && (
        <p className="text-xs text-gray-500 mb-3">{description}</p>
      )}
      <div className="overflow-x-auto table-scroll-hint">
        <table className="insurance-net-comparison-table w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-1/4" />
            <col className="w-1/4" />
            <col className="w-1/4" />
            <col className="w-1/4" />
          </colgroup>
          <thead>
            <tr className="bg-green-600 text-white">
              <th className={TH}>相続人</th>
              <th className={`${TH} insurance-current-net-target`}>現在のまま 引き継げる財産</th>
              <th className={`${TH} insurance-proposed-net-target`}>保険に加入した場合 引き継げる財産</th>
              <th className={TH}>差額</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: heirCount }, (_, i) => {
              const label = getLabel(i);
              const currentNet = getCurrentNet(i);
              const proposedNet = getProposedNet(i);
              const diff = proposedNet - currentNet;
              return (
                <tr key={label} className="hover:bg-green-50">
                  <td className={`${TD} text-left font-medium`}>{label}</td>
                  <td className={TD}>{formatCurrency(currentNet)}</td>
                  <td className={TD}>{formatCurrency(proposedNet)}</td>
                  <td className={`${TD} font-medium ${diff > 0 ? 'text-green-700' : diff < 0 ? 'text-red-600' : 'text-gray-400'}`}>
                    {diff !== 0 ? formatTriangleDelta(diff) : '—'}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-green-50 font-semibold">
              <td className={`${TD} text-left`}>合計</td>
              <td className={TD}>{formatCurrency(totalCurrentNet)}</td>
              <td className={TD}>{formatCurrency(totalProposedNet)}</td>
              <td className={`${TD} font-bold ${totalDiff > 0 ? 'text-green-700' : totalDiff < 0 ? 'text-red-600' : 'text-gray-400'}`}>
                {totalDiff !== 0 ? formatTriangleDelta(totalDiff) : '—'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
