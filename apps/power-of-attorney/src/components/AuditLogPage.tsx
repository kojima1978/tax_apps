import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, RefreshCw, Search } from 'lucide-react';
import { auditSearchText, buildDiff, diffExcerpt, diffSummary, formatPath, formatValue, matchesAuditSearch, textChange, type DiffRow } from '@/utils/powerOfAttorney/auditDiff';
import { warekiFromIsoDate } from '@/utils/powerOfAttorney/wareki';

type AuditAction = 'create' | 'update' | 'delete' | 'reorder' | 'publish' | 'restore';
type AuditTargetType = 'poa_matter' | 'poa_principal' | 'poa_deceased' | 'financial_institution';

type AuditLog = {
  id: number;
  targetType: AuditTargetType;
  targetId: string;
  targetName: string;
  action: AuditAction;
  actor: string;
  before: unknown;
  after: unknown;
  createdAt: string;
};

const API_BASE = '/power-of-attorney/api/audit-logs';
// サーバーは新しい順に500件までしか返さない（server/routes/auditLogs.ts）
const SERVER_LIMIT = 500;

const ACTION_LABELS: Record<AuditAction, string> = {
  create: '追加',
  update: '編集',
  delete: '無効化',
  reorder: '並び替え',
  publish: '公開',
  restore: '復元',
};

const TARGET_LABELS: Record<AuditTargetType, string> = {
  poa_matter: '委任事項',
  poa_principal: '委任者',
  poa_deceased: '被相続人',
  financial_institution: '金融機関手続き',
};

// 委任事項は無効化ではなく本当に消す。委任者・被相続人はゴミ箱へ移す
const actionLabel = (log: AuditLog): string => {
  if (log.action !== 'delete') return ACTION_LABELS[log.action];
  if (log.targetType === 'poa_matter') return '削除';
  if (log.targetType === 'poa_principal' || log.targetType === 'poa_deceased') return 'ゴミ箱へ';
  return ACTION_LABELS.delete;
};

const ACTION_STYLES: Record<AuditAction, string> = {
  create: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  update: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  delete: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  reorder: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
  publish: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  restore: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200',
};

const SELECT = 'min-h-11 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';

const toDate = (utc: string) => new Date(`${utc.replace(' ', 'T')}Z`);
const dayKey = (utc: string) => toDate(utc).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
// 例：令和8年11月26日（木）。西暦は見出しの中で薄く添える
const dayLabel = (utc: string) => {
  const iso = dayKey(utc);
  const weekday = toDate(utc).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', weekday: 'short' });
  return `${warekiFromIsoDate(iso) || iso}（${weekday}）`;
};
const timeLabel = (utc: string) => toDate(utc).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' });

/** 変更前と変更後。長い文は変わった部分に印を付ける */
function DiffValues({ row }: { row: DiffRow }) {
  const change = textChange(row.before, row.after);
  const before = change
    ? <>{change.prefix}{change.removed && <del className="rounded bg-red-100 px-0.5 text-red-800 dark:bg-red-950 dark:text-red-200">{change.removed}</del>}{change.suffix}</>
    : formatValue(row.before);
  const after = change
    ? <>{change.prefix}{change.added && <ins className="rounded bg-emerald-100 px-0.5 font-semibold text-emerald-900 no-underline dark:bg-emerald-950 dark:text-emerald-200">{change.added}</ins>}{change.suffix}</>
    : formatValue(row.after);
  // 並びだけ変わった行は中身が同じなので、文を1つだけ見せる
  if (row.movedFrom !== undefined) return <dd className="whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-300">{formatValue(row.after)}</dd>;
  // 追加・削除の行は片側しか無いので、1列で見せる
  if (row.before === undefined) return <dd className="whitespace-pre-wrap break-words text-sm">{after}</dd>;
  if (row.after === undefined) return <dd className="whitespace-pre-wrap break-words text-sm text-slate-600 line-through dark:text-slate-400">{before}</dd>;
  return (
    <dd className="grid gap-2 text-sm sm:grid-cols-2">
      <div className="whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"><span className="mb-0.5 block text-xs font-semibold text-slate-500">変更前</span>{before}</div>
      <div className="whitespace-pre-wrap break-words rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 dark:border-emerald-900 dark:bg-slate-900"><span className="mb-0.5 block text-xs font-semibold text-emerald-700 dark:text-emerald-300">変更後</span>{after}</div>
    </dd>
  );
}

