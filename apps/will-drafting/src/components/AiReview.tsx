'use client';

import { useMemo, useRef, useState } from 'react';
import { reviewRequest } from '@/src/lib/ai-review';
import type { Composition } from '@/src/lib/compose';
import { useCase } from './case-context';
import { CheckField, Section } from './fields';

/** 社内の AI に貼り付ける校正の依頼文。このアプリからは、どこへも送らない */
export function AiReview({ composition }: { composition: Composition }) {
  const { body } = useCase();
  const [masked, setMasked] = useState(true);
  const [message, setMessage] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const text = useMemo(() => reviewRequest(body, composition, masked), [body, composition, masked]);
  const copy = () => {
    // 事務所の LAN では http で開くため、navigator.clipboard が使えない
    area.current?.focus();
    area.current?.select();
    setMessage(document.execCommand('copy') ? 'コピーしました。社内の AI に貼り付けてください。' : 'コピーできませんでした。下の文を選んで、コピーしてください。');
  };
  return (
    <Section id="ai-review" title="AIに校正を頼む" action={<button type="button" className="btn btn-main" onClick={copy}>依頼文をコピー</button>}>
      <p className="hint">遺言の案に、校正の頼み方を付けた文です。社内で使っている AI に貼り付けて使います。このアプリからは、どこへも送りません。</p>
      <div className="my-2"><CheckField label="氏名・住所・生年月日・口座番号などを、仮の名前に置き換える" checked={masked} onChange={(next) => { setMasked(next); setMessage(''); }} /></div>
      {masked && <p className="hint mb-2">金融機関名、会社名、1文字の名前、自分で書いた文の中の呼び名などは、残ることがあります。貼り付ける前に、下の文を確かめてください。</p>}
      <p role="status" className="font-bold text-teal-800">{message}</p>
      <textarea ref={area} readOnly aria-label="AIへの依頼文" className="input mt-1 w-full" rows={12} value={text} />
      <p className="hint mt-2">AI の指摘は参考です。直すかどうかは職員が決め、法律の判断は専門家に確かめてください。</p>
    </Section>
  );
}
