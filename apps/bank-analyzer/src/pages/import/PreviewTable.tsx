// 取込確認: AI・CSVの分類を既定で採用し、取り込まない行だけを選ぶ。
// 一覧は1取引1行。細かな修正は行の編集画面で行う。
import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { parseAmountValue } from '../../../server/input';
import { Dialog } from '../../components/Dialog';
import { num } from '../../lib/format';
import { TransactionDate } from '../analysis/txParts';
import { useScrollToListStart } from '../../hooks/useScrollToListStart';
import { amountCell } from './amountCell';
import { EditRowDialog } from './EditRowDialog';
import { accountLabel } from './AccountForm';
import { duplicateReason, dakutenFix } from './rowErrors';
import { EraDatePanel, type EraPanelContext } from './EraDatePanel';
import type { WizardFiles } from './useWizardFiles';
import { duplicateWarning, matchesPreview, shiftFixPatch, withNeighbors, type PreviewFilter, type CheckedRow, type EditFile } from './wizardRows';

const PAGE_SIZE = 100;
const BADGE = 'inline-block rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap';

function RowStatus({ row, skipDuplicates }: { row: CheckedRow; skipDuplicates: boolean }) {
  if (row.excluded) return <span className={`${BADGE} bg-slate-200 text-slate-700`}>対象外</span>;
  if (row.blank) return <span className={`${BADGE} bg-slate-100 text-slate-500`}>未入力</span>;
  const review = matchesPreview(row, 'review', skipDuplicates);
  if (review || row.isBalanceError || row.dup) return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {review && <span className={`${BADGE} bg-red-100 text-red-800`}>要確認</span>}
      {row.isBalanceError && <span className={`${BADGE} bg-amber-100 text-amber-900`}>残高差</span>}
      {row.dup && <span className={`${BADGE} ${skipDuplicates ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-900'}`}>
        {skipDuplicates ? '重複除外' : '重複取込'}
      </span>}
    </span>
  );
  if (row.accepted) return <span className={`${BADGE} bg-slate-100 text-slate-700`}>確認済み</span>;
  return <span className={`${BADGE} bg-emerald-100 text-emerald-800`}>OK</span>;
}

function BalanceDifference({ row }: { row: CheckedRow }) {
  const balance = parseAmountValue(row.balance.trim(), '残高', null);
  if (!balance.ok || balance.value === null || row.calcBalance === null) return null;
  const diff = balance.value - row.calcBalance;
  return <p className="text-xs text-amber-900 tabular-nums">
    計算上の残高 {num(row.calcBalance)}円（記載額は{num(Math.abs(diff))}円{diff > 0 ? '多い' : '少ない'}）
  </p>;
}

type Props = {
  file: EditFile;
  rows: CheckedRow[];
  actions: Pick<WizardFiles, 'updateRow' | 'applyEdit' | 'deleteRows'>;
  onExclude: (keys: Set<number>, excluded: boolean, label: string) => void;
  categories?: string[];
  era?: EraPanelContext;
  filter: PreviewFilter;
  skipDuplicates: boolean;
};

