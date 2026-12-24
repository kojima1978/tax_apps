'use client';

import { hasReserve } from '@/src/lib/heirs';
import { RESERVE_NOTE, reserveTable } from '@/src/lib/print-content';
import { useCase } from './case-context';

/** 人ごとの合計・法定相続分・遺留分・不足額。process を付けると計算の途中も出す */
export function ReserveTable({ process = false }: { process?: boolean }) {
  const { body, heirs, reserve } = useCase();
  const { columns, rows } = reserveTable(body, reserve, process);
  const noReserve = !heirs.heirs.some(hasReserve);
  return (
    <>
      {reserve.blockers.length > 0 && <div className="notice mb-3">次の理由で、遺留分の不足額はまだ計算できません。<ul className="ml-4 list-disc">{reserve.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}
      <div className="overflow-x-auto">
        <table className="grid-table w-full">
          <thead><tr><th>受け取る人</th>{columns.map((label) => <th key={label} className="!text-right">{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>{row.name}<span className="hint ml-2">{row.note}</span></td>
                {row.cells.map((cell, index) => <td key={index} className={`num ${row.short && index === row.cells.length - 1 ? 'font-bold text-red-700' : ''}`}>{cell}</td>)}
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={columns.length + 1} className="text-slate-500">相続人も受け取る人も、まだいません</td></tr>}
          </tbody>
        </table>
      </div>
      {noReserve && rows.length > 0 && heirs.status === 'ok' && <p className="hint mt-2">この家族では、遺留分のある相続人はいません。</p>}
      <p className="hint mt-2">{RESERVE_NOTE}</p>
    </>
  );
}
