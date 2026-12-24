'use client';

import { MessagesSquare, Presentation } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CASE_TABS, tabMark } from '@/src/lib/case-tabs';
import { useCase } from './case-context';

const GROUPS = [...new Set(CASE_TABS.map(({ group }) => group))];
/** 番号の無い画面（面談で使う画面）の印 */
const ICONS = { proposal: Presentation, worksheet: MessagesSquare } as Record<string, typeof Presentation>;

function useTabs() {
  const { id, body, checks } = useCase();
  const pathname = usePathname();
  return CASE_TABS.map((entry) => ({ ...entry, href: `/cases/${id}/${entry.tab}`, current: pathname.includes(`/${entry.tab}`), mark: tabMark(entry.tab, body, checks) }));
}

function Mark({ mark }: { mark: ReturnType<typeof tabMark> }) {
  return mark && <span className={`badge !px-1.5 !text-xs ${mark.attention ? 'badge-warn' : ''}`}>{mark.text}</span>;
}

/** 広い画面の切り替え。左のサイドバー */
export function CaseSidebar() {
  const tabs = useTabs();
  return (
    <aside className="no-print sticky top-[var(--case-header)] hidden h-[calc(100vh-var(--case-header))] w-[212px] shrink-0 overflow-y-auto border-r bg-white px-3 py-4 lg:block">
      <nav aria-label="案件の画面" className="grid gap-4">
        {GROUPS.map((group) => (
          <section key={group} aria-label={group}>
            <h2 className="hint mb-1 px-2 !text-xs font-semibold">{group}</h2>
            <ul className="grid gap-0.5">
              {tabs.filter((entry) => entry.group === group).map(({ tab, label, href, current, mark }) => {
                const Icon = ICONS[tab];
                return (
                  <li key={tab}>
                    <Link href={href} aria-current={current ? 'page' : undefined}
                      className={`flex min-h-10 items-center gap-2.5 whitespace-nowrap rounded-lg px-2 transition-colors ${current ? 'bg-teal-50 font-bold text-teal-800' : 'text-slate-700 hover:bg-slate-100'}`}>
                      <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${current ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        {Icon ? <Icon className="size-3.5" /> : '①②③④⑤'.indexOf(label[0]) + 1}
                      </span>
                      <span className="mr-auto">{label.replace(/^[①-⑤] /, '')}</span>
                      <Mark mark={mark} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </aside>
  );
}

/** 狭い画面の切り替え。ヘッダーの下の横並び */
export function CaseTopNav() {
  return (
    <nav aria-label="案件の画面" className="mt-1 flex overflow-x-auto border-b px-2 lg:hidden">
      {useTabs().map(({ tab, label, withClient, href, current, mark }) => (
        <Link key={tab} href={href} aria-current={current ? 'page' : undefined}
          className={`flex items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3 py-2 ${current ? 'border-teal-700 font-bold text-teal-800' : 'border-transparent hover:bg-slate-50'}`}>
          {withClient && <span className="rounded border border-teal-600 px-1 text-xs font-normal text-teal-800">面談</span>}{label}<Mark mark={mark} />
        </Link>
      ))}
    </nav>
  );
}
