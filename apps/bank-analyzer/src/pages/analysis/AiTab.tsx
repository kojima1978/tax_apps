// 分類候補タブ（Django: _tab_ai.html・analysis_tabs.js の AISuggestions）。
// 未分類の取引の摘要を、登録済みのキーワードとあいまいに突き合わせた候補（AI ではない）。
// 摘要ごとのまとめ（既定）と1件ずつの一覧、信頼度の下限、信頼度での一括適用、パターンの管理。
//
// Django 版との違い（直したもの）:
// - 「閾値」のスライダーは URL に値を載せるだけで、計算側が設定の閾値で上書きしていたため、
//   何を選んでも同じ候補が出ていた。「候補に出す下限」として URL（cutoff）からサーバーへ渡す
// - 「95%以上／85%以上を一括適用」は、画面の候補ではなく自動分類の規則を当てていたため、
//   画面に出ていない分類になることがあった。画面と同じ第1候補を当て、件数を先に出す
// - 「却下」で未分類の件数と進み具合が減っていた（取引は未分類のまま）。却下は画面から
//   外すだけで、件数には触らない
// - このタブを開いている間だけ、画面上部の「未分類」「分類候補」の件数が別の数え方に
//   置き換わっていた（server/services/dashboard.ts）

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCheck, CircleCheck, EyeOff, Layers, Lightbulb, List, RotateCcw, SlidersHorizontal, Tags } from 'lucide-react';
import { ConfirmDialog } from '../../components/Dialog';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api } from '../../lib/api';
import { num } from '../../lib/format';
import { TransactionDate } from './txParts';
import { PatternManager, type PatternChange, type PatternSaveResult } from './PatternManager';
import { PatternAddDialog, type PatternApplied, type PatternTarget } from './TxDialogs';
import type { AiGroup, AiSuggestion } from '../../../server/lib/aggregate';
import type { DashboardSummary, TabData } from './types';

type Props = { dash: DashboardSummary & TabData['ai']; reload: () => void };

const HIGH = 95;
const MID = 85;
const SHOWN_LIMIT = 100;
const RELOAD_DELAY_MS = 800;
const CUTOFF_MIN = 50;

type Alt = { category: string; score: number };
// まとめ・1件ずつのどちらの行も、当てる取引と候補で表す
type Row = { key: string; description: string; txIds: number[]; category: string; score: number; alternatives: Alt[] };
type Confirm = { row: Row; category: string };

// 信頼度は小数で届く（22.22…）。表示だけ丸め、判定は元の値で行う
const pct = (score: number) => Math.round(score);
const scoreTone = (score: number) => (score >= HIGH ? 'bg-emerald-500' : score >= MID ? 'bg-blue-500' : 'bg-amber-500');

