'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { CASE_TABS, neighborTabs } from '@/src/lib/case-tabs';
import { useCase } from './case-context';

/** 各タブの下の「前へ・次へ」と、消したときの「元に戻す」 */
export function CaseFooter() {
  const { id, removed, undoRemove, forgetRemoved } = useCase();
  const pathname = usePathname();
  const { previous, next } = neighborTabs(CASE_TABS.find(({ tab }) => pathname.includes(`/${tab}`))?.tab);

  // 「欄へ移る」で来た先へ動かし、どこかが分かるように一度だけ囲む（畳んだカードは、この前に開いている）
  useEffect(() => {
    const target = window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (!target) return;
    const timer = setTimeout(() => {
      target.scrollIntoView({ block: 'start' });
      target.animate([{ boxShadow: '0 0 0 3px #0f766e' }, { boxShadow: '0 0 0 3px #0f766e', offset: .6 }, { boxShadow: '0 0 0 3px transparent' }], 2000);
    }, 50);
    return () => clearTimeout(timer);
  }, [pathname]);

  return (
    <>
      <nav aria-label="前後の画面" className="no-print mx-auto flex max-w-[1500px] justify-between gap-2 px-4 pb-16">
        {previous ? <Link className="btn" href={`/cases/${id}/${previous.tab}`}>← {previous.label}</Link> : <span />}
        {next && <Link className="btn" href={`/cases/${id}/${next.tab}`}>{next.label} →</Link>}
      </nav>
      <div role="status" className="no-print">
        {removed && (
          <div className="fixed inset-x-4 bottom-4 lg:left-[228px] z-30 mx-auto flex w-fit max-w-full flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2 shadow-lg">
            <span>{removed}を消しました</span>
            <button type="button" className="btn btn-small btn-main" onClick={undoRemove}>元に戻す</button>
            <button type="button" className="btn btn-small" onClick={forgetRemoved}>閉じる</button>
          </div>
        )}
      </div>
    </>
  );
}
