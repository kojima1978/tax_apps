'use client';

import { fractionYen } from '@/src/lib/format';
import { compare, formatFraction, ZERO } from '@/src/lib/fraction';
import { hasReserve } from '@/src/lib/heirs';
import { useCase } from './case-context';

/** 人ごとの合計・法定相続分・遺留分・不足額。process を付けると計算の途中も出す */
export function ReserveTable({ process = false }: { process?: boolean }) {
  const { body, heirs, reserve } = useCase();
  const ready = reserve.blockers.length === 0;
  const noReserve = !heirs.heirs.some(hasReserve);
  return (
    <>
      {!ready && <div className="notice mb-3">次を入れると、遺留分の不足額を計算します。<ul className="ml-4 list-disc">{reserve.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}
      <div className="overflow-x-auto">
        <table className="grid-table w-full">
          <thead><tr>{['受け取る人', '受け取る額', ...(process ? ['受けた贈与', '未定分の相続分', '承継する債務'] : []), '法定相続分', '遺留分', '遺留分の額', '不足額'].map((label, index) => <th key={label} className={index > 0 ? '!text-right' : ''}>{label}</th>)}</tr></thead>
          <tbody>
            {reserve.rows.map((row) => {
              const person = body.persons.find((entry) => entry.id === row.personId);
              const short = ready && compare(row.shortage, ZERO) > 0;
              const protectedHeir = row.isHeir && compare(row.reserve, ZERO) > 0;
              return (
                <tr key={row.personId}>
                  <td>{person?.name || '氏名未入力'}<span className="hint ml-2">{person?.relationLabel}{!row.isHeir && '（相続人でない）'}</span></td>
                  <td className="num">{fractionYen(row.received)}</td>
                  {process && <><td className="num">{fractionYen(row.gifts)}</td><td className="num">{fractionYen(row.undecided)}</td><td className="num">{fractionYen(row.debts)}</td></>}
                  <td className="num">{row.isHeir ? formatFraction(row.share) : '－'}</td>
                  <td className="num">{protectedHeir ? formatFraction(row.reserve) : 'なし'}</td>
                  <td className="num">{!protectedHeir ? '－' : ready ? fractionYen(row.reserveAmount) : '計算できません'}</td>
                  <td className={`num ${short ? 'font-bold text-red-700' : ''}`}>{!protectedHeir ? '－' : ready ? (short ? fractionYen(row.shortage) : 'なし') : '計算できません'}</td>
                </tr>
              );
            })}
            {reserve.rows.length === 0 && <tr><td colSpan={9} className="text-slate-500">相続人も受け取る人も、まだいません</td></tr>}
          </tbody>
        </table>
      </div>
      {noReserve && reserve.rows.length > 0 && heirs.status === 'ok' && <p className="hint mt-2">この家族では、遺留分のある相続人はいません。</p>}
      <p className="hint mt-2">評価額をもとにした目安です。相続のときの価額で変わります。</p>
    </>
  );
}
