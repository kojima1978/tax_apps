// データクレンジングの「範囲削除・復元」。口座と期間で選んだ取引をまとめて消し、直前の削除1回分を戻す。
// 取引 ID は画面に出ない番号なので、ふだんは口座と期間で選ぶ。ID での指定は、取込の結果画面などから
// start_id / end_id 付きで開いたときと、番号が分かっている人のために残してある。
//
// - プレビューは入力のたびに要求を出すので、最後に出した要求の応答だけを使う
// - 削除の確認は画面で見た件数（expectedCount）をサーバーへ渡し、その間に件数が変わっていたら消さない
// - 「直前の削除」には、重複の削除・取引一覧と未分類のまとめての削除も入る（控えの置き場所が同じ）

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, Scissors, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/Dialog';
import { useNotice } from '../../components/Notice';
import { useAction } from '../../hooks/useAction';
import { api, errorMessage } from '../../lib/api';
import { num, warekiShort } from '../../lib/format';
import { TransactionDate, WarekiHint } from './txParts';
import type { DashboardSummary, DeletionBackup, TabData } from './types';

type Preview = {
  count: number;
  sample: { id: number; date: string; description: string; amountOut: number; amountIn: number }[];
};
type Mode = 'period' | 'id';

const PREVIEW_DELAY_MS = 300;
const CONFIRM_WORD = '削除';
const timeFormat = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'short' });
const isInt = (s: string) => /^\d+$/.test(s.trim());

function backupPeriod(b: DeletionBackup): string {
  if (!b.dateFrom || !b.dateTo) return '日付なし';
  return b.dateFrom === b.dateTo ? warekiShort(b.dateFrom) : `${warekiShort(b.dateFrom)}〜${warekiShort(b.dateTo)}`;
}

type Props = {
  caseInfo: DashboardSummary['case'];
  accounts: TabData['cleanup']['accounts'];
  backup: DashboardSummary['latestDeletionBackup'];
  reload: () => void;
};

