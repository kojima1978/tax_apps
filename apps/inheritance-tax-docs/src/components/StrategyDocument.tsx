import { STRATEGY_HEADERS, type StrategyRow } from '@/constants/strategyTable';

/** 作成画面と、登録済みExcelから読み戻した資料で共通の印刷レイアウト。 */
export function StrategyDocument({ title, note, rows }: { title: string; note: string; rows: StrategyRow[] }) {
  return <section className="strategy-document rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
    <h2 className="mb-4 text-xl font-bold">{title}</h2>
    <div className="strategy-table-wrap overflow-x-auto"><table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
      <thead><tr>{STRATEGY_HEADERS.map((header, col) => <th key={header} className={`border border-slate-300 bg-emerald-50 p-3 text-left ${col === 0 ? 'w-[16%]' : col === 1 ? 'w-[22%]' : 'w-[31%]'}`}>{header}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, col) => <td key={col} className="whitespace-pre-wrap border border-slate-300 p-3 align-top">{cell}</td>)}</tr>)}</tbody>
    </table></div>
    {note && <p className="mt-4 whitespace-pre-wrap text-sm">{note}</p>}
  </section>;
}
