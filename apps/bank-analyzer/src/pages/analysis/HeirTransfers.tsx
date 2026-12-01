// 被相続人の口座 ⇔ 相続人の口座の資金移動を、相続人ごと×暦年で並べる表。
// 数字はサーバーの heirTransferSummary（server/lib/holder.ts）が作る。資金移動フロータブと
// 概要タブの「相続税の検討」の両方で同じ表を出す（Excel の「相続人の口座への移動」シートも同じ数字）。
//
// - 受取 … 被相続人の口座から相続人の口座へ。金額は被相続人側の出金額
// - 戻し … 相続人の口座から被相続人の口座へ。金額は被相続人側の入金額
// - 暦年は相続人側の日付で数える
// - 相続人どうしの移動は被相続人の財産の動きではないので、集計に入れず件数と合計だけ添える

import type { ReactNode } from 'react';
import { warekiFull } from '../../../server/lib/dates';
import type { HeirTotals, HeirTransferSummary } from '../../../server/lib/holder';
import { num, signedNum } from '../../lib/format';

const yearLabel = (year: number) => warekiFull(`${year}-01-01`).replace(/1月1日$/, '');

// 金額と件数を1つのセルに（件数は小さく添える）
function Amount({ value, count }: { value: number; count?: number }) {
  return (
    <td className="text-right whitespace-nowrap tabular-nums">
      {signedNum(value)}
      {count !== undefined && <span className="ml-1 text-xs text-slate-500">({num(count)}件)</span>}
    </td>
  );
}

function TotalCells({ t, period }: { t: HeirTotals; period: boolean }) {
  return (
    <>
      <Amount value={t.received} count={t.receivedCount} />
      <Amount value={t.returned} count={t.returnedCount} />
      <Amount value={t.net} />
      {period && <Amount value={t.inPeriod} />}
      {period && <Amount value={t.afterStart} />}
    </>
  );
}

export function HeirTransferTable({ summary, note }: { summary: HeirTransferSummary; note?: ReactNode }) {
  const period = summary.period !== null;
  const b = summary.betweenHeirs;
  return (
    <div>
      {summary.heirs.length === 0 ? (
        <p className="py-2 text-sm text-slate-500">被相続人の口座と相続人の口座の間の資金移動は見つかりませんでした。</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>相続人</th>
                <th>暦年</th>
                <th className="text-right">受取</th>
                <th className="text-right">戻し</th>
                <th className="text-right">差引</th>
                {period && <th className="text-right">うち加算対象期間</th>}
                {period && <th className="text-right">うち相続開始後</th>}
              </tr>
            </thead>
            <tbody>
              {summary.heirs.map((h) => [
                ...h.years.map((y, i) => (
                  <tr key={`${h.holder}-${y.year}`}>
                    <td className="max-w-48 truncate font-medium" title={h.holder}>
                      {i === 0 ? h.holder : ''}
                    </td>
                    <td className="whitespace-nowrap">{yearLabel(y.year)}</td>
                    <TotalCells t={y} period={period} />
                  </tr>
                )),
                // 計の行は暦年が2つ以上のときだけ（1年だけなら上の行と同じ数字）
                h.years.length > 1 && (
                  <tr key={`${h.holder}-total`} className="bg-slate-50 font-medium">
                    <td colSpan={2} className="text-right text-xs text-slate-600">
                      {h.holder} 計
                    </td>
                    <TotalCells t={h} period={period} />
                  </tr>
                ),
              ])}
            </tbody>
            {summary.heirs.length > 1 && (
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={2}>全員の計</td>
                  <TotalCells t={summary.total} period={period} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      <div className="mt-2 space-y-0.5 text-xs text-slate-500">
        <p>受取は被相続人の口座からの出金額、戻しは被相続人の口座への入金額です。暦年は相続人の口座の日付で数えています。</p>
        {period && <p>「うち相続開始後」は相続開始日より後の受取で、贈与ではなく遺産の分け方・引出しの検討の材料です。</p>}
        {b.count > 0 && (
          <p>
            相続人の口座どうしの移動 {num(b.count)}件 {signedNum(b.total)}円は、被相続人の財産の動きではないので上の表に入れていません。
          </p>
        )}
        {note}
      </div>
    </div>
  );
}