export function RangeDelete({ caseInfo, accounts, backup, reload }: Props) {
  const { id: caseId, referenceDate } = caseInfo;
  const notice = useNotice();
  const { busy, run } = useAction();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.has('start_id') || params.has('end_id') ? 'id' : 'period');
  const [startId, setStartId] = useState(params.get('start_id') ?? '');
  const [endId, setEndId] = useState(params.get('end_id') ?? '');
  const [accountId, setAccountId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [preview, setPreview] = useState<{ key: string; data: Preview } | null>(null);
  const [previewError, setPreviewError] = useState<{ key: string; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const seq = useRef(0);

  const valid = mode === 'id' ? isInt(startId) && isInt(endId) : !!dateFrom && !!dateTo;
  const path = `/cases/${caseId}/${mode === 'id' ? 'range-delete' : 'period-delete'}`;
  const query = new URLSearchParams(
    mode === 'id' ? { startId: startId.trim(), endId: endId.trim() } : { accountId, dateFrom, dateTo },
  ).toString();
  const key = `${path}?${query}#${version}`;

  useEffect(() => {
    const mine = ++seq.current;
    if (!valid) return;
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get<Preview>(`${path}/preview?${query}`);
        if (mine === seq.current) setPreview({ key, data });
      } catch (err) {
        if (mine === seq.current) setPreviewError({ key, text: errorMessage(err) });
      }
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [path, query, key, valid]);

  // 今の入力に対する応答だけを見せる
  const shown = valid && preview?.key === key ? preview.data : null;
  const error = valid && previewError?.key === key ? previewError.text : null;
  const canDelete = !!shown && shown.count > 0 && confirmation.trim() === CONFIRM_WORD && busy === null;

  const reset = () => {
    setStartId('');
    setEndId('');
    setDateFrom('');
    setDateTo('');
    setConfirmation('');
    setVersion((v) => v + 1);
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!shown || !canDelete) return;
    const res = await run('rangeDelete', () =>
      api.post<{ message: string }>(path, {
        ...Object.fromEntries(new URLSearchParams(query)),
        expectedCount: shown.count,
        confirmation: confirmation.trim(),
      }),
    );
    if (!res) {
      // 件数が変わっていたときに、もう一度プレビューを取り直す
      setVersion((v) => v + 1);
      return;
    }
    notice.success(res.message);
    reset();
    reload();
  };

  const restore = async () => {
    if (!backup) return;
    const res = await run('restore', () => api.post<{ message: string }>(`/cases/${caseId}/range-delete/restore`, { backupId: backup.id }));
    setConfirmRestore(false);
    if (!res) return;
    notice.success(res.message);
    reset();
    reload();
  };

  const switchMode = () => {
    setMode(mode === 'id' ? 'period' : 'id');
    setConfirmation('');
  };

  return (
    <section className="card p-4" aria-labelledby="rangeDeleteTitle">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 id="rangeDeleteTitle" className="flex items-center gap-1 font-bold">
          <Scissors size={16} aria-hidden="true" />
          {mode === 'id' ? '取引IDで削除' : '口座と期間で削除'}
        </h2>
        <button type="button" className="ml-auto text-sm text-blue-800 underline underline-offset-2" onClick={switchMode}>
          {mode === 'id' ? '口座と期間で指定' : '取引IDで指定'}
        </button>
      </div>
      <p className="mb-3 text-sm text-slate-600">
        指定すると、消える取引を確認できます。復元できるのは直前の削除1回分だけです。
      </p>

      {backup && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900" role="status">
          <span>
            直前の削除: <strong>{num(backup.transactionCount)}件</strong>（{backupPeriod(backup)}の取引・{timeFormat.format(new Date(backup.createdAt))}に削除）
          </span>
          <button type="button" className="btn btn-secondary btn-sm ml-auto" disabled={busy !== null} onClick={() => setConfirmRestore(true)}>
            <RotateCcw size={14} aria-hidden="true" />
            復元する
          </button>
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        {mode === 'id' ? (
          <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
            <label className="text-sm">
              開始ID
              <input className="input mt-1" inputMode="numeric" autoComplete="off" value={startId} onChange={(e) => setStartId(e.target.value)} />
            </label>
            <label className="text-sm">
              終了ID
              <input className="input mt-1" inputMode="numeric" autoComplete="off" value={endId} onChange={(e) => setEndId(e.target.value)} />
            </label>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-3">
            <label className="w-full text-sm sm:w-auto sm:max-w-md">
              口座
              <select className="input mt-1 h-9" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">すべての口座</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}（{num(a.count)}件）</option>
                ))}
              </select>
            </label>
            {([
              ['開始日', dateFrom, setDateFrom],
              ['終了日', dateTo, setDateTo],
            ] as const).map(([label, value, set]) => (
              <label key={label} className="min-w-36 flex-1 text-sm sm:flex-none">
                {label}
                <input type="date" className="input mt-1 h-9" value={value} onChange={(e) => set(e.target.value)} />
                <span className="block min-h-5"><WarekiHint date={value} /></span>
              </label>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        {valid && !shown && !error && <p className="text-sm text-slate-600" role="status">対象を確認中…</p>}
        {shown && (
          <div className="overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 text-sm">
            <p role="status">
              {shown.count === 0 ? '指定した範囲に取引はありません。' : <>削除対象: <strong className="text-red-800">{num(shown.count)}件</strong>{shown.count > shown.sample.length && `（先頭${shown.sample.length}件を表示）`}</>}
            </p>
            {shown.count > 0 && (
              <table className="table-base mt-2 text-xs">
                <thead>
                  <tr>
                    {mode === 'id' && <th>ID</th>}
                    <th>日付</th>
                    <th>摘要</th>
                    <th className="text-right">出金</th>
                    <th className="text-right">入金</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.sample.map((t) => (
                    <tr key={t.id}>
                      {mode === 'id' && <td className="tabular-nums">{t.id}</td>}
                      <td><TransactionDate date={t.date} referenceDate={referenceDate} /></td>
                      <td>{t.description}</td>
                      <td className="text-right tabular-nums">{t.amountOut ? num(t.amountOut) : ''}</td>
                      <td className="text-right tabular-nums">{t.amountIn ? num(t.amountIn) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {!!shown && shown.count > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex flex-wrap items-center gap-2">
              確認のため「{CONFIRM_WORD}」と入力
              <input className="input w-28" autoComplete="off" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-danger" disabled={!canDelete}>
              <Trash2 size={14} aria-hidden="true" />
              {num(shown.count)}件を削除
            </button>
          </div>
        )}
      </form>

      <ConfirmDialog open={confirmRestore} onClose={() => setConfirmRestore(false)} onConfirm={restore}
        title="削除した取引の復元" confirmLabel="復元する" busy={busy === 'restore'}>
        {backup && <>{timeFormat.format(new Date(backup.createdAt))}に削除した{num(backup.transactionCount)}件（{backupPeriod(backup)}の取引）を元に戻します。</>}
      </ConfirmDialog>
    </section>
  );
}
