// 質問候補タブ（Django: _tab_flagged.html と analysis_transactions.js の付箋まわり）。
// 付箋を付けた取引の一覧・摘要のキーワード検索・並び替え・質問メモ・付箋を外す・CSV。
//
// Django 版との違い（直したもの）:
// - 質問メモは一覧に出るだけで、書くには行ごとに編集画面を開く必要があった。一覧の欄で直接書ける
//   （Enter で保存・Shift+Enter で改行・Esc で取り消し）
// - CSV はキーワードで絞り込んでいる最中でも全件を日付順で出していた。画面と同じキーワード・並びで出す
//   （services/exports.ts）
//
// お客様への確認事項（依頼20）:
// - メモ（質問文）を書いた取引だけが書面に出る。ここから同じ絞り込み・並びのまま書面を開く
// - メモが空の取引には定型の下書きを入れられる。入るのはボタンを押したときだけで、
//   1件ずつは入力欄に入れて開くだけ（Enter か欄の外で保存・Esc でやめる）、
//   まとめては確かめてから保存する。書いてあるメモは上書きしない（サーバ側でも弾く）

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookmarkX, CircleHelp, Download, FileText, Pencil, Search, Sparkles } from 'lucide-react';
import { ConfirmDialog } from '../../components/Dialog';
import { DownloadButton } from '../../components/DownloadButton';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api, errorMessage } from '../../lib/api';
import { num } from '../../lib/format';
import { QUESTION_SHEET_TITLE, hasQuestion } from '../../../server/lib/questions';
import { PatternAddDialog, TxEditDialog, type PatternTarget } from './TxDialogs';
import { TransactionDate } from './txParts';
import type { DashboardSummary, TabData, TxRow } from './types';
import { CaseQuestionTemplates } from './CaseQuestionTemplates';

type Props = { dash: DashboardSummary & TabData['flagged']; reload: () => void };

type Show = 'all' | 'empty' | 'asked';
const matchesShow = (r: TxRow, show: Show) => show === 'all' || hasQuestion(r.memo) === (show === 'asked');

