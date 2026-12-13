// データクレンジングタブ（Django: _tab_cleanup.html と analysis_tabs.js の CleanupView・
// analysis_transactions.js のフィールド一括置換）。ID 範囲の削除と復元・値の一括置換・重複の削除。
//
// Django 版との違い（直したもの）:
// - 重複一覧の「全選択」は元の1件まで含めて全部に印を付け、そのまま消すと重複していた取引が
//   1件も残らなかった。「各組の1件目を残して選択」にし、組の全件を選んだまま消そうとすると
//   確認の画面で警告する
// - 一括置換の件数は、摘要なら取引の数、銀行名・支店名・口座番号なら口座の数だった（同じ
//   「N件」表記）。何を数えたかを書く
// - 範囲削除のプレビューは入力のたびに要求を出し、遅れて返った古い応答で上書きされることがあった。
//   最後に出した要求の応答だけを使う
// - 削除の確認は画面で見た件数（expectedCount）をサーバーへ渡し、その間に件数が変わっていたら
//   消さない（段階4）

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CircleCheck, Copy, Eraser, Layers, Replace, RotateCcw, Scissors, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/Dialog';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api, errorMessage } from '../../lib/api';
import { num } from '../../lib/format';
import { TransactionDate } from './txParts';
import type { DashboardSummary, TabData } from './types';

type Props = { dash: DashboardSummary & TabData['cleanup']; reload: () => void };

export function CleanupTab({ dash, reload }: Props) {
  const [params] = useSearchParams();
  const [tool, setTool] = useState(params.has('start_id') || params.has('end_id') ? 'range' : 'duplicates');
  const tools = [
    ['duplicates', '重複の確認', Layers],
    ['replace', '一括置換', Replace],
    ['range', '範囲削除・復元', Scissors],
  ] as const;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="データクレンジングの操作">
        {tools.map(([key, label, Icon]) => (
          <button type="button" key={key} aria-pressed={tool === key} onClick={() => setTool(key)}
            className={`btn flex-1 whitespace-nowrap sm:flex-none ${tool === key ? 'btn-primary' : 'btn-secondary'}`}>
            <Icon size={16} aria-hidden="true" />{label}
          </button>
        ))}
        {tool !== 'range' && dash.latestDeletionBackup && (
          <button type="button" className="text-sm text-blue-800 underline sm:ml-auto" onClick={() => setTool('range')}>
            直前の削除（{num(dash.latestDeletionBackup.transactionCount)}件）を確認
          </button>
        )}
      </div>
      {tool === 'duplicates' && <Duplicates caseInfo={dash.case} rows={dash.duplicateTxs} reload={reload} />}
      {tool === 'replace' && <BulkReplace caseId={dash.case.id} reload={reload} />}
      {tool === 'range' && <RangeDelete caseInfo={dash.case} backup={dash.latestDeletionBackup} reload={reload} />}
    </div>
  );
}

const timeFormat = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });

// ---------------------------------------------------------------------------
// ID 範囲の削除
// ---------------------------------------------------------------------------

type RangePreview = {
  startId: number;
  endId: number;
  count: number;
  sample: { id: number; date: string; description: string; amountOut: number; amountIn: number }[];
};

const PREVIEW_DELAY_MS = 300;
const CONFIRM_WORD = '削除';

