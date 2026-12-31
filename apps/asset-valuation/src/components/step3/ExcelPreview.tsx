import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import type { Asset } from '@/domain/types';
import { CATEGORY_CONFIG, groupByLabel } from '@/domain/types';
import { categorySectionId } from '@/components/CategoryNav';
import { formatYen, formatDate, formatDateWithEra, formatDepreciation, calcGroupTotals } from '@/utils/formatters';
import { toWareki } from '@/domain/date';
import { calcWithin3YearsDate } from '@/utils/calculation';

interface Props {
  caseName: string;
  taxDate: string;
  assets: Asset[];
  /** Step3で入れ替えたカテゴリの表示順 */
  labelOrder: string[];
}

export function ExcelPreview({ caseName, taxDate, assets, labelOrder }: Props) {
  const threeYearsAgo = calcWithin3YearsDate(taxDate);
  const groups = useMemo(
    () => groupByLabel(assets, labelOrder),
    [assets, labelOrder]
  );
  // 折りたたみ中のカテゴリ（既定は全展開）
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const allCollapsed = collapsed.size >= groups.length && groups.length > 0;

  const toggleGroup = (label: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(label)) next.add(label);
      return next;
    });
  };

  const toggleAll = () =>
    setCollapsed(allCollapsed ? new Set() : new Set(groups.map(([l]) => l)));

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 font-mono text-xs sm:p-6 print:border-0 print:p-0">
      <div className="flex items-start justify-between gap-3">
        <div className="font-bold text-sm mb-1">{caseName}</div>
        {groups.length > 1 && (
          <button
            type="button"
            onClick={toggleAll}
            className="print:hidden shrink-0 flex items-center gap-1 px-2 py-1 text-xs font-sans rounded border border-gray-300 text-gray-600 hover:border-green-400 hover:text-green-700 cursor-pointer transition-colors"
          >
            {allCollapsed ? <ChevronsUpDown size={12} /> : <ChevronsDownUp size={12} />}
            {allCollapsed ? 'すべて展開' : 'すべて折りたたむ'}
          </button>
        )}
      </div>
      <div className="text-gray-600 mb-0.5">
        課税時期: {formatDate(taxDate)}（{toWareki(taxDate)}）
      </div>
      <div className="text-gray-600 mb-4">
        3年以内: {formatDateWithEra(threeYearsAgo)} より後の取得
      </div>

      {groups.map(([label, catAssets]) => {
        const category = catAssets[0]!.category;
        const config = CATEGORY_CONFIG[category];

        const { totalAcquisition: totalAcq, totalEvaluation: totalEval, totalBookValue: totalBook } = calcGroupTotals(catAssets);
        const isCollapsed = collapsed.has(label);

        return (
          <div
            key={label}
            id={categorySectionId(label)}
            className="mb-4 scroll-mt-48 sm:scroll-mt-36"
          >
            {/* 見出しクリックで折りたたみ。閉じているときは件数と評価額合計だけ見せる */}
            <button
              onClick={() => toggleGroup(label)}
              className="w-full flex items-center gap-1 font-bold mb-1 print:break-after-avoid text-left cursor-pointer hover:text-green-700 transition-colors"
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight size={14} className="print:hidden" /> : <ChevronDown size={14} className="print:hidden" />}
              【　{label}　】
              {isCollapsed && (
                <span className="font-normal text-gray-500 print:hidden">
                  {catAssets.length}件 / 評価額 {formatYen(totalEval)}
                </span>
              )}
            </button>
            <div className={`space-y-2 sm:hidden print:hidden! ${isCollapsed ? 'hidden' : ''}`}>
              {catAssets.map((asset) => (
                <div key={asset.id} className="rounded-md border border-slate-200 bg-slate-50 p-3 font-sans">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-500">NO {asset.no}</p>
                      <p className="break-words text-sm font-semibold text-slate-900">{asset.name}</p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-emerald-800">
                      {asset.evaluationAmount === null ? '―' : `${formatYen(asset.evaluationAmount)}円`}
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                    <div><dt>取得年月</dt><dd className="mt-0.5 text-slate-900">{formatDateWithEra(asset.acquisitionDate)}</dd></div>
                    <div><dt>取得価額</dt><dd className="mt-0.5 font-mono text-slate-900">{formatYen(asset.acquisitionCost)}円</dd></div>
                  </dl>
                </div>
              ))}
              <div className="flex justify-between rounded-md bg-slate-100 px-3 py-2 text-sm font-bold">
                <span>合計</span><span>{formatYen(totalEval)}円</span>
              </div>
            </div>
            {/* 印刷では折りたたみに関係なく全部の行を出し、紙の幅に収める */}
            <div className={`hidden overflow-x-auto sm:block print:block! print:overflow-visible! ${isCollapsed ? 'sm:hidden' : ''}`}>
            <table className="w-full min-w-[960px] print:min-w-0 print:text-[10px] border-collapse [&_td]:border-gray-400 [&_th]:border-gray-400">
              <thead>
                <tr className="bg-[#D9E1F2]">
                  <th className="border px-1 py-0.5 text-left w-14">NO</th>
                  <th className="border px-1 py-0.5 text-left">名称等</th>
                  <th className="border px-1 py-0.5 text-right w-20">取得年月</th>
                  <th className="border px-1 py-0.5 text-right w-20">課税時期</th>
                  <th className="border px-1 py-0.5 text-right w-12">経過</th>
                  <th className="border px-1 py-0.5 text-right w-12">耐用</th>
                  <th className="border px-1 py-0.5 text-right w-20">取得価額</th>
                  <th className="border px-1 py-0.5 text-right w-20">
                    {config.headerLabel}
                  </th>
                  <th className="border px-1 py-0.5 text-right w-20">評価額</th>
                  <th className="border px-1 py-0.5 text-right w-20">期末簿価</th>
                  <th className="border px-1 py-0.5 text-left w-24">その他</th>
                </tr>
              </thead>
              <tbody>
                {catAssets.map((a) => (
                  <tr key={a.id} className="break-inside-avoid">
                    <td className="border px-1 py-0.5 tabular-nums">{a.no}</td>
                    <td className="border px-1 py-0.5 min-w-[9rem] break-words">
                      {a.name}
                    </td>
                    <td className="border px-1 py-0.5 text-right whitespace-nowrap">
                      {formatDateWithEra(a.acquisitionDate)}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {formatDate(taxDate)}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {a.elapsedYears}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {a.usefulLife}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {formatYen(a.acquisitionCost)}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {formatDepreciation(category, a.depreciationAmountOrRate)}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {a.evaluationAmount === null
                        ? '−'
                        : formatYen(a.evaluationAmount)}
                    </td>
                    <td className="border px-1 py-0.5 text-right">
                      {formatYen(a.bookValue)}
                    </td>
                    <td className="border px-1 py-0.5 text-left text-[9px]">
                      {a.evaluationBasis}
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* 既定の表示だと印刷で各ページの末尾に合計が繰り返されるので、最後の1回だけにする */}
              <tfoot className="print:table-row-group">
                <tr className="font-bold border-t-2 border-gray-700">
                  <td colSpan={6} className="border px-1 py-0.5 text-right">
                    合　計
                  </td>
                  <td className="border px-1 py-0.5 text-right">
                    {formatYen(totalAcq)}
                  </td>
                  <td className="border px-1 py-0.5" />
                  <td className="border px-1 py-0.5 text-right">
                    {formatYen(totalEval)}
                  </td>
                  <td className="border px-1 py-0.5 text-right">
                    {formatYen(totalBook)}
                  </td>
                  <td className="border px-1 py-0.5" />
                </tr>
              </tfoot>
            </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
