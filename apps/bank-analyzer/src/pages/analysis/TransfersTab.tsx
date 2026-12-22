// 資金移動フロータブ（Django: _tab_transfers.html と analysis_dashboard.js の資金移動まわり）。
// 検出した出金→入金の組の一覧・摘要と分類での絞り込み・両側の分類の自動保存・まとめての分類・CSV。
//
// Django 版との違い（直したもの）:
// - 「全て『振替』に分類」は選択肢から「振替」を探していたが、その名前の分類は無く（あるのは
//   「通帳間移動」）、押しても何も起きなかった。表示中の組の両側のうち「通帳間移動」でないものを、
//   件数を確かめてから categories/bulk の1回で分類する（履歴も1つなので「元に戻す」が1回で戻せる）
// - しかも動かしていたのは隠れているカード表示の選択欄で、1件ごとに要求を出していた
// - 表とカードの2通りの表示を持っていた（同じ選択欄が2つずつあり、片方だけ書き換わる）。画面幅によらず選択欄は1つに統一
// - 相手の入金が無い組の表示は消した。判定で組んだものだけを並べるので相手は必ずある（段階4）
// - CSV は取込時の印（is_transfer）で選んでいて、画面に出ている組と食い違っていた。
//   画面と同じ判定・絞り込み・並びで書き出す（services/exports.ts）
//
// 相続人の口座があるとき（口座の名義で「相続人」を選んだとき）は、向き（被相続人 → 相続人 など）の
// 絞り込みと、相続人ごと×暦年の集計表（HeirTransfers.tsx）を出す。集計表は絞り込みに関係なく全件の数字

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, ArrowRight, Check, CheckCheck, Download, Filter, Search, Users, X } from 'lucide-react';
import { ConfirmDialog } from '../../components/Dialog';
import { DownloadButton } from '../../components/DownloadButton';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api, errorMessage } from '../../lib/api';
import { num } from '../../lib/format';
import { TransactionDate } from './txParts';
import type { TransferEndpoint } from '../../../server/lib/aggregate';
import { TRANSFER_CATEGORY, UNCATEGORIZED } from '../../../server/lib/categories';
import { TRANSFER_DIRECTIONS, TRANSFER_DIRECTION_LABEL, type TransferDirection } from '../../../server/lib/holder';
import { HeirTransferTable } from './HeirTransfers';
import { CheckList } from './FilterPanel';
import { CategoryCell, SaveState } from './tableParts';
import type { DashboardSummary, TabData } from './types';

type Props = { dash: DashboardSummary & TabData['transfers']; reload: () => void };
type Pair = TabData['transfers']['transferPairs'][number];

const RELOAD_DELAY_MS = 800;
const FILTER_KEYS = ['keyword', 'transfer_category', 'transfer_category_mode'] as const;
// 向きはチップで切り替えるので、検索フォームの「検索」では消さない
const DIRECTION_KEY = 'transfer_direction';
const PENDING_KEY = 'transfer_pending';

const isPending = (p: Pair) => p.source.category !== TRANSFER_CATEGORY || p.destination.category !== TRANSFER_CATEGORY;