function RangeDelete({ caseInfo, backup, reload }: { caseInfo: DashboardSummary['case']; backup: DashboardSummary['latestDeletionBackup']; reload: () => void }) {
  const { id: caseId, referenceDate } = caseInfo;
  const notice = useNotice();
  const { busy, run } = useAction();
  // 取込の結果の「範囲削除を開く」は ?start_id=&end_id= で今回の取込の範囲を入れて開く（消すのは確認の後）
  const [searchParams] = useSearchParams();
  const [startId, setStartId] = useState(() => searchParams.get('start_id') ?? '');
  const [endId, setEndId] = useState(() => searchParams.get('end_id') ?? '');
  const [confirmation, setConfirmation] = useState('');
  const [preview, setPreview] = useState<RangePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const seq = useRef(0);

  const resetPreview = () => {
    seq.current += 1;
    setConfirmation('');
    setPreview(null);
    setPreviewError(null);
  };
  const valid = /^\d+$/.test(startId.trim()) && /^\d+$/.test(endId.trim());
  useEffect(() => {
    const mine = ++seq.current;
    if (!valid) return;
    const timer = window.setTimeout(async () => {
      try {
        const q = new URLSearchParams({ startId: startId.trim(), endId: endId.trim() });
        const res = await api.get<RangePreview>(`/cases/${caseId}/range-delete/preview?${q}`);
        if (mine !== seq.current) return;
        setPreview(res);
        setPreviewError(null);
      } catch (err) {
        if (mine !== seq.current) return;
        setPreview(null);
        setPreviewError(errorMessage(err));
      }
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [caseId, startId, endId, valid]);

  const shown = valid ? preview : null;
  const canDelete = !!shown && shown.count > 0 && confirmation.trim() === CONFIRM_WORD && busy === null;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!shown || !canDelete) return;
    const res = await run('rangeDelete', () =>
      api.post<{ message: string }>(`/cases/${caseId}/range-delete`, {
        startId: shown.startId,
        endId: shown.endId,
        expectedCount: shown.count,
        confirmation: confirmation.trim(),
      }),
    );
    if (!res) return;
    notice.success(res.message);
    setStartId('');
    setEndId('');
    setConfirmation('');
    setPreview(null);
    reload();
  };

  const restore = async () => {
    if (!backup) return;
    const res = await run('restore', () => api.post<{ message: string }>(`/cases/${caseId}/range-delete/restore`, { backupId: backup.id }));
    setConfirmRestore(false);
    if (!res) return;
    notice.success(res.message);
    resetPreview();
    setStartId('');
    setEndId('');
    reload();
  };

  return (
    <section className="card p-4" aria-labelledby="rangeDeleteTitle">
      <h2 id="rangeDeleteTitle" className="mb-1 flex items-center gap-1 font-bold">
        <Scissors size={16} aria-hidden="true" />
        IDの範囲で削除
      </h2>
      <p className="mb-3 text-sm text-slate-600">取引IDを入力すると削除対象を確認できます。復元できるのは直前の範囲削除1回分だけです。</p>

      {backup && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900" role="status">
          <span>
            直前の削除: ID {backup.startId}〜{backup.endId} の{num(backup.transactionCount)}件（{timeFormat.format(new Date(backup.createdAt))}）
          </span>
          <button type="button" className="btn btn-secondary btn-sm ml-auto" onClick={() => setConfirmRestore(true)} disabled={busy !== null}>
            <RotateCcw size={14} aria-hidden="true" />
            復元する
          </button>
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <div className="grid max-w-sm grid-cols-[1fr_auto_1fr] items-end gap-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-slate-600">開始ID</span>
            <input className="input" inputMode="numeric" value={startId} onChange={(e) => { resetPreview(); setStartId(e.target.value); }} aria-label="開始ID" />
          </label>
          <span className="pb-2">〜</span>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-slate-600">終了ID</span>
            <input className="input" inputMode="numeric" value={endId} onChange={(e) => { resetPreview(); setEndId(e.target.value); }} aria-label="終了ID" />
          </label>
        </div>

        {!valid && startId && endId && <p className="text-sm text-red-700">IDは半角数字で入力してください。</p>}
        {valid && !previewError && !shown && <p role="status" className="text-sm text-slate-600">対象を確認中…</p>}
        {valid && previewError && <p className="text-sm text-red-700">{previewError}</p>}
        {shown && (
          <div className="overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 text-sm" aria-live="polite">
            {shown.count === 0 ? (
              <p className="text-slate-600">ID {shown.startId}〜{shown.endId} に取引はありません。</p>
            ) : (
              <>
                <p className="mb-2">
                  ID {shown.startId}〜{shown.endId} の <strong className="text-red-700">{num(shown.count)}件</strong> が削除されます。
                  {shown.count > shown.sample.length && <span className="text-xs text-slate-500">（先頭{shown.sample.length}件を表示）</span>}
                </p>
                <table className="table-base text-xs">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>日付</th>
                      <th>摘要</th>
                      <th className="text-right">出金</th>
                      <th className="text-right">入金</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.sample.map((s) => (
                      <tr key={s.id}>
                        <td className="tabular-nums">{s.id}</td>
                        <td><TransactionDate date={s.date} referenceDate={referenceDate} /></td>
                        <td className="max-w-64 truncate">{s.description || '-'}</td>
                        <td className="text-right tabular-nums">{s.amountOut ? num(s.amountOut) : ''}</td>
                        <td className="text-right tabular-nums">{s.amountIn ? num(s.amountIn) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}

        {shown && shown.count > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="mb-1 block text-xs text-slate-600">確認のため「{CONFIRM_WORD}」と入力</span>
              <input className="input w-40" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} aria-label="確認の入力" />
            </label>
            <button type="submit" className="btn btn-danger btn-sm" disabled={!canDelete}>
              <Trash2 size={14} aria-hidden="true" />
              {num(shown.count)}件を削除
            </button>
          </div>
        )}
      </form>

      <ConfirmDialog
        open={confirmRestore}
        onClose={() => setConfirmRestore(false)}
        onConfirm={restore}
        title="削除した取引を復元"
        confirmLabel="復元する"
        busy={busy === 'restore'}
      >
        {backup && (
          <>
            ID {backup.startId}〜{backup.endId} で削除した{num(backup.transactionCount)}件を元に戻します。同じIDの取引がすでにあるものは戻しません。
          </>
        )}
      </ConfirmDialog>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 値の一括置換
// ---------------------------------------------------------------------------

const FIELDS = [
  ['bankName', '銀行名', '口座'],
  ['branchName', '支店名', '口座'],
  ['accountNumber', '口座番号', '口座'],
  ['description', '摘要', '取引'],
] as const;
type Field = (typeof FIELDS)[number][0];

function BulkReplace({ caseId, reload }: { caseId: number; reload: () => void }) {
  const notice = useNotice();
  const { busy, run } = useAction();
  const [field, setField] = useState<Field | ''>('');
  const [values, setValues] = useState<{ value: string; count: number }[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [oldValue, setOldValue] = useState('');
  const [newValue, setNewValue] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [version, setVersion] = useState(0);
  const newRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!field) return;
    let live = true;
    api
      .get<{ values: { value: string; count: number }[] }>(`/cases/${caseId}/field-values?field=${field}`)
      .then((res) => live && (setValues(res.values), setLoadError(null)))
      .catch((err) => live && (setValues(null), setLoadError(errorMessage(err))));
    return () => {
      live = false;
    };
  }, [caseId, field, version]);

  const meta = FIELDS.find(([f]) => f === field);
  const unit = meta?.[2] ?? '';
  const selected = values?.find((v) => v.value === oldValue);
  const trimmed = newValue.trim();
  const same = !!oldValue && trimmed === oldValue;
  const ready = !!field && !!selected && !!trimmed && !same;

  const changeField = (f: Field | '') => {
    setField(f);
    setValues(null);
    setLoadError(null);
    setOldValue('');
    setNewValue('');
  };

  const copyOld = () => {
    setNewValue(oldValue);
    requestAnimationFrame(() => newRef.current?.select());
  };

  const submit = async () => {
    if (!ready) return;
    const res = await run('replace', () => api.post<{ message: string }>(`/cases/${caseId}/bulk-replace`, { field, oldValue, newValue: trimmed }));
    setConfirm(false);
    if (!res) return;
    notice.success(res.message);
    setOldValue('');
    setNewValue('');
    setVersion((v) => v + 1);
    reload();
  };

  return (
    <section className="card p-4" aria-labelledby="replaceTitle">
      <h2 id="replaceTitle" className="mb-1 flex items-center gap-1 font-bold">
        <Replace size={16} aria-hidden="true" />
        値の一括置換
      </h2>
      <p className="mb-3 text-xs text-slate-500">
        {field === 'accountNumber'
          ? '既存の口座番号に変更すると、2つの口座が1つに統合されます。'
          : '銀行名・支店名・口座番号・摘要の表記をまとめて変更できます。'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) setConfirm(true);
        }}
        className="grid max-w-3xl items-end gap-3 sm:grid-cols-2"
      >
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block text-xs text-slate-600">項目</span>
          <select className="input sm:max-w-64" value={field} onChange={(e) => changeField(e.target.value as Field | '')} aria-label="置換する項目">
            <option value="">変更する項目を選択</option>
            {FIELDS.map(([f, label]) => (
              <option key={f} value={f}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {field && (
          <>
            <label className="min-w-0 text-sm">
              <span className="mb-1 block text-xs text-slate-600">置換前</span>
              <select
                className="input min-w-0"
                value={oldValue}
                onChange={(e) => { setOldValue(e.target.value); setNewValue(''); }}
                disabled={!values || values.length === 0}
                aria-label="置換前の値"
              >
                <option value="">{!field ? '先に項目を選択' : loadError ? '取得できませんでした' : !values ? '読み込み中…' : values.length === 0 ? 'データがありません' : '選択'}</option>
                {values?.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.value}（{unit}{num(v.count)}件）
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-slate-600">置換後</span>
              <input
                ref={newRef}
                className="input min-w-0"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="変更後の値を入力"
                disabled={!oldValue}
                aria-label="置換後の値"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyOld} disabled={!oldValue}>
                <Copy size={14} aria-hidden="true" />置換前の値をコピー
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!ready || busy !== null}>
                変更内容を確認
              </button>
            </div>
          </>
        )}
      </form>
      {loadError && <p className="mt-2 text-sm text-red-700">{loadError}</p>}
      {same && <p className="mt-2 text-sm text-amber-800">置換前と置換後の値が同じです。</p>}
      {ready && meta && (
        <p className="mt-3 rounded-md bg-blue-50 p-3 text-sm text-blue-950 [overflow-wrap:anywhere]">
          {meta[1]}を「<strong>{oldValue}</strong>」から「<strong>{trimmed}</strong>」に置換します（{unit}
          {num(selected.count)}件が対象）。
        </p>
      )}

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={submit} title="値の一括置換" confirmLabel="置換する" busy={busy === 'replace'}>
        {meta && selected && (
          <>
            {meta[1]}「{oldValue}」を「{trimmed}」に置き換えます（{unit}
            {num(selected.count)}件）。{field === 'accountNumber' && '既存の番号なら口座が統合されます。'}この操作は元に戻せません。
          </>
        )}
      </ConfirmDialog>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 重複の削除
// ---------------------------------------------------------------------------

type DupRow = TabData['cleanup']['duplicateTxs'][number];

// サーバーの duplicateTransactions と同じ組の鍵
const dupKey = (t: DupRow) => JSON.stringify([t.date, t.amountOut, t.amountIn, t.description, t.accountId]);

function Duplicates({ caseInfo, rows, reload }: { caseInfo: DashboardSummary['case']; rows: DupRow[]; reload: () => void }) {
  const { id: caseId, referenceDate } = caseInfo;
  const notice = useNotice();
  const { busy, run } = useAction();
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [lastRows, setLastRows] = useState(rows);
  if (lastRows !== rows) {
    setLastRows(rows);
    const ids = new Set(rows.map((r) => r.id));
    setChecked((c) => new Set([...c].filter((id) => ids.has(id))));
  }

  const groups = useMemo(() => {
    const m = new Map<string, DupRow[]>();
    for (const r of rows) {
      const key = dupKey(r);
      const group = m.get(key);
      if (group) group.push(r);
      else m.set(key, [r]);
    }
    return [...m.values()].map((group) => group.sort((a, b) => a.id - b.id));
  }, [rows]);
  // 各組の2件目以降（ID の小さい1件を残す）
  const extras = useMemo(() => groups.flatMap((g) => g.slice(1).map((r) => r.id)), [groups]);
  const wholeGroups = groups.filter((g) => g.every((r) => checked.has(r.id))).length;

  const toggle = (id: number) =>
    setChecked((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const remove = async () => {
    const ids = [...checked];
    const res = await run('deleteDup', () => api.post<{ message: string }>(`/cases/${caseId}/transactions/delete-duplicates`, { ids }));
    setConfirm(false);
    if (!res) return;
    notice.success(res.message);
    setChecked(new Set());
    reload();
  };

  return (
    <section className="card p-4" aria-labelledby="dupTitle">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id="dupTitle" className="flex items-center gap-1 font-bold">
          <Layers size={16} aria-hidden="true" />
          重複候補 {num(groups.length)}組・{num(rows.length)}件
        </h2>
        {rows.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setChecked(new Set(extras))} disabled={busy !== null}>
              <CircleCheck size={14} aria-hidden="true" />
              各組の先頭を残して{num(extras.length)}件選択
            </button>
            {checked.size > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setChecked(new Set())}>
                <Eraser size={14} aria-hidden="true" />
                選択を解除
              </button>
            )}
            {checked.size > 0 && <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm(true)} disabled={busy !== null}>
              <Trash2 size={14} aria-hidden="true" />
              {num(checked.size)}件の削除を確認
            </button>}
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <div role="status" className="py-8 text-center">
          <CircleCheck size={28} className="mx-auto mb-2 text-emerald-700" aria-hidden="true" />
          <p className="font-medium">重複候補はありません</p>
          <p className="mt-1 text-sm text-slate-600">日付・金額・摘要・口座が同じ取引を確認しました。</p>
        </div>
      ) : (
        <>
          <p className="my-3 text-sm text-slate-600">
            日付・金額・摘要・口座が同じ取引です。通帳と照合し、削除する取引だけを選んでください。
          </p>
          <div className="space-y-3">
            {groups.map((group) => {
              const first = group[0]!;
              const remaining = group.filter((t) => !checked.has(t.id)).length;
              return (
                <section key={first.id} className="overflow-hidden rounded-lg border border-slate-200">
                  <div className="bg-slate-50 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-semibold">
                      <TransactionDate date={first.date} referenceDate={referenceDate} empty="日付なし" />
                      <h3 className="min-w-0 [overflow-wrap:anywhere]">{first.description || '摘要なし'}</h3>
                      {!!first.amountOut && <span className="text-red-700">出金 {num(first.amountOut)}円</span>}
                      {!!first.amountIn && <span className="text-emerald-700">入金 {num(first.amountIn)}円</span>}
                      {!first.amountOut && !first.amountIn && <span>0円</span>}
                      <span className={`ml-auto ${remaining ? 'text-slate-600' : 'text-red-700'}`}>
                        {remaining ? `${num(group.length)}件中 ${num(remaining)}件を残す` : '全件が削除対象です'}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 [overflow-wrap:anywhere]">
                      {[first.bankName, first.branchName, first.accountType, first.accountNumber].filter(Boolean).join(' ') || '口座情報なし'}
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.map((t) => (
                      <label key={t.id} className={`flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-sm ${checked.has(t.id) ? 'bg-red-50' : 'hover:bg-slate-50'}`}>
                        <input type="checkbox" className="size-4 accent-red-700" checked={checked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`ID ${t.id} を削除対象に選択`} />
                        <span className="font-medium tabular-nums">ID {t.id}</span>
                        <span className="text-slate-600">{t.category}</span>
                        {t.balance !== null && <span className="text-slate-600">残高 {num(t.balance)}円</span>}
                        {t.memo && <span className="min-w-0 text-slate-600 [overflow-wrap:anywhere]">{t.memo}</span>}
                        <span className={`ml-auto font-medium ${checked.has(t.id) ? 'text-red-700' : 'text-slate-600'}`}>
                          {checked.has(t.id) ? '削除対象' : '残す'}
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        title="重複データの削除"
        confirmLabel="削除する"
        danger
        busy={busy === 'deleteDup'}
      >
        <p>選択した{num(checked.size)}件の取引を削除します。この操作は元に戻せません。</p>
        {wholeGroups > 0 && (
          <p className="mt-2 font-semibold text-red-700">
            {num(wholeGroups)}組は全件が選ばれています。このまま削除すると、その取引は1件も残りません。
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}
