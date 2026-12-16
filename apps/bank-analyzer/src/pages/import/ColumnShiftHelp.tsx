// 列ずれの疑いの行に添える説明（行の編集ダイアログ）。
// 「列の数が違う」「分類に金額」だけでは、どこでずれたのか・どう直すのかが分からないので、
// ファイルから列ごとに読んだ値を並べ、摘要をつなげて読み直せる行はその値と「この内容に直す」を出す。
import { num } from '../../lib/format';
import type { RowReadout, ShiftFix } from '../../../server/lib/import/loadStatement';

type Props = {
  readout: readonly RowReadout[];
  // 金額の欄で読めなかった値（赤く示す）
  unreadable: readonly string[];
  fix: ShiftFix | null;
  hasBalance: boolean;
  onFix: (() => void) | null;
};

const yen = (n: number) => (n === 0 ? '－' : `${num(n)}円`);

export function ColumnShiftHelp({ readout, unreadable, fix, hasBalance, onFix }: Props) {
  // ずれは1か所で起きると、そこから右が全部ずれる。読めなかった最初の値から行末までを赤く囲む
  const firstBad = readout.findIndex((c) => c.column === null || (c.value !== '' && unreadable.includes(c.value)));
  return <section className="space-y-2 rounded border border-amber-300 bg-white p-3" aria-label="ファイルから読んだ値">
    <h3 className="font-semibold text-slate-900">ファイルから読んだ値</h3>
    <p className="text-xs text-slate-600">見出しの列ごとに、ファイルのこの行に書かれていた値です。{firstBad >= 0 && '赤い枠から右がずれています。'}</p>
    <dl className="flex flex-wrap gap-1 text-xs">
      {readout.map((c, i) => {
        const bad = firstBad >= 0 && i >= firstBad;
        return <div key={i} className={`rounded border px-2 py-1 ${bad ? 'border-red-400 bg-red-50 text-red-900' : 'border-slate-200 bg-slate-50'}`}>
          <dt className="text-[11px] text-slate-600">{c.column ?? '見出しの外'}</dt>
          <dd className="font-medium">{c.value || <span className="font-normal text-slate-500">（空欄）</span>}</dd>
        </div>;
      })}
    </dl>
    {fix && <div className="rounded bg-blue-50 p-2 text-blue-950">
      <p>摘要の中のカンマで、右の列へずれたようです。摘要をつなげて読むと次のとおりです。</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        <dt>摘要</dt><dd className="font-medium">{fix.description}</dd>
        <dt>出金</dt><dd className="tabular-nums">{yen(fix.amountOut)}</dd>
        <dt>入金</dt><dd className="tabular-nums">{yen(fix.amountIn)}</dd>
        {hasBalance && <><dt>残高</dt><dd className="tabular-nums">{fix.balance === null ? '記載なし' : `${num(fix.balance)}円`}</dd></>}
        {fix.category && <><dt>分類</dt><dd>{fix.category}</dd></>}
      </dl>
      {onFix && <button type="button" className="btn btn-primary btn-sm mt-2 max-lg:min-h-10" onClick={onFix}>この内容に直す</button>}
    </div>}
  </section>;
}