export function TransfersTab({ dash, reload }: Props) {
  const caseId = dash.case.id;
  const categories = dash.options.categories;
  const notice = useNotice();
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  const summary = dash.transferSummary;

  const [pairs, setPairs] = useState<Pair[]>(dash.transferPairs);
  const [lastPairs, setLastPairs] = useState(dash.transferPairs);
  if (lastPairs !== dash.transferPairs) {
    setLastPairs(dash.transferPairs);
    setPairs(dash.transferPairs);
  }

  const [saving, setSaving] = useState<Set<number>>(new Set());
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);

  const pending = useRef(0);
  const reloadTimer = useRef<number | undefined>(undefined);
  const scheduleReload = useCallback(() => {
    window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => pending.current === 0 && reload(), RELOAD_DELAY_MS);
  }, [reload]);
  useEffect(() => () => window.clearTimeout(reloadTimer.current), []);

  const setIn = (setter: typeof setSaving, id: number, on: boolean) =>
    setter((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  // 同じ取引が2つの組に出ることは無いが、組の中の片側だけを書き換える
  const patch = (id: number, category: string) =>
    setPairs((ps) =>
      ps.map((p) =>
        p.source.id === id
          ? { ...p, source: { ...p.source, category } }
          : p.destination.id === id
            ? { ...p, destination: { ...p.destination, category } }
            : p,
      ),
    );

  const saveCategory = async (e: TransferEndpoint, category: string) => {
    if (e.category === category) return;
    const prev = e.category;
    patch(e.id, category);
    setIn(setSaving, e.id, true);
    setIn(setFailed, e.id, false);
    pending.current += 1;
    try {
      await api.post(`/cases/${caseId}/categories/update`, { txId: e.id, category, applyAll: false });
    } catch (err) {
      patch(e.id, prev);
      setIn(setFailed, e.id, true);
      notice.error(`分類を保存できませんでした: ${errorMessage(err)}`);
    } finally {
      setIn(setSaving, e.id, false);
      pending.current -= 1;
      scheduleReload();
    }
  };

  // 表示中の組の両側のうち、まだ「通帳間移動」でないもの
  const toClassify = pairs.flatMap((p) => [p.source, p.destination]).filter((e) => e.category !== TRANSFER_CATEGORY);
  const pairsToClassify = pairs.filter(isPending).length;

  const classifyAll = async () => {
    const updates = Object.fromEntries(toClassify.map((e) => [String(e.id), TRANSFER_CATEGORY]));
    const res = await run('classifyAll', () => api.post<{ message: string }>(`/cases/${caseId}/categories/bulk`, { updates, sourceTab: 'transfers' }));
    setConfirmAll(false);
    if (!res) return;
    notice.success(res.message);
    reload();
  };

  const pendingOnly = params.get(PENDING_KEY) === '1';
  const togglePending = () => {
    const q = new URLSearchParams(params);
    if (pendingOnly) q.delete(PENDING_KEY);
    else q.set(PENDING_KEY, '1');
    setParams(q);
  };
  const filtered =
    pendingOnly ||
    FILTER_KEYS.some((k) => params.getAll(k).some((v) => v && !(k === 'transfer_category_mode' && v === 'include'))) ||
    params.getAll(DIRECTION_KEY).some(Boolean);
  const heirs = dash.heirTransfers;

  const alreadyClassified = toClassify.filter((e) => e.category !== UNCATEGORIZED).length;
  const clearFilters = () => {
    const q = new URLSearchParams(params);
    for (const k of [...FILTER_KEYS, DIRECTION_KEY, PENDING_KEY]) q.delete(k);
    setParams(q);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ArrowLeftRight size={18} className="text-blue-700" aria-hidden="true" />
          資金移動フロー
        </h2>
        <Link to="/settings" className="ml-auto text-sm text-blue-800 underline underline-offset-2">
          検出条件の設定
        </Link>
      </div>

      {heirs && (
        <details className="card p-3">
          <summary className="cursor-pointer text-sm font-semibold">
            <Users size={16} className="mx-1 inline" aria-hidden="true" />
            相続人別・年別の集計（全件）
          </summary>
          <div className="mt-3"><HeirTransferTable summary={heirs} /></div>
        </details>
      )}

      {(filtered || pairs.length > 0) && (
        <div className="card space-y-3 p-3">
          <TransferFilter categories={categories} params={params} setParams={setParams} />
          {heirs && <DirectionChips params={params} setParams={setParams} />}
        </div>
      )}

      <section className="card" aria-label="資金移動の一覧">
        {(filtered || pairs.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 p-3 text-sm">
            <div role="status" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
              <strong>{filtered ? '検索結果 ' : '全'}{num(summary.pairCount)}組</strong>
              <span>出金合計 <strong>{num(summary.totalAmount)}円</strong></span>
              {summary.unclassifiedCount > 0 && <span className="text-amber-800">未分類を含む {num(summary.unclassifiedCount)}組</span>}
            </div>
            {filtered && <button type="button" className="text-blue-800 underline underline-offset-2" onClick={clearFilters}>すべて解除</button>}
            <SaveState saving={saving.size} failed={failed.size} />
          </div>
        )}
        {pairs.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <h3 className="font-semibold">{pendingOnly && summary.pendingCount === 0 ? '未処理の資金移動はありません' : filtered ? '条件に合う資金移動はありません' : '資金移動は検出されませんでした'}</h3>
            <p className="mt-2 text-sm text-slate-600">
              {filtered ? '条件を解除すると、すべての組を表示できます。' : '別の口座への入金と出金を照合します。設定で金額差と日数の許容範囲を確認できます。'}
            </p>
            {!filtered && <Link to="?tab=all" className="btn btn-secondary btn-sm mt-4">取引一覧を確認</Link>}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2">
              <select className="input w-auto py-1 text-sm" aria-label="資金移動の並び順"
                value={params.get('sort')?.replace('amount_in', 'amount_out') || 'date_asc'}
                onChange={(ev) => {
                  const q = new URLSearchParams(params);
                  q.set('sort', ev.target.value);
                  setParams(q);
                }}>
                <option value="date_asc">出金日が古い順</option>
                <option value="date_desc">出金日が新しい順</option>
                <option value="amount_out_desc">出金額が多い順</option>
                <option value="amount_out_asc">出金額が少ない順</option>
              </select>
              {(pendingOnly || summary.pendingCount > 0) && (
                <label className="flex min-h-9 items-center gap-1.5 text-sm" title={`どちらかの側が、まだ「${TRANSFER_CATEGORY}」に分類されていない組`}>
                  <input type="checkbox" checked={pendingOnly} onChange={togglePending} />
                  未処理だけ表示（{num(summary.pendingCount)}組）
                </label>
              )}
              <span className="mr-auto" />
              {toClassify.length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmAll(true)}
                  disabled={busy !== null || saving.size > 0}>
                  <CheckCheck size={14} aria-hidden="true" />
                  {num(toClassify.length)}件を「{TRANSFER_CATEGORY}」に分類
                </button>
              )}
              <DownloadButton path={`/cases/${caseId}/export/csv/transfers`} params={csvParams(params)} title="表示中の組を書き出します">
                <Download size={14} aria-hidden="true" />CSV出力
              </DownloadButton>
            </div>
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {pairs.map((p) => (
                <li key={`${p.source.id}-${p.destination.id}`} className="grid items-center gap-2 p-3 text-sm md:grid-cols-[1fr_auto_1fr] md:gap-4 md:p-4">
                  <Endpoint e={p.source} outgoing referenceDate={dash.case.referenceDate} {...{ categories, saving, failed, saveCategory }} />
                  <div className="flex items-center justify-center gap-1 text-xs md:w-24 md:flex-col">
                    <ArrowRight size={18} className="rotate-90 text-blue-700 md:rotate-0" aria-hidden="true" />
                    {p.amountDiff > 0
                      ? <span className="text-center font-medium text-amber-800">差額 {num(p.amountDiff)}円</span>
                      : <span className="text-slate-600">同額</span>}
                    {isPending(p)
                      ? <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium whitespace-nowrap text-amber-800">未処理</span>
                      : <span className="flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-medium whitespace-nowrap text-emerald-800"><Check size={12} aria-hidden="true" />処理済み</span>}
                  </div>
                  <Endpoint e={p.destination} outgoing={false} referenceDate={dash.case.referenceDate} {...{ categories, saving, failed, saveCategory }} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        onConfirm={classifyAll}
        title={`「${TRANSFER_CATEGORY}」に分類`}
        confirmLabel={`${num(toClassify.length)}件を分類`}
        busy={busy === 'classifyAll'}
      >
        表示中の{num(pairsToClassify)}組について、まだ「{TRANSFER_CATEGORY}」でない{num(toClassify.length)}件の取引を「{TRANSFER_CATEGORY}」に分類します。
        {alreadyClassified > 0 && <span className="mt-2 block font-semibold text-amber-800">このうち{num(alreadyClassified)}件は現在の分類が変更されます。</span>}
        <span className="mt-2 block">あとから「元に戻す」で一度に戻せます。</span>
      </ConfirmDialog>
    </div>
  );
}

// CSV は画面と同じ絞り込み・並びで書き出す
function csvParams(params: URLSearchParams): URLSearchParams {
  const q = new URLSearchParams();
  for (const k of [...FILTER_KEYS, DIRECTION_KEY, PENDING_KEY, 'sort'] as const) for (const v of params.getAll(k)) if (v) q.append(k, v);
  return q;
}

// 向きの絞り込み（複数選べる。何も選ばなければ全部）。相続人の口座があるときだけ出す
function DirectionChips({ params, setParams }: { params: URLSearchParams; setParams: ReturnType<typeof useSearchParams>[1] }) {
  const selected = params.getAll(DIRECTION_KEY).filter((v): v is TransferDirection => (TRANSFER_DIRECTIONS as readonly string[]).includes(v));
  const toggle = (d: TransferDirection) => {
    const q = new URLSearchParams(params);
    q.delete(DIRECTION_KEY);
    const next = selected.includes(d) ? selected.filter((x) => x !== d) : [...selected, d];
    for (const x of TRANSFER_DIRECTIONS) if (next.includes(x)) q.append(DIRECTION_KEY, x);
    setParams(q);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="資金移動の向き">
      <span className="text-xs text-slate-500">向き:</span>
      {TRANSFER_DIRECTIONS.map((d) => {
        const on = selected.includes(d);
        return (
          <button key={d} type="button" className={`btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={on} onClick={() => toggle(d)}>
            {TRANSFER_DIRECTION_LABEL[d]}
          </button>
        );
      })}
      {selected.length > 0 && (
        <button type="button" className="text-xs text-blue-700 underline" onClick={() => { const q = new URLSearchParams(params); q.delete(DIRECTION_KEY); setParams(q); }}>
          向きの絞り込みを外す
        </button>
      )}
    </div>
  );
}

function Endpoint({
  e,
  outgoing,
  referenceDate,
  categories,
  saving,
  failed,
  saveCategory,
}: {
  e: TransferEndpoint;
  outgoing: boolean;
  referenceDate: string | null;
  categories: string[];
  saving: Set<number>;
  failed: Set<number>;
  saveCategory: (e: TransferEndpoint, c: string) => void;
}) {
  const label = outgoing ? '出金元' : '入金先';
  return (
    <div role="group" aria-label={label} className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${outgoing ? 'bg-red-50 text-red-800' : 'bg-blue-50 text-blue-800'}`}>{label}</span>
        <span className="text-sm text-slate-600"><TransactionDate date={e.date} referenceDate={referenceDate} /></span>
        <strong className={`ml-auto text-base tabular-nums ${outgoing ? 'text-red-700' : 'text-blue-700'}`}>{num(e.amount)}円</strong>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 font-medium [overflow-wrap:anywhere]">
        {e.holderRole === 'heir' && <span className="text-amber-800">相続人 {e.holder}</span>}
        <span>{[e.bankName, e.branchName].filter(Boolean).join(' ') || '銀行名なし'}</span>
        <span className="text-slate-600">{e.accountNumber}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-24 flex-1 text-slate-600 [overflow-wrap:anywhere]">{e.description || '摘要なし'}</span>
        <CategoryCell t={e} categories={categories} saving={saving.has(e.id)} failed={failed.has(e.id)} onChange={(c) => saveCategory(e, c)} />
      </div>
    </div>
  );
}

// 摘要のキーワードと分類（出金元・移動先のどちらか）で絞る。条件は URL に持つ
function TransferFilter({
  categories,
  params,
  setParams,
}: {
  categories: string[];
  params: URLSearchParams;
  setParams: ReturnType<typeof useSearchParams>[1];
}) {
  const [keyword, setKeyword] = useState(params.get('keyword') ?? '');
  const [cats, setCats] = useState(params.getAll('transfer_category').filter(Boolean));
  const [mode, setMode] = useState(params.get('transfer_category_mode') === 'exclude' ? 'exclude' : 'include');
  const [expanded, setExpanded] = useState(false);
  const key = JSON.stringify(FILTER_KEYS.map((k) => params.getAll(k)));
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) {
    setLastKey(key);
    setKeyword(params.get('keyword') ?? '');
    setCats(params.getAll('transfer_category').filter(Boolean));
    setMode(params.get('transfer_category_mode') === 'exclude' ? 'exclude' : 'include');
  }
  const applied = params.getAll('transfer_category').filter(Boolean);
  const exclude = params.get('transfer_category_mode') === 'exclude';

  const apply = (next: { keyword: string; cats: string[]; mode: string }) => {
    const q = new URLSearchParams(params);
    for (const k of FILTER_KEYS) q.delete(k);
    if (next.keyword.trim()) q.set('keyword', next.keyword.trim());
    for (const c of next.cats) q.append('transfer_category', c);
    if (next.cats.length && next.mode === 'exclude') q.set('transfer_category_mode', 'exclude');
    setParams(q);
  };
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    apply({ keyword, cats, mode });
    setExpanded(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 basis-48">
        <Search size={14} className="absolute top-1/2 left-2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          className="input pl-7"
          placeholder="出金元・入金先の摘要で検索"
          aria-label="摘要のキーワード"
          value={keyword}
          onChange={(ev) => setKeyword(ev.target.value)}
        />
      </div>
      <button type="submit" className="btn btn-primary btn-sm">検索</button>
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={expanded}
        aria-controls="transfer-categories" onClick={() => {
          if (expanded) {
            setCats(applied);
            setMode(exclude ? 'exclude' : 'include');
          }
          setExpanded(!expanded);
        }}>
        <Filter size={14} aria-hidden="true" />
        {expanded ? '分類を閉じる' : '分類で絞り込み'}
      </button>
      {expanded && (
        <div id="transfer-categories" className="w-full space-y-2 rounded border border-slate-200 p-3">
          <CheckList label="分類（出金元・移動先のどちらか）" items={categories} checked={cats} onChange={setCats} />
          <div className="flex gap-4 text-sm">
            {(
              [
                ['include', '含む'],
                ['exclude', '除外'],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className="flex items-center gap-1">
                <input type="radio" name="transferCategoryMode" value={v} checked={mode === v} onChange={() => setMode(v)} />
                {label}
              </label>
            ))}
          </div>
          <button type="submit" className="btn btn-primary btn-sm w-full">
            適用
          </button>
        </div>
      )}
      {applied.length > 0 && <div className="flex w-full flex-wrap gap-2">{applied.map((c) => (
        <span key={c} className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${exclude ? 'bg-red-50 text-red-800' : 'bg-blue-50 text-blue-800'}`}>
          {exclude ? '除外: ' : ''}
          {c}
          <button
            type="button"
            aria-label={`${c} の絞り込みを外す`}
            onClick={() => apply({ keyword: params.get('keyword') ?? '', cats: applied.filter((x) => x !== c), mode: exclude ? 'exclude' : 'include' })}
          >
            <X size={12} />
          </button>
        </span>
      ))}</div>}
    </form>
  );
}
