'use client';

import { useRef, type ReactNode } from 'react';
import { useCase } from './case-context';
import type { OpenCards } from './open-cards';

interface Props {
  anchor: string; cards: OpenCards; kind: string; title: string; facts: (string | false)[];
  /** 右端にそろえて出す金額 */
  amount?: string;
  first: boolean; last: boolean; onMove: (step: 1 | -1) => void; onRemove: () => void; children: ReactNode;
  /** 閉じていても見せる注意（消せない理由など） */
  notice?: ReactNode;
}

/** 1行の要約に畳めるカード。人と財産が同じ形を使う */
export function FoldCard({ anchor, cards, kind, title, facts, amount, first, last, onMove, onRemove, notice, children }: Props) {
  const { checks } = useCase();
  const isOpen = cards.open.has(anchor);
  const header = useRef<HTMLButtonElement>(null);
  const fixes = checks.filter((item) => item.anchor === anchor && item.level === 'fix').length;
  return (
    <div id={anchor} className="mb-2 rounded-md border">
      <div className={`flex flex-wrap items-center gap-2 pr-2 ${isOpen ? 'rounded-t-md bg-slate-50' : ''}`}>
        <button ref={header} type="button" aria-expanded={isOpen} onClick={() => cards.toggle(anchor)} className="flex min-w-0 flex-1 basis-[260px] flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-3 py-2.5 text-left hover:bg-slate-100">
          <span aria-hidden className={`text-xs text-slate-500 transition-transform ${isOpen ? 'rotate-90' : ''}`}>▶</span>
          <span className="badge min-w-[5.5em] text-center">{kind}</span>
          <span className="text-[15px] font-bold">{title}</span>
          {!isOpen && facts.filter(Boolean).map((fact) => <span key={String(fact)} className="text-sm text-slate-600">{fact}</span>)}
          {fixes > 0 && <span className="badge badge-warn">直す {fixes}</span>}
          {amount && <span className="ml-auto pr-2 tabular-nums">{amount}</span>}
        </button>
        {isOpen && <div className="flex gap-1 py-1">
          <button type="button" className="btn btn-small" disabled={first} aria-label={`${title}を上へ`} onClick={() => onMove(-1)}>上へ</button>
          <button type="button" className="btn btn-small" disabled={last} aria-label={`${title}を下へ`} onClick={() => onMove(1)}>下へ</button>
          <button type="button" className="btn btn-small btn-danger" aria-label={`${title}を消す`} onClick={onRemove}>消す</button>
        </div>}
      </div>
      {notice && <div className="px-3 pb-2">{notice}</div>}
      {isOpen && <div className="border-t p-4">{children}<div className="mt-3 flex justify-end"><button type="button" className="btn btn-main" onClick={() => { cards.toggle(anchor); header.current?.focus(); }}>入力を終える</button></div></div>}
    </div>
  );
}

export const FoldAll = ({ cards, count }: { cards: OpenCards; count: number }) =>
  count > 1 && <button type="button" className="btn btn-small" onClick={cards.toggleAll}>{cards.allOpen ? 'すべて閉じる' : 'すべて開く'}</button>;