export function AiTab({ dash, reload }: Props) {
  const caseId = dash.case.id;
  const notice = useNotice();
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  const flat = params.get('view') === 'flat';

  // 当てた取引は読み直すまで先に隠す。却下は件数に触らないので、読み直しても隠したまま
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const [lastData, setLastData] = useState(dash.aiSuggestions);
  if (lastData !== dash.aiSuggestions) {
    setLastData(dash.aiSuggestions);
    setApplied(new Set());
  }
  const hidden = (id: number) => applied.has(id) || dismissed.has(id);

  const [cutoff, setCutoff] = useState(dash.suggestionCutoff);
  const [lastCutoff, setLastCutoff] = useState(dash.suggestionCutoff);
  if (lastCutoff !== dash.suggestionCutoff) {
    setLastCutoff(dash.suggestionCutoff);
    setCutoff(dash.suggestionCutoff);
  }

  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState<number | null>(null);
  const [patternTarget, setPatternTarget] = useState<(PatternTarget & { row: Row }) | null>(null);

  const pending = useRef(0);
  const reloadTimer = useRef<number | undefined>(undefined);
  const scheduleReload = useCallback(() => {
    window.clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => pending.current === 0 && reload(), RELOAD_DELAY_MS);
  }, [reload]);
  useEffect(() => () => window.clearTimeout(reloadTimer.current), []);

  const byTx = useMemo(() => new Map(dash.aiSuggestions.map((s) => [s.txId, s])), [dash.aiSuggestions]);

  // まとめの行（隠した取引を除き、件数と合計を数え直す）
  const groups = useMemo(
    () =>
      dash.aiGroups
        .map((g) => {
          const txIds = g.txIds.filter((id) => !hidden(id));
          const txs = txIds.map((id) => byTx.get(id)).filter((s): s is AiSuggestion => s !== undefined);
          return { ...g, txIds, count: txIds.length, totalOut: txs.reduce((n, s) => n + s.amountOut, 0), totalIn: txs.reduce((n, s) => n + s.amountIn, 0), txs };
        })
        .filter((g) => g.count > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dash.aiGroups, byTx, applied, dismissed],
  );
  const rows = useMemo(() => dash.aiSuggestions.filter((s) => !hidden(s.txId)), [dash.aiSuggestions, applied, dismissed]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownCount = groups.reduce((n, g) => n + g.count, 0);

  const groupRow = (g: AiGroup): Row => ({
    key: `${g.description}\u0000${g.suggestedCategory}`,
    description: g.description,
    txIds: g.txIds,
    category: g.suggestedCategory,
    score: g.score,
    alternatives: g.alternativeSuggestions,
  });
  const txRow = (s: AiSuggestion): Row => ({
    key: String(s.txId),
    description: s.description,
    txIds: [s.txId],
    category: s.suggestedCategory,
    score: s.score,
    alternatives: s.alternativeSuggestions,
  });

  const hide = (setter: typeof setApplied, ids: Iterable<number>) =>
    setter((s) => {
      const n = new Set(s);
      for (const id of ids) n.add(id);
      return n;
    });

  // ---- 当てる ----

  const applyRow = async (row: Row, category: string) => {
    setConfirm(null);
    pending.current += 1;
    try {
      const res = await run(`apply:${row.key}`, () =>
        row.txIds.length === 1
          ? api.post<{ count: number }>(`/cases/${caseId}/classify/suggestion`, { txId: row.txIds[0], category })
          : api.post<{ count: number }>(`/cases/${caseId}/categories/bulk`, {
              updates: Object.fromEntries(row.txIds.map((id) => [String(id), category])),
              sourceTab: 'ai',
            }),
      );
      if (!res) return;
      hide(setApplied, row.txIds);
      notice.success(row.txIds.length === 1 ? `「${category}」に分類しました` : `「${row.description}」${num(res.count)}件を「${category}」に分類しました`);
    } finally {
      pending.current -= 1;
      scheduleReload();
    }
  };

  // 第1候補で95%以上ならそのまま、それ以外（下位の候補を選んだときも）は確かめてから
  const askApply = (row: Row, category: string) => {
    if (category === row.category && row.score >= HIGH) void applyRow(row, category);
    else setConfirm({ row, category });
  };

  const applyBulk = async () => {
    const minScore = bulkConfirm;
    setBulkConfirm(null);
    if (minScore === null) return;
    const res = await run('bulk', () => api.post<{ count: number; message: string }>(`/cases/${caseId}/classify/bulk-suggestions`, { minScore }));
    if (!res) return;
    notice.success(res.message);
    reload();
  };

  const onPatternApplied = (res: PatternApplied) => {
    // サーバーが当てた取引をそのまま隠す（照合の規則はサーバーにだけ置く）
    hide(setApplied, res.txIds);
    scheduleReload();
  };

  const dismiss = (row: Row) => {
    hide(setDismissed, row.txIds);
    notice.success(`${row.txIds.length > 1 ? `${num(row.txIds.length)}件の` : ''}候補を一覧から外しました（取引は未分類のままです。画面を開き直すと戻ります）`);
  };

  // ---- 表示の切り替え・下限 ----

  const setParam = (key: string, value: string | null) => {
    const q = new URLSearchParams(params);
    if (value === null) q.delete(key);
    else q.set(key, value);
    setParams(q);
  };
  const applyCutoff = (v: number) => setParam('cutoff', v === dash.defaultCutoff ? null : String(v));

  const savePatterns = (changes: PatternChange[]) => api.post<PatternSaveResult>(`/cases/${caseId}/patterns/bulk`, { changes });

  const actions = (row: Row) => ({
    busy: busy === `apply:${row.key}`,
    disabled: busy !== null,
    onApply: (category: string) => askApply(row, category),
    onPattern: () =>
      setPatternTarget({
        description: row.description,
        category: row.category,
        apply: true,
        scope: 'case',
        note: `この摘要の候補: ${num(row.txIds.length)}件。キーワードを含むこの案件の未分類はすべて分類されます。`,
        row,
      }),
    onDismiss: () => dismiss(row),
  });

  // 下限を下げれば出る候補。いちばん高い点まで下げる先を出す（それより下は似ていないものが増える）
  const hiddenBest = dash.hiddenScores[0];
  const reveal = hiddenBest === undefined ? null : { cutoff: Math.floor(hiddenBest), count: dash.hiddenScores.filter((n) => n >= Math.floor(hiddenBest)).length };

  const bulk95 = dash.bulkCounts[String(HIGH)] ?? 0;
  const bulk85 = dash.bulkCounts[String(MID)] ?? 0;

  return (
    <div className="space-y-3">
      {dash.targetCount === 0 ? (
        <section className="card flex flex-col items-center gap-2 px-4 py-12 text-center" role="status">
          <CircleCheck size={40} className="text-emerald-600" aria-hidden="true" />
          <p className="text-lg font-semibold">{dash.unclassifiedCount ? '分類候補の対象はありません' : 'すべての取引が分類されています'}</p>
          <p className="text-sm text-slate-600">候補を出す未分類の取引はありません{dash.flaggedCount > 0 ? '（付箋付きの取引は対象外です）' : ''}。</p>
        </section>
      ) : (
        <>
          <section className="card p-3 text-sm" aria-label="分類候補の概要">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Lightbulb size={18} className="text-blue-700" aria-hidden="true" />
                分類候補
              </h2>
              <span className="text-slate-600">未分類{num(dash.targetCount)}件の摘要を登録キーワードと照合（付箋付きは除外）</span>
              <Link to={`/cases/${caseId}/classify`} className="text-blue-800 hover:underline sm:ml-auto">
                自動分類のプレビュー
              </Link>
            </div>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              <details className="rounded-md border border-slate-200">
                <summary className="cursor-pointer px-3 py-2 font-medium">
                  表示条件 ｜ 信頼度{dash.suggestionCutoff}%以上
                </summary>
                <form
                  className="flex flex-wrap items-center gap-2 border-t border-slate-100 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    applyCutoff(cutoff);
                  }}
                >
                  <SlidersHorizontal size={14} className="text-slate-500" aria-hidden="true" />
                  <label htmlFor="aiCutoff">信頼度の下限</label>
                  <input
                    id="aiCutoff"
                    type="range"
                    min={Math.min(CUTOFF_MIN, dash.defaultCutoff, dash.suggestionCutoff)}
                    max={100}
                    step={1}
                    value={cutoff}
                    onChange={(e) => setCutoff(Number(e.target.value))}
                    className="min-w-20 flex-1 accent-blue-700"
                    aria-valuetext={`${cutoff}%`}
                  />
                  <output htmlFor="aiCutoff" className="w-10 tabular-nums">
                    {cutoff}%
                  </output>
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={cutoff === dash.suggestionCutoff}>
                    絞り込む
                  </button>
                  {dash.suggestionCutoff !== dash.defaultCutoff && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyCutoff(dash.defaultCutoff)}>
                      <RotateCcw size={14} />
                      既定（{dash.defaultCutoff}%）に戻す
                    </button>
                  )}
                </form>
              </details>
              <details className="rounded-md border border-slate-200">
                <summary className="cursor-pointer px-3 py-2 font-medium">一括適用の対象を確認</summary>
                <div className="space-y-2 border-t border-slate-100 p-3">
                  <p className="text-slate-700">付箋のない未分類取引から、第1候補の信頼度で選びます。表示条件にかかわらず、見送った候補も含みます。</p>
                  <div className="flex flex-wrap gap-2">
                    {([HIGH, MID] as const).map((score) => {
                      const count = score === HIGH ? bulk95 : bulk85;
                      return (
                        <button key={score} type="button" className="btn btn-secondary btn-sm"
                          disabled={busy !== null || count === 0 || applied.size > 0} onClick={() => setBulkConfirm(score)}>
                          <CheckCheck size={14} />{score}%以上（{num(count)}件）
                        </button>
                      );
                    })}
                  </div>
                </div>
              </details>
            </div>
          </section>

          <section className="card" aria-label="分類候補の一覧">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
              <span role="status" className="mr-auto font-semibold tabular-nums">
                {flat ? `${num(rows.length)}件` : `${num(groups.length)}組・${num(shownCount)}件`}
              </span>
              <div className="flex rounded-md border border-slate-300" role="group" aria-label="表示の切り替え">
                {(
                  [
                    [true, '1件ずつ', List],
                    [false, '摘要ごと', Layers],
                  ] as const
                ).map(([f, label, Icon]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={flat === f}
                    className={`flex items-center gap-1 px-3 py-2 text-sm first:rounded-l-md last:rounded-r-md ${flat === f ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
                    onClick={() => setParam('view', f ? 'flat' : null)}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="border-b border-slate-100 px-3 py-2 text-xs text-slate-600">
              「分類＋登録」はキーワードを登録して一致する取引も分類します。「見送る」は未分類のまま一時的に隠します。
            </p>
            {dash.targetCount > SHOWN_LIMIT && (
              <p className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                未分類 {num(dash.targetCount)}件のうち、新しい{SHOWN_LIMIT}件から候補を出しています。分類すると次の分が出ます。
              </p>
            )}
            {(flat ? rows.length : groups.length) === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-600" role="status">
                <p className="font-semibold">{dismissed.size ? '表示中の候補はありません' : `信頼度${dash.suggestionCutoff}%以上の候補はありません`}</p>
                {dismissed.size ? <p className="mt-1">見送った候補は「すべて戻す」で再表示できます。</p> : reveal ? (
                  <>
                    <p className="mt-1 text-xs">
                      下限未満に{num(dash.hiddenScores.length)}件あります（最高 {pct(hiddenBest ?? 0)}%）。信頼度が低いので、分類は1件ずつ確かめてください。
                    </p>
                    <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => applyCutoff(reveal.cutoff)}>
                      <SlidersHorizontal size={14} />
                      下限を{reveal.cutoff}%にして{num(reveal.count)}件を表示
                    </button>
                  </>
                ) : (
                  <p className="mt-1 text-xs">登録済みのキーワードに似た摘要がありません。下のパターンにキーワードを登録すると候補が出ます。</p>
                )}
              </div>
            ) : (
              <div className="relative overflow-x-auto">
                {/* 狭い画面では1件を2段（摘要と金額／候補と操作）に折る。段の境目は ROW の after、2段目は order-2 */}
                <table className="table-base max-xl:block max-xl:[&_tbody]:block max-xl:[&_td]:border-0 max-xl:[&_td]:py-0.5">
                  <thead className="max-xl:sr-only">
                    <tr>
                      {flat && <th className="w-32">日付</th>}
                      <th className="min-w-40">摘要</th>
                      {!flat && <th className="w-16 text-right">件数</th>}
                      <th className="w-28 text-right">{flat ? '出金' : '出金合計'}</th>
                      <th className="w-28 text-right">{flat ? '入金' : '入金合計'}</th>
                      <th className="min-w-36">分類候補</th>
                      <th className="w-32">信頼度</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {flat
                      ? rows.map((s) => {
                          const row = txRow(s);
                          return (
                            <tr key={row.key} className={ROW}>
                              <td className="max-sm:-order-2">
                                <TransactionDate date={s.date} referenceDate={dash.case.referenceDate} />
                              </td>
                              <td className="max-w-80 max-xl:max-w-none max-xl:min-w-0 max-xl:flex-1 max-sm:basis-full">
                                <span className="block [overflow-wrap:anywhere]" title={s.description}>
                                  {s.description}
                                </span>
                              </td>
                              <td className={`${amountTone(s.amountOut)} text-red-700`}><span className="mr-1 text-xs xl:hidden">出金</span>{s.amountOut > 0 ? num(s.amountOut) : '－'}</td>
                              <td className={`${amountTone(s.amountIn)} text-blue-700`}><span className="mr-1 text-xs xl:hidden">入金</span>{s.amountIn > 0 ? num(s.amountIn) : '－'}</td>
                              <SuggestionCells row={row} {...actions(row)} />
                            </tr>
                          );
                        })
                      : groups.map((g) => {
                          const row = groupRow(g);
                          return (
                            <tr key={row.key} className={ROW}>
                              <td className="max-w-96 max-xl:flex max-xl:max-w-none max-xl:min-w-0 max-xl:flex-1 max-xl:flex-wrap max-xl:items-baseline max-xl:gap-x-3 max-sm:basis-full">
                                <span className="block [overflow-wrap:anywhere] font-medium" title={g.description}>
                                  {g.description}
                                </span>
                                <details className="text-xs open:basis-full">
                                  <summary className="cursor-pointer py-1 text-blue-800">対象の取引を見る</summary>
                                  <ul className="mt-1 space-y-0.5 text-slate-600">
                                    {g.txs.map((s) => (
                                      <li key={s.txId} className="tabular-nums">
                                        <TransactionDate date={s.date} referenceDate={dash.case.referenceDate} empty="日付なし" />
                                        ・{s.amountOut > 0 ? `出金 ${num(s.amountOut)}円` : `入金 ${num(s.amountIn)}円`}
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              </td>
                              <td className="text-right whitespace-nowrap tabular-nums max-sm:-order-2">{num(g.count)}件</td>
                              <td className={`${amountTone(g.totalOut)} text-red-700`}><span className="mr-1 text-xs xl:hidden">出金</span>{g.totalOut > 0 ? num(g.totalOut) : '－'}</td>
                              <td className={`${amountTone(g.totalIn)} text-blue-700`}><span className="mr-1 text-xs xl:hidden">入金</span>{g.totalIn > 0 ? num(g.totalIn) : '－'}</td>
                              <SuggestionCells row={row} {...actions(row)} />
                            </tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            )}
            {dismissed.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-2 text-sm text-slate-600">
                <EyeOff size={14} aria-hidden="true" />
                {num(dismissed.size)}件の候補を一覧から外しています（未分類のまま）
                <button type="button" className="text-blue-700 underline" onClick={() => setDismissed(new Set())}>
                  すべて戻す
                </button>
              </div>
            )}
          </section>
        </>
      )}

      <details className="card" open={dash.globalPatterns.length + dash.casePatterns.length === 0 || undefined}>
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-semibold">
          <Tags size={16} className="text-slate-500" aria-hidden="true" />
          分類パターンの管理

        </summary>
        <div className="border-t border-slate-200 p-4">
          <PatternManager
            globalPatterns={dash.globalPatterns}
            casePatterns={dash.casePatterns}
            categories={dash.options.categories}
            save={savePatterns}
            onSaved={reload}
          />
        </div>
      </details>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && void applyRow(confirm.row, confirm.category)}
        title="候補の適用"
        confirmLabel={`${num(confirm?.row.txIds.length ?? 0)}件を分類`}
      >
        {confirm && (
          <>
            摘要「{confirm.row.description}」の{num(confirm.row.txIds.length)}件を「{confirm.category}」に分類します。
            {confirm.category === confirm.row.category && <span className="mt-1 block text-xs text-slate-500">信頼度は{pct(confirm.row.score)}%です。</span>}
          </>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={bulkConfirm !== null}
        onClose={() => setBulkConfirm(null)}
        onConfirm={applyBulk}
        title="候補の一括適用"
        confirmLabel={`${num(bulkConfirm === HIGH ? bulk95 : bulk85)}件を分類`}
        busy={busy === 'bulk'}
      >
        信頼度{bulkConfirm}%以上の候補{num(bulkConfirm === HIGH ? bulk95 : bulk85)}件を、それぞれの第1候補の分類にします。
        <span className="mt-1 block text-xs text-slate-500">
          表示の下限や一覧から外した候補に関わらず、未分類（付箋付きを除く）の全件が対象です。上の「直前の分類変更」から元に戻せます。
        </span>
      </ConfirmDialog>
      <PatternAddDialog caseId={caseId} target={patternTarget} onClose={() => setPatternTarget(null)} onApplied={onPatternApplied} />
    </div>
  );
}

const ROW =
  "max-xl:flex max-xl:flex-wrap max-xl:items-center max-xl:border-b max-xl:border-slate-200 max-xl:py-1.5 max-xl:after:order-1 max-xl:after:basis-full max-xl:after:content-['']";

// 金額のセル。見出しの出ない狭い画面では、0 の欄（「－」）は場所を取るだけなので出さない
const amountTone = (amount: number) =>
  `text-right whitespace-nowrap tabular-nums max-sm:-order-1 max-sm:ml-auto ${amount > 0 ? '' : 'max-xl:hidden'}`;

// 候補・信頼度・操作の3列（まとめと1件ずつで共通）
function SuggestionCells({
  row,
  busy,
  disabled,
  onApply,
  onPattern,
  onDismiss,
}: {
  row: Row;
  busy: boolean;
  disabled: boolean;
  onApply: (category: string) => void;
  onPattern: () => void;
  onDismiss: () => void;
}) {
  return (
    <>
      <td className="max-xl:order-2 max-xl:flex max-xl:min-w-0 max-xl:flex-1 max-xl:flex-wrap max-xl:items-center max-xl:gap-x-2">
        <span className="text-xs text-slate-500 xl:hidden">候補</span>
        <strong className="text-sm">{row.category}</strong>
        {row.alternatives.length > 0 && (
          <div className="mt-0.5 flex flex-wrap gap-1" aria-label="ほかの候補">
            {row.alternatives.map((a) => (
              <button
                key={a.category}
                type="button"
                className="rounded-full border border-slate-300 px-1.5 text-[11px] text-slate-600 hover:bg-slate-50"
                title={`「${a.category}」に分類（${pct(a.score)}%）`}
                disabled={disabled}
                onClick={() => onApply(a.category)}
              >
                {a.category} <span className="tabular-nums">{pct(a.score)}%</span>
              </button>
            ))}
          </div>
        )}
      </td>
      <td className="max-xl:order-2">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <div
            className="h-1.5 w-16 max-sm:hidden overflow-hidden rounded-full bg-slate-200"
            role="meter"
            aria-label="信頼度"
            aria-valuenow={pct(row.score)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={`h-full ${scoreTone(row.score)}`} style={{ width: `${row.score}%` }} />
          </div>
          <span className="text-xs tabular-nums"><span className="xl:hidden">信頼度 </span>{pct(row.score)}%</span>
        </div>
      </td>
      <td className="max-xl:order-2 max-sm:basis-full">
        <div className="flex flex-wrap items-center gap-1 xl:flex-nowrap [&_.btn]:whitespace-nowrap">
          <button type="button" className="btn btn-primary btn-sm" disabled={disabled} aria-busy={busy} onClick={() => onApply(row.category)}>
            {num(row.txIds.length)}件を分類
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={onPattern} title="キーワードを登録して、含むものをまとめて分類">
            <Tags size={14} />
            分類＋登録
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={onDismiss} aria-label={`「${row.description}」の候補を見送る`} title="一覧から一時的に外す（未分類のまま。画面を開き直すと戻ります）">
            <EyeOff size={14} aria-hidden="true" />
            見送る
          </button>
        </div>
      </td>
    </>
  );
}