export function PreviewTable({ file, rows, actions, onExclude, categories, era, filter, skipDuplicates }: Props) {
  const [page, setPage] = useState(1);
  const listStart = useRef<HTMLElement>(null);
  const [editingKey, setEditingKey] = useState<number | null>(null);
  const [deleteKey, setDeleteKey] = useState<number | null>(null);
  const reviewMode = categories !== undefined;
  const matching = useMemo(() => rows.flatMap((row, index) =>
    matchesPreview(row, filter, skipDuplicates) ? [{ row, rowNumber: index + 1 }] : []
  ), [rows, filter, skipDuplicates]);
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  useScrollToListStart(currentPage, undefined, listStart);
  const shown = useMemo(() => matching.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [matching, currentPage]);
  // 絞り込み中は該当行の前後1行も薄く添える（日付が読めない行がどの取引かを特定する手がかり）。
  // 対象外の一覧には添えない。前後の行は該当の数・ページ送りに数えない
  const withContext = filter === 'review' || filter === 'balance' || filter === 'duplicate';
  const entries = useMemo(() => withContext
    ? withNeighbors(rows, shown.map(({ rowNumber }) => rowNumber - 1), 1)
    : shown.map(({ rowNumber }) => ({ index: rowNumber - 1, hit: true, gapBefore: false })), [rows, shown, withContext]);
  const columnCount = 6 + (reviewMode ? 1 : 0) + (file.hasBalance ? 1 : 0) + (categories ? 1 : 0);
  const editing = rows.find((row) => row.key === editingKey);
  const editingIndex = editing ? rows.indexOf(editing) : -1;
  const deleting = rows.find((row) => row.key === deleteKey);
  const warning = useMemo(() => duplicateWarning(rows), [rows]);
  const excluded = rows.filter((row) => row.excluded && !row.blank).length;
  const duplicateKeys = useMemo(() => rows.filter((row) => row.dup && !row.excluded && !row.blank).map((row) => row.key), [rows]);

  const planned = rows.filter((row) => !row.blank && !row.excluded && !(skipDuplicates && row.dup)).length;
  // 修正で最後の該当行が消えても、編集中のダイアログは閉じない。
  if (filter !== 'all' && !matching.length && !editing && !deleting) return null;

  return (
    <section ref={listStart} tabIndex={-1} className="card scroll-mt-20 p-4" aria-label={file.filename}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{file.filename}<span className="ml-2 text-sm font-normal text-slate-500">{accountLabel(file.account)}</span></h3>
        <span className="text-sm text-slate-600">
          {filter !== 'all' && `該当 ${num(matching.length)}行 ／ `}
          取込予定 {num(planned)}件{excluded > 0 && `・対象外 ${num(excluded)}行`}
        </span>
      </div>
      {warning && <p className="mb-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">{warning}</p>}
      {era && <EraDatePanel file={file} era={era} />}
      {!file.hasBalance && <p className="mb-2 rounded bg-slate-100 px-3 py-2 text-sm text-slate-700">このファイルには残高の列がありません。残高の突き合わせはできません。</p>}
      {reviewMode && duplicateKeys.length > 0 && (filter === 'all' || filter === 'duplicate') && <button type="button" className="btn btn-secondary btn-sm mb-2" onClick={() => onExclude(new Set(duplicateKeys), true, `重複${num(duplicateKeys.length)}行`)}>この表の重複{duplicateKeys.length}行を対象外にする</button>}
      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="table-base mx-auto max-w-[1100px] table-fixed max-lg:block max-lg:[&_colgroup]:hidden max-lg:[&_thead]:sr-only max-lg:[&_tbody]:block max-lg:[&_tr]:grid max-lg:[&_tr]:grid-cols-2 max-lg:[&_tr]:items-center max-lg:[&_tr]:border-b max-lg:[&_tr]:border-slate-300 max-lg:[&_tr]:p-1 max-lg:[&_td]:border-0 lg:min-w-[920px]" aria-label={`${file.filename}の取引`}>
          <colgroup>
            {reviewMode && <col className="w-24" />}<col className="w-20" /><col className="w-28" /><col />
            <col className="w-24" /><col className="w-24" />
            {file.hasBalance && <col className="w-24" />}
            {categories && <col className="w-40" />}
            <col className="w-28" />
          </colgroup>
          <thead><tr>{reviewMode && <th>取込</th>}<th>状態</th><th>日付</th><th>摘要</th><th className="text-right">出金</th><th className="text-right">入金</th>{file.hasBalance && <th className="text-right">残高</th>}{categories && <th>分類</th>}<th>操作</th></tr></thead>
          <tbody>
            {entries.map(({ index, hit, gapBefore }) => {
              const row = rows[index]!;
              const rowNumber = index + 1;
              const gap = gapBefore && <tr key={`gap-${row.key}`} aria-hidden="true" className="max-lg:!block"><td colSpan={columnCount} className="h-2 bg-slate-100 p-0 max-lg:block" /></tr>;
              if (!hit) return [gap, <tr key={row.key} className="bg-white text-slate-500">
                {reviewMode && <td className="max-lg:hidden" />}
                <td><span className="mr-1 text-xs tabular-nums lg:block">{num(rowNumber)}行目</span><span className="text-xs">前後の行</span></td>
                <td className="col-span-2 text-xs [&>span]:max-w-full [&>span]:whitespace-normal [overflow-wrap:anywhere]">
                  <TransactionDate date={row.date} referenceDate={era?.referenceDate ?? null} empty={row.rawDate || '－'} />
                </td>
                <td className="col-span-2 [overflow-wrap:anywhere]"><div className="lg:truncate" title={row.description}>{row.description || '－'}</div></td>
                <td className="text-right tabular-nums lg:whitespace-nowrap"><span className="mr-2 text-xs lg:hidden">出金</span>{amountCell(row.amountOut)}</td>
                <td className="text-right tabular-nums lg:whitespace-nowrap"><span className="mr-2 text-xs lg:hidden">入金</span>{amountCell(row.amountIn)}</td>
                {file.hasBalance && <td className="text-right tabular-nums lg:whitespace-nowrap"><span className="mr-2 text-xs lg:hidden">残高</span>{amountCell(row.balance)}</td>}
                {categories && <td className="text-xs max-lg:hidden">{row.category || '未分類'}</td>}
                <td className="col-span-2"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingKey(row.key)} aria-label={`${rowNumber}行目（前後の行）を編集`}>編集</button></td>
              </tr>];
              const restoreCategory = !row.category && [row.previousCategory, row.sourceCategory]
                .find(name => name && categories?.includes(name));
              const needsReview = matchesPreview(row, 'review', skipDuplicates);
              return [gap, <tr key={row.key} className={needsReview ? 'bg-red-50' : row.excluded || (skipDuplicates && row.dup) ? 'bg-slate-50 text-slate-500' : row.isBalanceError ? 'bg-amber-50' : undefined}>
                {reviewMode && <td>
                  {!row.blank && <button
                    type="button"
                    className={`btn btn-sm w-full max-w-28 max-lg:min-h-10 ${row.excluded ? 'btn-secondary border-blue-300 text-blue-800 hover:bg-blue-50' : 'btn-secondary'}`}
                    aria-label={`${rowNumber}行目を${row.excluded ? '元に戻す' : '対象外にする'}`}
                    onClick={() => onExclude(new Set([row.key]), !row.excluded, `${num(rowNumber)}行目`)}
                  >{row.excluded ? '元に戻す' : '対象外'}</button>}
                </td>}
                <td>
                  <span className="mr-1 text-xs text-slate-600 tabular-nums lg:block">{num(rowNumber)}行目</span>
                  <RowStatus row={row} skipDuplicates={skipDuplicates} />
                </td>
                <td className="col-span-2 text-xs [&>span]:max-w-full [&>span]:whitespace-normal [overflow-wrap:anywhere]" title={row.date || row.rawDate || undefined}>
                  <TransactionDate date={row.date} referenceDate={era?.referenceDate ?? null} empty={row.rawDate || '－'} />
                </td>
                <td className="col-span-2 [overflow-wrap:anywhere]">
                  <div className="max-lg:font-semibold max-lg:[overflow-wrap:anywhere] lg:truncate" title={row.description}>{row.description || '－'}</div>
                  {!row.excluded && row.error && <p className="text-xs text-red-800">{row.error}</p>}
                  {/* 列ずれの疑いは入力エラーと同時に出ることが多い（ずれて金額の列に文字が入る）。原因の方も隠さない */}
                  {needsReview && row.issues.map((m) => <p key={m} className="text-xs text-red-800">・{m}</p>)}
                  {needsReview && row.shiftFix && <button type="button" className="btn btn-secondary btn-sm mt-1 border-blue-300 text-blue-800 hover:bg-blue-50 max-lg:min-h-10"
                    title={`摘要「${row.shiftFix.description}」として読み直します`}
                    aria-label={`${rowNumber}行目の摘要をつなげて、列のずれを直す`}
                    onClick={() => actions.updateRow(file.key, row.key, shiftFixPatch(row.shiftFix!, categories, file.hasMemo))}
                  >摘要をつなげて直す</button>}
                  {needsReview && !row.shiftFix && dakutenFix(row.description) && <button type="button" className="btn btn-secondary btn-sm mt-1 border-blue-300 text-blue-800 hover:bg-blue-50 max-lg:min-h-10"
                    aria-label={`${rowNumber}行目の摘要の濁点を直す`}
                    onClick={() => actions.updateRow(file.key, row.key, { description: dakutenFix(row.description)! })}
                  >濁点を直して「{dakutenFix(row.description)}」にする</button>}
                  {!row.excluded && row.isBalanceError && <BalanceDifference row={row} />}
                  {!row.excluded && row.dup && <p className="text-xs text-slate-700">{duplicateReason(row.dup, skipDuplicates)}</p>}
                </td>
                <td className="text-right tabular-nums max-lg:[overflow-wrap:anywhere] lg:whitespace-nowrap"><span className="mr-2 text-xs text-red-700 lg:hidden">出金</span>{amountCell(row.amountOut)}</td>
                <td className="text-right tabular-nums max-lg:[overflow-wrap:anywhere] lg:whitespace-nowrap"><span className="mr-2 text-xs text-emerald-700 lg:hidden">入金</span>{amountCell(row.amountIn)}</td>
                {file.hasBalance && <td className="text-right tabular-nums max-lg:[overflow-wrap:anywhere] lg:whitespace-nowrap" title={row.calcBalance === null ? undefined : `計算上: ${num(row.calcBalance)}`}><span className="mr-2 text-xs text-slate-600 lg:hidden">残高</span>{amountCell(row.balance)}</td>}
                {categories && <td>
                  <div className="text-xs font-medium [overflow-wrap:anywhere]">
                    {row.category || '未分類'}
                    {row.sourceCategory && row.sourceCategory !== row.category && row.sourceCategory !== restoreCategory &&
                      <span className="ml-1 font-normal text-slate-600">（元：{row.sourceCategory}）</span>}
                  </div>
                  {(row.category || restoreCategory) && (
                    <button type="button"
                      className={`btn btn-secondary btn-sm mt-1 w-full whitespace-normal [overflow-wrap:anywhere] max-lg:min-h-10 ${restoreCategory ? 'border-blue-300 text-blue-800 hover:bg-blue-50' : ''}`}
                      onClick={() => actions.updateRow(file.key, row.key, { category: restoreCategory || '' })}
                      aria-label={`${rowNumber}行目を${restoreCategory ? '「' + restoreCategory + '」に戻す' : '未分類にする'}`}
                    >{restoreCategory ? `「${restoreCategory}」に戻す` : '未分類にする'}</button>
                  )}
                </td>}
                <td className="col-span-2">
                  <div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
                    <button type="button" className={`btn btn-sm ${needsReview ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setEditingKey(row.key)} aria-label={`${rowNumber}行目を編集`}>編集</button>
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setDeleteKey(row.key)} aria-label={`${rowNumber}行目を削除`}>削除</button>
                  </div>
                </td>
              </tr>];
            })}
            {rows.length === 0 && <tr><td colSpan={columnCount} className="py-6 text-center text-slate-500">行がありません。</td></tr>}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && <nav className="mt-3 flex items-center justify-end gap-2 text-sm" aria-label={`${file.filename}のページ切り替え`}><span>{num(currentPage)} / {num(pageCount)}ページ</span><button type="button" className="btn btn-secondary btn-sm" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={14} aria-hidden="true" />前へ</button><button type="button" className="btn btn-secondary btn-sm" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>次へ<ChevronRight size={14} aria-hidden="true" /></button></nav>}
      {editing && <EditRowDialog
        key={editing.key}
        file={file}
        index={editingIndex}
        categories={categories}
        referenceDate={era?.referenceDate ?? null}
        canMove={filter === 'all'}
        onClose={() => setEditingKey(null)}
        onApply={(edit) => {
          actions.applyEdit(file.key, editing.key, edit);
          if (filter === 'all') setPage(Math.floor((edit.position + (edit.insert ? 1 : 0)) / PAGE_SIZE) + 1);
          setEditingKey(null);
        }}
      />}
      {deleting && <Dialog
        open
        title={`${num(rows.indexOf(deleting) + 1)}行目を削除しますか？`}
        size="sm"
        onClose={() => setDeleteKey(null)}
        footer={<>
          <button type="button" data-autofocus className="btn btn-secondary min-h-11" onClick={() => setDeleteKey(null)}>キャンセル</button>
          <button type="button" className="btn btn-danger min-h-11" onClick={() => {
            actions.deleteRows(file.key, new Set([deleting.key]));
            setDeleteKey(null);
          }}>削除する</button>
        </>}
      >
        <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-600">{file.filename}　{accountLabel(file.account)}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TransactionDate date={deleting.date} referenceDate={era?.referenceDate ?? null} empty={deleting.rawDate || '日付なし'} />
              <RowStatus row={deleting} skipDuplicates={skipDuplicates} />
            </div>
            <p className="font-semibold">{deleting.description || (deleting.blank ? '未入力の行' : '摘要なし')}</p>
            {!deleting.blank && <dl className="divide-y divide-slate-200 border-t border-slate-200 tabular-nums">
              {[
                ['出金', deleting.amountOut],
                ['入金', deleting.amountIn],
                ['残高', file.hasBalance ? deleting.balance : ''],
              ].map(([label, value]) => value?.trim() && (
                <div key={label} className="flex justify-between gap-3 pt-1">
                  <dt className="shrink-0 text-slate-600">{label}</dt>
                  <dd className="text-right font-medium">{amountCell(value, '円')}</dd>
                </div>
              ))}
            </dl>}
          </div>
          <p>この行は確認画面から消え、元に戻せません。元のファイルや登録済みの取引は変わりません。</p>
          {reviewMode && !deleting.blank && !deleting.excluded && <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600">対象外なら後で戻せます。</span>
            <button type="button" className="btn btn-secondary min-h-11" onClick={() => {
              onExclude(new Set([deleting.key]), true, `${num(rows.indexOf(deleting) + 1)}行目`);
              setDeleteKey(null);
            }}>対象外にする</button>
          </div>}
        </div>
      </Dialog>}
    </section>
  );
}
