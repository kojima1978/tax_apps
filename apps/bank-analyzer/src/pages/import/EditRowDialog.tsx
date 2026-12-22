import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { chainBalance } from '../../../server/lib/balance';
import { Dialog } from '../../components/Dialog';
import { num } from '../../lib/format';
import { RefDateBadge, TransactionDate, WarekiHint } from '../analysis/txParts';
import { amountCell } from './amountCell';
import { ColumnShiftHelp } from './ColumnShiftHelp';
import { dakutenFix } from './rowErrors';
import { patchRow, type PreviewEdit, type RowPatch } from './useWizardFiles';
import { hasOpenIssues, isBlankRow, shiftFixPatch, validateEdit, withNeighbors, type EditFile } from './wizardRows';

type Props = {
  file: EditFile;
  index: number;
  categories?: string[];
  referenceDate: string | null;
  canMove: boolean;
  onApply: (edit: PreviewEdit) => void;
  onClose: () => void;
};

const amounts = [
  ['amountOut', '出金', 'text-red-800'],
  ['amountIn', '入金', 'text-blue-800'],
  ['balance', '残高', 'text-slate-800'],
] as const;

export function EditRowDialog({ file, index, categories, referenceDate, canMove, onApply, onClose }: Props) {
  const original = file.rows[index]!;
  const [edit, setEdit] = useState<PreviewEdit>({ patch: {}, position: index, accept: false, insert: 0 });
  const change = <K extends keyof RowPatch>(key: K, value: NonNullable<RowPatch[K]>) => {
    const patch = { ...edit.patch };
    if (original[key] === value) delete patch[key];
    else patch[key] = value;
    setEdit({ ...edit, patch });
  };
  // 複数の欄をまとめて直す（列ずれの「この内容に直す」）。元と同じ値の欄は直していない扱いに戻す
  const changeMany = (values: RowPatch) => {
    const patch = { ...edit.patch };
    for (const [key, value] of Object.entries(values) as [keyof RowPatch, never][]) {
      if (original[key] === value) delete patch[key];
      else patch[key] = value;
    }
    setEdit({ ...edit, patch });
  };
  const row = patchRow(original, edit.patch);
  const validation = validateEdit(row);
  const { errors } = validation;
  const blank = isBlankRow(row);
  // 行を移動したときだけ、それより前の残高を再計算する。
  const opening = useMemo(() => {
    if (!file.hasBalance) return null;
    const before = file.rows.filter((r) => r.key !== original.key).slice(0, edit.position).filter((r) => !isBlankRow(r));
    const checked = chainBalance(before.map(validateEdit), file.openingBalance);
    const last = checked[checked.length - 1];
    return last ? last.balance ?? last.calcBalance : file.openingBalance;
  }, [file, original.key, edit.position]);
  const balance = chainBalance([validation], opening)[0]!;
  // 前後2行（日付が読めないとき、どの取引かを特定する手がかり）
  const neighbors = useMemo(() => withNeighbors(file.rows, [index], 2), [file.rows, index]);
  const changed = Object.keys(edit.patch).length > 0 || edit.position !== index || edit.insert > 0 || edit.accept;
  const choices = categories && original.category && !categories.includes(original.category) ? [original.category, ...categories] : categories;
  const issues = hasOpenIssues(row);
  // 半角カナの濁点が「"」に崩れた摘要（AI の読み取りでよく起きる）
  const dakuten = dakutenFix(row.description);
  // 列ずれの疑いで読み込んだ行は、直している間も読み取った値を出しておく（元の行で判定する）
  const originalCheck = validateEdit(original);
  const shiftHelp = original.readout && (hasOpenIssues(original) || !!originalCheck.error) ? original.readout : null;
  const unreadable = amounts.flatMap(([key]) => (originalCheck.errors[key] ? [original[key]] : []));
  const errorText = (key: keyof typeof errors) => !blank && errors[key] && (
    <span id={`error-${key}`} className="mt-1 block text-sm text-red-800">{errors[key]}</span>
  );
  const field = (key: keyof typeof errors) => {
    const invalid = !blank && !!errors[key];
    return {
      'aria-invalid': invalid || undefined,
      'aria-describedby': invalid ? `error-${key}` : undefined,
      className: `input min-w-0 ${invalid ? 'border-red-500 bg-red-50' : ''}`,
      value: row[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => change(key, event.target.value),
    };
  };

  return <Dialog open onClose={onClose} title={`${num(index + 1)}行目を編集`} size="md" footer={<>
    <button type="button" className="btn btn-secondary min-h-11" onClick={onClose}>キャンセル</button>
    <button type="button" className="btn btn-primary min-h-11" disabled={!changed || (!blank && !!validation.error)} onClick={() => onApply(edit)}>反映する</button>
  </>}>
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <p className="text-slate-600">{file.filename}{row.excluded && <strong className="ml-2">取込対象外</strong>}</p>
      {neighbors.length > 1 && <details open={!!original.rawDate || !original.date} className="rounded border border-slate-200">
        <summary className="cursor-pointer px-3 py-2 font-medium text-slate-700">前後の取引</summary>
        <div className="overflow-x-auto border-t border-slate-200">
          <table className="w-full min-w-[30rem] text-xs" aria-label="前後の取引">
            <thead className="bg-slate-50 text-slate-600"><tr>
              <th className="px-2 py-1 text-left font-medium">行</th><th className="px-2 py-1 text-left font-medium">日付</th><th className="px-2 py-1 text-left font-medium">摘要</th>
              <th className="px-2 py-1 text-right font-medium">出金</th><th className="px-2 py-1 text-right font-medium">入金</th>
              {file.hasBalance && <th className="px-2 py-1 text-right font-medium">残高</th>}
            </tr></thead>
            <tbody>{neighbors.map(({ index: at, hit }) => {
              // 編集中の行は入力中の値で出す
              const r = hit ? row : file.rows[at]!;
              return <tr key={r.key} className={hit ? 'bg-blue-50 font-semibold text-slate-900' : 'border-t border-slate-100 text-slate-600'} aria-current={hit || undefined}>
                <td className="whitespace-nowrap px-2 py-1 tabular-nums">{num(at + 1)}{hit && '（この行）'}</td>
                <td className="px-2 py-1"><TransactionDate date={r.date} referenceDate={referenceDate} empty={r.rawDate || '－'} /></td>
                <td className="max-w-[12rem] truncate px-2 py-1" title={r.description}>{r.description || '－'}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{amountCell(r.amountOut)}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{amountCell(r.amountIn)}</td>
                {file.hasBalance && <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{amountCell(r.balance)}</td>}
              </tr>;
            })}</tbody>
          </table>
        </div>
      </details>}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div className="min-w-0">
          <label className="label" htmlFor="edit-date">日付</label>
          <div className={referenceDate ? 'grid grid-cols-[1.5rem_1fr] items-center gap-1' : ''}>
            {referenceDate && <span><RefDateBadge date={row.date} referenceDate={referenceDate} /></span>}
            <input id="edit-date" type="date" {...field('date')} />
          </div>
          <WarekiHint date={row.date} />
          {errorText('date')}
        </div>
        <div className="min-w-0">
          <label className="label" htmlFor="edit-description">摘要</label>
          <input id="edit-description" {...field('description')} />
          {errorText('description')}
          {dakuten && <button type="button" className="btn btn-secondary btn-sm mt-1 border-blue-300 text-blue-800 hover:bg-blue-50 max-lg:min-h-10"
            onClick={() => change('description', dakuten)}>濁点を直して「{dakuten}」にする</button>}
        </div>
      </div>

      <div className={`grid gap-3 ${file.hasBalance ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {amounts.map(([key, label, color]) => (key !== 'balance' || file.hasBalance) && (
          <div key={key} className="min-w-0">
            <label className={`label ${color}`} htmlFor={`edit-${key}`}>{label}（円）</label>
            <div className="[&>input]:text-right [&>input]:tabular-nums">
              <input id={`edit-${key}`} inputMode="numeric" placeholder={key === 'balance' ? '記載なし' : '0'} {...field(key)} />
            </div>
            {errorText(key)}
          </div>
        ))}
      </div>
      {!validation.error && balance.isBalanceError && <p role="status" className="rounded bg-amber-50 px-3 py-2 text-amber-950">
        計算上の残高は<strong>{num(balance.calcBalance)}円</strong>です。入出金と残高を通帳で確認してください。
      </p>}
      {blank && <p className="text-amber-900">摘要・金額・残高がすべて空の行は取り込まれません。</p>}
      {choices && <div>
        <label htmlFor="edit-category" className="label">分類</label>
        <select id="edit-category" className="input" value={row.category} onChange={(e) => change('category', e.target.value)}>
          <option value="">未分類</option>
          {choices.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
          {row.sourceCategory && <span>AI・CSVの分類　{row.sourceCategory}</span>}
          {row.autoCategory && row.autoCategory !== row.category && <span>アプリの候補　{row.autoCategory}</span>}
          {row.categoryOrigin === 'manual' && <span>手動で選択</span>}
        </div>
      </div>}
      {file.hasMemo && <label className="block">メモ<input className="input mt-1" value={row.memo} onChange={(e) => change('memo', e.target.value)} /></label>}
      {file.hasFlag && <label className="flex items-center gap-2"><input type="checkbox" checked={row.flagged} onChange={(e) => change('flagged', e.target.checked)} />付箋を付ける</label>}
      {row.flagUnreadable && <p className="text-amber-800">「要確認」の値「{row.flagUnreadable}」を読み取れませんでした。</p>}
      {shiftHelp && <ColumnShiftHelp
        readout={shiftHelp}
        unreadable={unreadable}
        fix={original.shiftFix ?? null}
        hasBalance={file.hasBalance}
        onFix={original.shiftFix ? () => changeMany(shiftFixPatch(original.shiftFix!, categories, file.hasMemo)) : null}
      />}
      {issues && <div className="rounded bg-amber-50 p-3 text-amber-950">
        {original.issues.map((m) => <p key={m}>・{m}</p>)}
        <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={edit.accept} onChange={(e) => setEdit({ ...edit, accept: e.target.checked })} />このままでよい</label>
      </div>}
      {canMove ? <details className="border-t border-slate-200 pt-2">
        <summary className="cursor-pointer py-2 font-medium text-blue-800">行の移動・追加
          {index !== edit.position && `　${edit.position + 1}行目へ`}{edit.insert > 0 && `　${edit.insert}行追加`}
        </summary>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" disabled={!edit.position} onClick={() => setEdit({ ...edit, position: edit.position - 1 })}><ArrowUp size={14} />上へ</button>
          <button type="button" className="btn btn-secondary" disabled={edit.position === file.rows.length - 1} onClick={() => setEdit({ ...edit, position: edit.position + 1 })}><ArrowDown size={14} />下へ</button>
          <button type="button" className="btn btn-secondary" onClick={() => setEdit({ ...edit, insert: edit.insert + 1 })}><Plus size={14} />下に行を追加</button>
          {(index !== edit.position || edit.insert > 0) && <button type="button" className="text-blue-800 underline" onClick={() => setEdit({ ...edit, position: index, insert: 0 })}>移動・追加を取り消す</button>}
        </div>
      </details> : <p className="text-xs text-slate-600">行の移動・追加は「すべて」で行えます。</p>}
    </div>
  </Dialog>;
}