export const AuditLogPage = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [targetFilter, setTargetFilter] = useState<'all' | AuditTargetType>('all');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const latestLoad = useRef(0);

  // 絞り込みを続けて変えると応答の順が前後しうるので、最後に出した読み込みの結果だけを使う
  const load = useCallback(async () => {
    const ticket = ++latestLoad.current;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (targetFilter !== 'all') params.set('targetType', targetFilter);
      if (actionFilter !== 'all') params.set('action', actionFilter);
      const response = await fetch(`${API_BASE}?${params}`);
      if (!response.ok) throw new Error('操作履歴を読み込めませんでした');
      const loaded = await response.json() as AuditLog[];
      if (ticket === latestLoad.current) setLogs(loaded);
    } catch (reason) {
      if (ticket === latestLoad.current) setError(reason instanceof Error ? reason.message : '操作履歴を読み込めませんでした');
    } finally {
      if (ticket === latestLoad.current) setLoading(false);
    }
  }, [actionFilter, targetFilter]);

  useEffect(() => { void load(); }, [load]);

  // 行ごとの変更項目数と「どこが変わったか」の要約。検索は要約で省いた分も含めた全項目の場所と文面で引く
  // （委任事項は名前が全部「委任事項」なので、「8件目」「貸金庫」などで探せるように）。追加・復元の委任者などは
  // 全項目が並ぶだけなので要約を出さない
  const digests = useMemo(() => new Map(logs.map((log) => {
    const rows = buildDiff(log.before, log.after);
    const summarize = log.action === 'update' || log.action === 'reorder' || log.targetType === 'poa_matter';
    return [log.id, {
      count: rows.length,
      summary: summarize ? diffSummary(rows) : '',
      excerpt: summarize ? diffExcerpt(rows) : '',
      text: auditSearchText([log.targetName, TARGET_LABELS[log.targetType], actionLabel(log), log.actor], rows),
    }];
  })), [logs]);
  const keyword = query.trim();
  // 対象・操作はサーバーでも絞るが、読み直しの間や失敗したときに条件外の行を見せないよう画面でも絞る
  const visible = useMemo(() => logs.filter((log) => (targetFilter === 'all' || log.targetType === targetFilter)
    && (actionFilter === 'all' || log.action === actionFilter)
    && (!keyword || matchesAuditSearch(digests.get(log.id)?.text ?? '', keyword))), [logs, targetFilter, actionFilter, keyword, digests]);
  // 同じ日の操作を1つの見出しの下へまとめる（API は新しい順）
  const days = useMemo(() => {
    const groups: { key: string; label: string; logs: AuditLog[] }[] = [];
    for (const log of visible) {
      const key = dayKey(log.createdAt);
      const last = groups.at(-1);
      if (last?.key === key) last.logs.push(log);
      else groups.push({ key, label: dayLabel(log.createdAt), logs: [log] });
    }
    return groups;
  }, [visible]);

  const filtering = targetFilter !== 'all' || actionFilter !== 'all' || keyword !== '';
  const clearFilters = () => { setTargetFilter('all'); setActionFilter('all'); setQuery(''); };
  const toggle = (id: number) => setExpandedIds((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allExpanded = visible.length > 0 && visible.every((log) => expandedIds.has(log.id));
  const toggleAll = () => setExpandedIds(allExpanded ? new Set() : new Set(visible.map((log) => log.id)));
  // 下の「この変更を閉じる」は押すと消えるので、フォーカスがページの先頭へ飛んでいた。見出しの行へ戻して画面にも入れる
  // （見出しの行は閉じても残り、位置も変わらないので、閉じる前に移してよい）
  const closeFromBottom = (id: number) => {
    const row = document.querySelector<HTMLButtonElement>(`[aria-controls="audit-diff-${id}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
    toggle(id);
  };

  return (
    <section aria-label="変更履歴一覧" className="poa-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold">変更履歴一覧</h2>
          <button type="button" onClick={() => void load()} disabled={loading} aria-label="履歴を読み直す" title="履歴を読み直す" className="poa-secondary inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg disabled:opacity-50"><RefreshCw size={15} aria-hidden="true" /></button>
        </div>
        {/* 狭い画面では検索を1行、絞り込み2つを横並びにする（縦に3段積むと一覧が画面の外へ押し出される）。検索の最小幅 280px は案内文が切れない幅（250px では末尾が欠けた） */}
        <div className="no-print grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-[minmax(280px,1fr)_auto_auto]">
          <label className="relative col-span-2 block sm:col-span-1">
            <span className="sr-only">名前・操作者・変更箇所・文面で検索</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="名前・操作者・文面などで検索" className={`${SELECT} w-full cursor-text pl-9`} />
          </label>
          <select aria-label="対象で絞る" value={targetFilter} onChange={(event) => setTargetFilter(event.target.value as typeof targetFilter)} className={`${SELECT} min-w-0`}>
            <option value="all">すべての対象</option>{Object.entries(TARGET_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="操作で絞る" value={actionFilter} onChange={(event) => setActionFilter(event.target.value as typeof actionFilter)} className={`${SELECT} min-w-0`}>
            <option value="all">すべての操作</option>{Object.entries(ACTION_LABELS).map(([value, label]) => <option key={value} value={value}>{value === 'delete' ? `${label}・削除` : label}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        <p role="status" className="tabular-nums">{loading ? '読み込み中…' : keyword ? `${visible.length}件 / ${logs.length}件` : `${visible.length}件`}</p>
        {!loading && logs.length >= SERVER_LIMIT && <p>新しい順に{SERVER_LIMIT}件まで表示しています。古い履歴は対象・操作で絞ると出ます。</p>}
        {filtering && visible.length > 0 && <button type="button" onClick={clearFilters} className="no-print min-h-8 cursor-pointer text-emerald-800 underline dark:text-emerald-300">条件をクリア</button>}
        {visible.length > 1 && <button type="button" onClick={toggleAll} className="no-print ml-auto min-h-8 cursor-pointer text-emerald-800 underline dark:text-emerald-300">{allExpanded ? 'すべて閉じる' : 'すべて開く'}</button>}
      </div>

      {error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">{error} <button type="button" className="min-h-11 cursor-pointer px-1 underline" onClick={() => void load()}>読み直す</button></p> : null}

      {loading && visible.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">読み込み中…</p> : !error && visible.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">
          <p>{filtering ? '条件に合う操作履歴はありません。' : '操作履歴はまだありません。委任者・被相続人・委任事項・金融機関を変更すると、ここに記録されます。'}</p>
          {filtering && <button type="button" onClick={clearFilters} className="poa-secondary poa-next mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-lg px-4 font-semibold">条件をクリア</button>}
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {days.map((day) => (
            <section key={day.key} aria-label={day.label}>
              <h3 className="mb-2 text-xs font-bold text-slate-600 dark:text-slate-300">{day.label}<span className="ml-1.5 font-normal tabular-nums">{day.key.replaceAll('-', '/')}</span><span className="ml-2 font-normal tabular-nums">{day.logs.length}件</span></h3>
              <ol className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                {day.logs.map((log) => {
                  const expanded = expandedIds.has(log.id);
                  const diff = expanded ? buildDiff(log.before, log.after) : [];
                  const { count = 0, summary = '', excerpt = '' } = digests.get(log.id) ?? {};
                  const panelId = `audit-diff-${log.id}`;
                  return (
                    <li key={log.id}>
                      <button type="button" onClick={() => toggle(log.id)} aria-expanded={expanded} aria-controls={panelId} className="flex w-full cursor-pointer items-start gap-3 px-3 py-2.5 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:hover:bg-slate-800/60">
                        {/* 狭い画面では時刻の列をやめて印の行の先頭へ（列の幅の分だけ操作者の行が3行に折れていた） */}
                        <span className="mt-0.5 hidden w-11 shrink-0 text-xs tabular-nums text-slate-500 sm:block dark:text-slate-400">{timeLabel(log.createdAt)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs tabular-nums text-slate-500 sm:hidden dark:text-slate-400">{timeLabel(log.createdAt)}</span>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ACTION_STYLES[log.action]}`}>{actionLabel(log)}</span>
                            {/* 委任事項は名前も「委任事項」なので、対象の印を重ねて出さない */}
                            {log.targetName !== TARGET_LABELS[log.targetType] && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">{TARGET_LABELS[log.targetType]}</span>}
                            <strong className="break-words text-sm">{log.targetName}</strong>
                          </span>
                          {summary && <span className="mt-1 block break-words text-xs text-slate-700 dark:text-slate-300">変更箇所: {summary}</span>}
                          {/* 開くと下に全文が出るので、抜き書きは閉じている間だけ */}
                          {excerpt && !expanded && <span className="mt-0.5 block break-words text-xs text-slate-700 dark:text-slate-300">{excerpt}{count > 1 && ' ほか'}</span>}
                          <span className="mt-1 block break-words text-xs text-slate-500 dark:text-slate-400">操作者: {log.actor}</span>
                        </span>
                        <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs tabular-nums text-slate-500">
                          {count > 0 && <span>{count}項目</span>}
                          {expanded ? <ChevronDown className="no-print h-4 w-4" aria-hidden="true" /> : <ChevronRight className="no-print h-4 w-4" aria-hidden="true" />}
                        </span>
                      </button>
                      {expanded ? (
                        <div id={panelId} className="border-t border-slate-200 bg-slate-50 px-3 py-3 sm:pl-[68px] dark:border-slate-700 dark:bg-slate-950/50">
                          {diff.length === 0 ? <p className="text-sm text-slate-500">比較できる変更項目はありません。</p> : (
                            <dl className="space-y-3">
                              {diff.map((row, index) => (
                                <div key={`${index}:${row.path}`} className="space-y-1">
                                  <dt className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                    {formatPath(row.path)}
                                    {row.movedFrom !== undefined && <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">（{row.movedFrom}件目から移動）</span>}
                                    {row.before === undefined && <span className="ml-2 font-normal text-blue-700 dark:text-blue-300">（追加）</span>}
                                    {row.after === undefined && <span className="ml-2 font-normal text-red-700 dark:text-red-300">（削除）</span>}
                                  </dt>
                                  <DiffValues row={row} />
                                </div>
                              ))}
                            </dl>
                          )}
                          {/* 長い差分を読み終えた位置から閉じられるように、下にも閉じるを置く（見出しの行まで戻らなくて済む） */}
                          {diff.length >= 3 && <button type="button" onClick={() => closeFromBottom(log.id)} className="no-print mt-3 inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm text-slate-600 underline dark:text-slate-300"><ChevronUp size={14} aria-hidden="true" />この変更を閉じる</button>}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </section>
  );
};
