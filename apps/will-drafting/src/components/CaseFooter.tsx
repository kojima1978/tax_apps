'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, type MouseEvent } from 'react';
import { CASE_TABS, neighborTabs } from '@/src/lib/case-tabs';
import { useCase } from './case-context';

/** 各タブの下の「前へ・次へ」と、消したときの「元に戻す」 */
export function CaseFooter() {
  const { id, removed, undoRemove, forgetRemoved, save, saveState } = useCase();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const review = params.get('review');
  const returning = review === 'fix' || review === 'consult' || review === 'expert' ? `/cases/${id}/check?level=${review}` : null;
  const navigate = async (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || saveState === 'saved') return;
    event.preventDefault();
    if (await save() !== null) router.push(href);
  };
  const { previous, next } = neighborTabs(CASE_TABS.find(({ tab }) => pathname.includes(`/${tab}`))?.tab);

  // 「欄へ移る」で来た先へ動かし、どこかが分かるように一度だけ囲む（畳んだカードは、この前に開いている）
  useEffect(() => {
    const anchor = decodeURIComponent(window.location.hash.slice(1));
    if (!anchor) return;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const reveal = () => {
      const target = document.getElementById(anchor);
      if (!target || target.getClientRects().length === 0) {
        if (++attempts < 20) timer = setTimeout(reveal, 50);
        return;
      }
      target.scrollIntoView({ block: 'start' });
      target.animate([{ boxShadow: '0 0 0 3px #0f766e' }, { boxShadow: '0 0 0 3px #0f766e', offset: .6 }, { boxShadow: '0 0 0 3px transparent' }], 2000);
    };
    timer = setTimeout(reveal, 100);
    return () => clearTimeout(timer);
  }, [pathname, params]);

  return (
    <>
      <div className="no-print h-[76px]" aria-hidden="true" />
      <nav aria-label="前後の画面" className="no-print fixed inset-x-0 bottom-0 z-10 border-t bg-white px-4 py-3 shadow-sm lg:left-[212px]">
        <div className="mx-auto flex max-w-[1300px] justify-between gap-2">
          {returning ? <>
            <span className="hint self-center">確認一覧から移動しました</span>
            <Link className="btn btn-main min-h-11" href={returning} onClick={(event) => void navigate(event, returning)}>保存して確認一覧に戻る</Link>
          </> : <>
            {previous ? <Link className="btn min-h-11" href={`/cases/${id}/${previous.tab}`} onClick={(event) => void navigate(event, `/cases/${id}/${previous.tab}`)}>← {previous.label}</Link> : <span />}
            {next && <Link className="btn btn-main min-h-11" href={`/cases/${id}/${next.tab}`} onClick={(event) => void navigate(event, `/cases/${id}/${next.tab}`)}>{next.label} →</Link>}
          </>}
        </div>
      </nav>
      <div role="status" className="no-print">
        {removed && (
          <div className="fixed inset-x-4 bottom-20 lg:left-[228px] z-30 mx-auto flex w-fit max-w-full flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2 shadow-lg">
            <span>{removed}を消しました</span>
            <button type="button" className="btn btn-small btn-main" onClick={undoRemove}>元に戻す</button>
            <button type="button" className="btn btn-small" onClick={forgetRemoved}>閉じる</button>
          </div>
        )}
      </div>
    </>
  );
}
