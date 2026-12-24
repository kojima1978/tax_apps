'use client';

import { useState } from 'react';
import { wholeDisposition } from '@/src/lib/allocation';
import { droppedByWhole, setWholeMode, type WholeMode } from '@/src/lib/edit';
import { newId } from '@/src/lib/new-id';
import { useCase } from './case-context';

export const WHOLE_MODES = [{ value: 'residue', label: '残り全部を渡す' }, { value: 'all', label: '全財産を1人に渡す' }, { value: 'ratio', label: '全財産を割合で渡す' }];

/** 「まとめて渡す方法」の切り替え。財産ごとに決めた分が消えるときは、先に確かめる */
export function useWholeMode(onChanged?: () => void) {
  const { body, edit } = useCase();
  const [pending, setPending] = useState<WholeMode | null>(null);
  const whole = wholeDisposition(body);
  const apply = (mode: WholeMode | null) => { edit((current) => setWholeMode(current, mode, newId())); setPending(null); };
  const change = (value: string) => {
    const mode = (value || null) as WholeMode | null;
    if (droppedByWhole(body, mode) > 0) setPending(mode); else apply(mode);
  };
  const confirmation = pending && (
    <div className="notice my-3 flex flex-wrap items-center gap-2" role="alert">
      <span>この決め方に切り替えると、財産ごとに決めた渡し方（{droppedByWhole(body, pending)}件）は消えます。</span>
      <button type="button" className="btn btn-small" onClick={() => { apply(pending); onChanged?.(); }}>消して切り替える</button>
      <button type="button" className="btn btn-small" onClick={() => setPending(null)}>やめる</button>
    </div>
  );
  // 全財産・割合で渡すときは、財産ごとには決められない
  return { whole, locked: whole !== undefined && whole.mode !== 'residue', change, confirmation };
}