export function FlaggedTab({ dash, reload }: Props) {
  const caseId = dash.case.id;
  const notice = useNotice();
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  const keyword = params.get('keyword') ?? '';

  const [rows, setRows] = useState<TxRow[]>(dash.flaggedTxs);
  const [lastRows, setLastRows] = useState(dash.flaggedTxs);
  if (lastRows !== dash.flaggedTxs) {
    setLastRows(dash.flaggedTxs);
    setRows(dash.flaggedTxs);
  }
  const [editTx, setEditTx] = useState<TxRow | null>(null);
  const [patternTarget, setPatternTarget] = useState<PatternTarget | null>(null);
  const [confirmDrafts, setConfirmDrafts] = useState(false);

  // 書面に出るのはメモ（質問文）を書いた取引だけ
  const emptyRows = rows.filter((r) => !hasQuestion(r.memo));
  const askedCount = rows.length - emptyRows.length;
  // 見る範囲。書いている途中で行が消えないよう、「未記入」で見ている間に記入した行はその場に残す
  const [show, setShow] = useState<Show>('all');
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const changeShow = (next: Show) => {
    setShow(next);
    setKept(new Set(rows.filter((r) => matchesShow(r, next)).map((r) => r.id)));
  };
  const visible = show === 'all' ? rows : rows.filter((r) => kept.has(r.id) || matchesShow(r, show));
  const firstEmpty = useRef<HTMLLIElement>(null);
  const [pending, setPending] = useState(0);

  const fillDrafts = async () => {
    const res = await run('drafts', () =>
      api.post<{ savedCount: number; message: string }>(`/cases/${caseId}/memo-drafts`, { ids: emptyRows.map((r) => String(r.id)) }),
    );
    setConfirmDrafts(false);
    if (!res) return;
    notice.success(res.message);
    reload();
  };

  const unflag = async (tx: TxRow) => {
    const res = await run(`flag-${tx.id}`, () => api.post<{ isFlagged: boolean }>(`/cases/${caseId}/transactions/${tx.id}/flag`));
    if (!res) return;
    if (res.isFlagged) {
      // 別の画面で外されていた（押したことで付け直した）
      notice.success('質問候補に戻しました');
    } else {
      setRows((rs) => rs.filter((r) => r.id !== tx.id));
      notice.success('質問候補から外しました');
    }
    reload();
  };

  const saveMemo = async (tx: TxRow, memo: string) => {
    setPending((n) => n + 1);
    try {
      const res = await api.put<{ memo: string }>(`/cases/${caseId}/transactions/${tx.id}/memo`, { memo });
      setRows((rs) => rs.map((r) => (r.id === tx.id ? { ...r, memo: res.memo } : r)));
    } finally {
      setPending((n) => n - 1);
    }
  };

  const csvParams = new URLSearchParams();
  for (const k of ['keyword', 'sort'] as const) {
    const v = params.get(k);
    if (v) csvParams.set(k, v);
  }

  return (
    <section className="space-y-3" aria-labelledby="flaggedTitle">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="flaggedTitle" className="flex items-center gap-2 text-lg font-semibold">
          <CircleHelp size={18} className="text-blue-700" aria-hidden="true" />
          質問候補 {num(rows.length)}件
        </h2>
        {rows.length > 0 && (
          <fieldset disabled={pending > 0} className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
            <DownloadButton path={`/cases/${caseId}/export/csv/flagged`} params={csvParams} className="btn btn-secondary btn-sm" title="表示中の取引をすべて書き出します">
              <Download size={14} aria-hidden="true" />CSV出力
            </DownloadButton>
            {askedCount > 0 && !pending ? (
              <Link to={{ pathname: `/cases/${caseId}/questions`, search: csvParams.toString() }}
                target="_blank" rel="noopener" className="btn btn-primary btn-sm"
                title="質問文を記入した取引の書面を開く（印刷・Excel）">
                <FileText size={14} aria-hidden="true" />
                {QUESTION_SHEET_TITLE}（{num(askedCount)}件）
              </Link>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" disabled aria-describedby="questionSheetHint">
                <FileText size={14} aria-hidden="true" />{pending ? '保存中…' : QUESTION_SHEET_TITLE}
              </button>
            )}
          </fieldset>
        )}
      </div>

      {(rows.length > 0 || keyword) && <KeywordSearch params={params} setParams={setParams} />}

      {rows.length === 0 ? (
        <div className="card px-4 py-10 text-center">
          <h3 className="font-semibold">{keyword ? '条件に合う質問候補はありません' : '質問候補はまだありません'}</h3>
          {!keyword && (
            <>
              <p className="my-3 text-sm text-slate-600">取引一覧で確認したい取引に付箋を付けると、ここで質問文を作成できます。</p>
              <Link to="?tab=all" className="btn btn-primary btn-sm">取引一覧を開く</Link>
            </>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 p-3 text-sm">
            <span role="status" className="mr-auto text-slate-700">
              {askedCount > 0
                ? <>{keyword && '検索結果のうち、'}質問文を記入した<strong>{num(askedCount)}件</strong>が書面に載ります。</>
                : <span id="questionSheetHint">質問文を1件でも記入すると、「{QUESTION_SHEET_TITLE}」を開けます。</span>}
            </span>
            <div className="flex" role="group" aria-label="表示する質問候補">
              {([
                ['all', 'すべて', rows.length],
                ['empty', '未記入', emptyRows.length],
                ['asked', '記入済み', askedCount],
              ] as const).map(([key, label, count]) => (
                <button key={key} type="button" aria-pressed={show === key} onClick={() => changeShow(key)}
                  className={`btn btn-sm rounded-none first:rounded-l last:rounded-r ${show === key ? 'btn-primary' : 'btn-secondary'}`}>
                  {label} {num(count)}
                </button>
              ))}
            </div>
            {emptyRows.length > 0 && (
              <>
                {show === 'all' && <button type="button" className="py-1 text-blue-800 underline underline-offset-2" onClick={() => {
                  firstEmpty.current?.scrollIntoView({ block: 'center' });
                  firstEmpty.current?.querySelector<HTMLButtonElement>('[data-question]')?.focus({ preventScroll: true });
                }}>
                  未記入へ
                </button>}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmDrafts(true)}
                  disabled={busy !== null || pending > 0}>
                  <Sparkles size={14} aria-hidden="true" />未記入の{num(emptyRows.length)}件に下書き
                </button>
              </>
            )}
          </div>
          <ul className="divide-y divide-slate-200" aria-label="質問候補の一覧">
            {visible.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-600">{show === 'empty' ? '未記入の質問候補はありません。' : '質問文を記入した取引はまだありません。'}</li>}
            {visible.map((t) => (
              <li key={t.id} ref={t.id === emptyRows[0]?.id ? firstEmpty : undefined}
                className="grid min-w-0 gap-3 p-3 focus-within:bg-blue-50/40 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-5 md:p-4">
                <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-slate-600">
                      <TransactionDate date={t.date} referenceDate={dash.case.referenceDate} empty="日付なし" />
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{t.category || '未分類'}</span>
                  </div>
                  <h3 className="font-semibold">{t.description || '摘要なし'}</h3>
                  <div className="flex flex-wrap gap-x-3 font-semibold tabular-nums">
                    {!!t.amountOut && <span className="text-red-700">出金 {num(t.amountOut)}円</span>}
                    {!!t.amountIn && <span className="text-blue-700">入金 {num(t.amountIn)}円</span>}
                    {!t.amountIn && !t.amountOut && <span>0円</span>}
                  </div>
                  <p className="text-xs text-slate-600">{[t.bankName, t.branchName, t.accountType, t.accountNumber].filter(Boolean).join(' ') || '口座情報なし'}</p>
                </div>
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className={hasQuestion(t.memo) ? 'mr-auto font-medium text-emerald-800' : 'mr-auto font-medium text-amber-800'}>
                      {hasQuestion(t.memo) ? '質問文・書面に掲載' : '質問文・未記入'}
                    </span>
                    <button type="button" className="flex items-center gap-1 rounded px-1 py-1.5 text-slate-600 hover:bg-slate-100"
                      onClick={() => setEditTx(t)} aria-label={`ID ${t.id} の取引を編集`} disabled={pending > 0}>
                      <Pencil size={13} aria-hidden="true" />取引を編集
                    </button>
                    <button type="button" className="flex items-center gap-1 rounded px-1 py-1.5 text-slate-600 hover:bg-slate-100"
                      onClick={() => unflag(t)} disabled={busy !== null || pending > 0} aria-label={`ID ${t.id} を質問候補から外す`}>
                      <BookmarkX size={14} aria-hidden="true" />付箋を外す
                    </button>
                  </div>
                  <MemoCell tx={t} onSave={saveMemo} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="card px-4">
        <summary className="cursor-pointer py-3 text-sm font-medium text-blue-800">この案件の質問文の下書きを変更</summary>
        <CaseQuestionTemplates key={caseId} caseId={caseId} onSaved={reload} />
      </details>

      <TxEditDialog
        caseId={caseId}
        tx={editTx}
        categories={dash.options.categories}
        onClose={() => setEditTx(null)}
        onSaved={() => reload()}
        onPattern={(description, category) => setPatternTarget({ description, category })}
      />
      <PatternAddDialog caseId={caseId} target={patternTarget} onClose={() => setPatternTarget(null)} />
      <ConfirmDialog
        open={confirmDrafts}
        onClose={() => setConfirmDrafts(false)}
        onConfirm={fillDrafts}
        title="空のメモに下書きを入れる"
        confirmLabel={`${num(emptyRows.length)}件に入れる`}
        busy={busy === 'drafts'}
      >
        <p>
          {keyword ? '表示中の取引のうち、' : ''}メモが空の{num(emptyRows.length)}件に、取引の内容に合わせた定型の質問文を入れます。
        </p>
        <p className="mt-2 text-slate-600">すでに書いてあるメモは変えません。入れたあとは1件ずつ直せます。この案件の下書きは一覧の下で変更できます。</p>
      </ConfirmDialog>
    </section>
  );
}

// 摘要のキーワード（空白区切りはすべて含む）。条件は URL に持つ
function KeywordSearch({ params, setParams }: { params: URLSearchParams; setParams: ReturnType<typeof useSearchParams>[1] }) {
  const applied = params.get('keyword') ?? '';
  const [draft, setDraft] = useState(applied);
  const [last, setLast] = useState(applied);
  if (last !== applied) {
    setLast(applied);
    setDraft(applied);
  }
  const apply = (value: string) => {
    const q = new URLSearchParams(params);
    if (value.trim()) q.set('keyword', value.trim());
    else q.delete('keyword');
    setParams(q);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    apply(draft);
  };
  return (
    <form onSubmit={submit} className="card flex flex-wrap items-center gap-2 p-3">
      <div className="relative min-w-0 flex-1 basis-48">
        <Search size={14} className="absolute top-1/2 left-2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          className="input pl-7"
          placeholder="摘要で検索"
          aria-label="摘要のキーワード"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </div>
      <button type="submit" className="btn btn-primary btn-sm">
        検索
      </button>
      {applied && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => apply('')}>
          絞り込みを解除
        </button>
      )}
      <select className="input w-auto py-1 text-sm" aria-label="質問候補の並び順" value={params.get('sort') || 'date_asc'}
        onChange={(e) => {
          const q = new URLSearchParams(params);
          q.set('sort', e.target.value);
          setParams(q);
        }}>
        <option value="date_asc">日付が古い順</option>
        <option value="date_desc">日付が新しい順</option>
        <option value="amount_out_desc">出金額が多い順</option>
        <option value="amount_out_asc">出金額が少ない順</option>
        <option value="amount_in_desc">入金額が多い順</option>
        <option value="amount_in_asc">入金額が少ない順</option>
      </select>
    </form>
  );
}

// 質問メモ。押すと書ける。Enter で保存・Shift+Enter で改行・Esc で取り消し・欄の外へ出ると保存
function MemoCell({ tx, onSave }: { tx: TxRow; onSave: (tx: TxRow, memo: string) => Promise<void> }) {
  const notice = useNotice();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(tx.memo);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  const open = (text = tx.memo) => {
    setDraft(text);
    setEditing(true);
  };
  const commit = async () => {
    if (saving) return;
    if (draft.trim() === tx.memo.trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(tx, draft.trim());
      setEditing(false);
    } catch (e) {
      notice.error(`メモを保存できませんでした: ${errorMessage(e)}`);
    } finally {
      setSaving(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void commit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(false);
    }
  };

  if (editing) {
    return (
      <div className="space-y-2" onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void commit();
      }}>
        <textarea
          ref={ref}
          className="input min-h-24 w-full text-sm"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          readOnly={saving}
          aria-label={`ID ${tx.id} の質問メモ`}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-600">欄の外で自動保存・Shift＋Enterで改行</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={saving}
            onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(false)}>キャンセル</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={saving}
            onMouseDown={(e) => e.preventDefault()} onClick={() => void commit()}>{saving ? '保存中…' : '保存'}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-1">
      <button
        type="button"
        data-question
        className="block min-h-11 min-w-0 flex-1 rounded-md border border-slate-200 px-3 py-2 text-left text-sm whitespace-pre-wrap [overflow-wrap:anywhere] hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-600"
        onClick={() => open()}
        title="押すとメモを書けます"
      >
        {tx.memo || <span className="text-sm text-slate-500">質問文を入力</span>}
      </button>
      {!tx.memo.trim() && tx.draft && (
        // 入力欄に入れて開くだけ。保存は Enter か欄の外へ出たとき（Esc でやめられる）
        <button
          type="button"
          className="btn btn-secondary btn-sm shrink-0"
          onClick={() => open(tx.draft)}
          title={`下書き: ${tx.draft}`}
          aria-label={`ID ${tx.id} の質問メモに下書きを入れる`}
        >
          <Sparkles size={14} aria-hidden="true" />
          下書きを使う
        </button>
      )}
    </div>
  );
}
