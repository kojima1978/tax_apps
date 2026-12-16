// AI の表の見出しが取込の形式と違うとき: 足りない列といまの見出しを並べ、
// 同じ AI の会話へ貼る「見出しの直し方の依頼」をコピーできるようにする。
// 貼り付け欄の下（取り出せなかったとき）と、読み込みのエラー（列が足りない）の両方で使う
import { useRef, useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { headerFixRequest } from '../../../server/lib/import/format';

type Props = { found: string[]; missing: string[] };

export function HeaderFixHelp({ found, missing }: Props) {
  const text = headerFixRequest({ found, missing });
  const area = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [manual, setManual] = useState(false);

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(text);
      setStatus({ ok: true, text: 'コピーしました。同じAIの会話へ貼り付け、返ってきた答えをこの欄へ貼り直してください。' });
    } catch {
      setManual(true);
      requestAnimationFrame(() => { area.current?.focus(); area.current?.select(); });
      setStatus({ ok: false, text: '自動でコピーできませんでした。下の依頼文を選んだので、Ctrl+C でコピーしてください。' });
    }
  };

  return (
    <div className="space-y-2">
      <dl className="grid gap-x-3 gap-y-1 rounded bg-white p-2 text-slate-800 sm:grid-cols-[9rem_1fr]">
        <dt className="font-medium">見つからない列</dt>
        <dd className="font-semibold text-red-800">{missing.map((m) => `「${m}」`).join('')}</dd>
        <dt className="font-medium">いまの見出し</dt>
        <dd>{found.join('、')}</dd>
      </dl>
      <p>AIに見出しを直してもらうのが早道です。依頼文をコピーして同じ会話へ貼り付けてください。</p>
      <button type="button" className="btn btn-secondary btn-sm min-h-11" onClick={() => void copy()}>
        <ClipboardCopy size={16} aria-hidden="true" />AIへの直し方の依頼をコピー
      </button>
      {status && <p role="status" className={status.ok ? 'text-emerald-800' : 'text-amber-900'}>{status.text}</p>}
      {manual && <textarea ref={area} readOnly aria-label="AIへの直し方の依頼" value={text}
        className="input h-40 resize-y font-mono text-xs" />}
    </div>
  );
}
