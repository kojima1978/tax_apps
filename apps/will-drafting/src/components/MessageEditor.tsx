'use client';

import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { hasExample, MESSAGE_MAX, messageExamples, toggleExample } from '@/src/lib/message-examples';
import { useCase } from './case-context';
import { TextField } from './fields';

/** 付言事項。例文は中身まで見せて選ばせる。「③ 分け方」と、お客様に見せる相談シートが同じ形を使う */
export function MessageEditor() {
  const { body, edit } = useCase();
  const { text } = body.provisions.message;
  // 書き終えた案件では畳んでおく。例文を入れた途端に閉じないよう、開いたときの状態だけで決める
  const [open, setOpen] = useState(text.trim() === '');
  const change = (next: string) => edit((current) => ({ ...current, provisions: { ...current.provisions, message: { text: next } } }));
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '例文を閉じる' : '例文を見る'}</button>
        {open && <span className="hint">選んだ例文は下の欄に入ります。入れたあとで自由に直せます。</span>}
      </div>
      {open && (
        <ul className="mb-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-2">
          {messageExamples(body).map((example) => {
            const used = hasExample(text, example.text);
            return (
              <li key={example.label}>
                <button type="button" aria-pressed={used} disabled={!used && text.length + example.text.length >= MESSAGE_MAX} onClick={() => change(toggleExample(text, example.text))}
                  className={`flex h-full w-full flex-col rounded-md border px-3 py-2 text-left ${used ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>
                  <span className="mb-1 flex w-full items-center justify-between gap-2 font-bold">{example.label}
                    <span className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-teal-800">{used ? <><Check aria-hidden className="size-4" />入れました</> : <><Plus aria-hidden className="size-4" />使う</>}</span>
                  </span>
                  <span className="leading-relaxed text-slate-700">{example.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="message-field"><TextField hideLabel label="付言事項" value={text} onChange={change} chars={60} max={MESSAGE_MAX} rows={6} placeholder="ご家族へ伝えたいことを、ご自分の言葉で" /></div>
      <p className="hint mt-1">付言事項には法律上の効力がありません。遺言の最後に、お気持ちとして載せます。</p>
    </>
  );
}
