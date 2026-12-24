'use client';

import { useEffect, useState } from 'react';
import type { CaseTab } from '@/src/lib/checks';
import { useCase } from './case-context';

/**
 * 縦に長い画面を区分に分け、1つずつ見せる。
 * 「欄へ移る」で来たときは、その欄のある区分を開く。開いていない区分に「直す」があれば、ボタンに件数を出す。
 */
export function useView<V extends string>(tab: CaseTab, views: { value: V; label: string }[], viewOf: (anchor: string) => V) {
  const { checks } = useCase();
  const [view, setView] = useState<V>(views[0].value);
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (target) setView(viewOf(target));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 開いたときに1回だけ
  }, []);
  const switcher = (
    <div role="group" aria-label="表示する区分" className="view-switch no-print">
      {views.map(({ value, label }) => {
        const fixes = checks.filter((item) => item.tab === tab && item.level === 'fix' && viewOf(item.anchor) === value).length;
        return <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}{fixes > 0 && <span className="badge badge-warn">直す {fixes}</span>}</button>;
      })}
    </div>
  );
  return { view, setView, switcher };
}
