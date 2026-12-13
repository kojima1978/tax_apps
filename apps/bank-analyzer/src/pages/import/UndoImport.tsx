import { useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { num } from '../../lib/format';
import { TransactionDate } from '../analysis/txParts';

type Props = {
  caseId: string;
  at: string;
  count: number;
  startId: number;
  endId: number;
  referenceDate: string | null;
  onRemoved: (count: number) => void;
};

type Preview = {
  count: number;
  sample: { id: number; date: string; description: string; amountOut: number; amountIn: number }[];
};

export function UndoImport(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t border-slate-200 pt-3 text-sm print:hidden">
      {open ? <Confirmation {...props} close={() => setOpen(false)} /> : (
        <button type="button" className="inline-flex min-h-11 items-center gap-2 text-slate-600 underline underline-offset-2 hover:text-red-800"
          onClick={() => setOpen(true)}>
          <Undo2 size={16} aria-hidden="true" />取込を取り消す
        </button>
      )}
    </section>
  );
}

function Confirmation({ caseId, at, count, startId, endId, referenceDate, onRemoved, close }: Props & { close: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/cases/${caseId}/range-delete`;

  useEffect(() => {
    let active = true;
    api.get<Preview>(`${path}/preview?startId=${startId}&endId=${endId}`)
      .then(result => { if (active) setPreview(result); })
      .catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [path, startId, endId]);

  const ready = preview?.count === count && !error;
  const canRemove = ready && !busy && word.trim() === '削除';
  const remove = async () => {
    if (!canRemove) return;
    setBusy(true);
    try {
      const result = await api.post<{ count: number }>(path, { startId, endId, expectedCount: count, confirmation: word.trim() });
      onRemoved(result.count);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="card space-y-3 p-4" role="region" aria-label="取込の取り消し">
      <h2 className="text-base font-semibold" tabIndex={-1} ref={focusHeading}>今回の取込を取り消しますか？</h2>
      <p>{at && `${at} に`}取り込んだ取引 <strong className="text-red-800">{num(count)}件</strong> が対象です。口座と保存済みの分類パターンは残ります。</p>
      {error ? <p role="alert" className="text-red-800">{error}　閉じてからもう一度対象を確認してください。</p>
        : !preview ? <p role="status">対象を確認中…</p>
        : !ready ? <p role="alert" className="text-red-800">現在の対象は{num(preview.count)}件です。取込時と件数が違うため、取り消せません。</p>
        : <>
          <details className="rounded-lg bg-slate-50 px-3">
            <summary className="cursor-pointer py-3">対象の取引を確認（先頭{preview.sample.length}件）</summary>
            <ul className="divide-y divide-slate-200">
              {preview.sample.map(row => <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <TransactionDate date={row.date} referenceDate={referenceDate} />
                <span className="min-w-0 break-all">{row.description || '摘要なし'}</span>
                <span className="ml-auto tabular-nums">{row.amountOut ? `出金 ${num(row.amountOut)}円` : `入金 ${num(row.amountIn)}円`}</span>
              </li>)}
            </ul>
          </details>
          <p className="text-slate-600">削除後は「データクレンジング」で直前の範囲削除1回分を復元できます。</p>
          <label className="flex flex-wrap items-center gap-2">確認のため「削除」と入力
            <input className="input max-w-36" autoComplete="off" disabled={busy} value={word} onChange={e => setWord(e.target.value)} />
          </label>
        </>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>{ready ? 'キャンセル' : '閉じる'}</button>
        {ready && <button type="button" className="btn btn-danger" disabled={!canRemove} onClick={remove}>
          {busy ? '削除中…' : `${num(count)}件を削除`}
        </button>}
      </div>
    </div>
  );
}

function focusHeading(node: HTMLHeadingElement | null) {
  node?.focus();
}
