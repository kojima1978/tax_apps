// 案件の左のメニュー（狭い画面では上に横並び）。分析画面と、取込・直接入力などの作業画面（CaseShell）で使う

import type { ComponentType } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BookOpen,
  CircleHelp,
  ClipboardList,
  DatabaseBackup,
  FileSpreadsheet,
  FileUp,
  Gauge,
  Home,
  Keyboard,
  Lightbulb,
  Mail,
  Plus,
  Settings,
  Sparkles,
  Table2,
  type LucideProps,
} from 'lucide-react';
import { DownloadButton } from '../../components/DownloadButton';
import { useGuardedNavigate } from '../../components/UnsavedGuard';
import { OperatorPicker } from '@/shared/staff-directory/OperatorPicker';
import { num } from '../../lib/format';
import type { DashboardSummary, Tab } from './types';

type NavItem = { tab: Tab; label: string; icon: ComponentType<LucideProps>; badge?: (d: DashboardSummary) => { count: number; tone: string } };

const NAV: { title: string; items: NavItem[] }[] = [
  { title: '案件の確認', items: [{ tab: 'overview', label: '概要', icon: Gauge }] },
  {
    title: '取引を整理',
    items: [
      { tab: 'all', label: '取引一覧・検索', icon: Table2 },
      { tab: 'unclassified', label: '未分類', icon: CircleHelp, badge: (d) => ({ count: d.unclassifiedCount, tone: 'bg-amber-400 text-slate-900' }) },
      { tab: 'ai', label: '分類候補', icon: Lightbulb, badge: (d) => ({ count: d.suggestionsCount, tone: 'bg-blue-700 text-white' }) },
      { tab: 'cleanup', label: 'データクレンジング', icon: Sparkles },
    ],
  },
  {
    title: '分析・質問',
    items: [
      { tab: 'transfers', label: '資金移動フロー', icon: ArrowLeftRight },
      { tab: 'flagged', label: '質問候補', icon: ClipboardList, badge: (d) => ({ count: d.flaggedCount, tone: 'bg-cyan-600 text-white' }) },
    ],
  },
];

export const tabLabel = (tab: Tab): string => NAV.flatMap((g) => g.items).find((i) => i.tab === tab)?.label ?? '';

const MENU_ITEM = 'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

const menuItem = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-md px-2 py-1.5 text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${isActive ? 'bg-blue-50 font-semibold text-blue-800' : 'text-slate-700 hover:bg-slate-100'}`;

// 取込・出力・バックアップ。毎回使うので折りたたまない
function CaseDataMenu({ caseId }: { caseId: number }) {
  const heading = 'px-2 pt-2 pb-1 text-xs font-semibold text-slate-500';
  const grid = 'grid grid-cols-2 gap-1 lg:grid-cols-1';
  const download = `${MENU_ITEM} w-full text-left disabled:opacity-50`;
  return (
    <nav className="card p-2 print:hidden" aria-label="取込・出力・バックアップ">
      <h2 className={heading}>データを追加</h2>
      <div className={grid}>
        <NavLink end to={`/cases/${caseId}/import`} className={menuItem}><FileUp size={16} aria-hidden="true" />通帳データの取込</NavLink>
        <NavLink end to={`/cases/${caseId}/direct`} className={menuItem}><Keyboard size={16} aria-hidden="true" />直接入力</NavLink>
      </div>
      <h2 className={heading}>出力・バックアップ</h2>
      <div className={grid}>
        <DownloadButton path={`/cases/${caseId}/export/xlsx/categories`} className={download}><FileSpreadsheet size={16} className="text-emerald-700" aria-hidden="true" />分類別Excel出力</DownloadButton>
        <NavLink end to={`/cases/${caseId}/passbooks`} className={menuItem}><Table2 size={16} aria-hidden="true" />通帳有無一覧表</NavLink>
        <DownloadButton path={`/cases/${caseId}/export/json`} className={download}><DatabaseBackup size={16} aria-hidden="true" />JSONバックアップ</DownloadButton>
      </div>
    </nav>
  );
}

export function GlobalCaseMenu() {
  const { pathname, search } = useLocation();
  return (
    <nav className="card p-2 print:hidden" aria-label="共通メニュー">
      <div className="px-2 py-1">
        <OperatorPicker usage="取引の分類を変えたとき、変更履歴に名前が残ります" className="max-w-full" />
      </div>
      <details>
      <summary className="cursor-pointer px-2 py-2 text-sm font-medium text-slate-700">使い方・設定など</summary>
      <Link to="/help" state={{ fromCase: pathname + search }} className={`${MENU_ITEM} font-medium text-blue-800`}><BookOpen size={16} aria-hidden="true" />使い方</Link>
      <div className="mt-1 grid grid-cols-2 gap-1 border-t border-slate-100 pt-1 lg:grid-cols-1">
        <a href="/" className={MENU_ITEM}><Home size={16} aria-hidden="true" />ポータル</a>
        <Link to="/settings" className={MENU_ITEM}><Settings size={16} aria-hidden="true" />設定</Link>
        <a href={`${import.meta.env.BASE_URL}letter`} target="_blank" rel="noopener" className={MENU_ITEM}><Mail size={16} aria-hidden="true" />お客様配布用文書</a>
        <Link to="/?new=1" className={MENU_ITEM}><Plus size={16} aria-hidden="true" />新規案件</Link>
      </div>
      </details>
    </nav>
  );
}

// active が null のときは分析タブの外（取込・直接入力など）。dash が読めないときは件数の印だけ出さない
export function Sidebar({ caseId, dash, active, pageTitle }: { caseId: number; dash: DashboardSummary | null; active: Tab | null; pageTitle?: string }) {
  const go = useGuardedNavigate();
  const tabPath = (tab: string) => `/cases/${caseId}?tab=${tab}`;
  return (
    <aside aria-label="分析メニュー" className="space-y-3 lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:self-start lg:overflow-y-auto print:hidden">
      <label className="card flex items-center gap-3 px-3 py-2 text-sm font-medium lg:hidden">
        <span className="shrink-0">分析・分類</span>
        <select className="input min-w-0 flex-1" value={active ?? ''} onChange={(event) => go(tabPath(event.target.value))}>
          {active === null && <option value="" disabled>{pageTitle}</option>}
          {NAV.map((group) => (
            <optgroup key={group.title} label={group.title}>
              {group.items.map((item) => <option key={item.tab} value={item.tab}>{item.label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <nav className="card hidden p-2 lg:flex lg:flex-col" aria-label="分析機能">
        {NAV.map((group) => (
          <div key={group.title} className="flex flex-col gap-1">
            <span className="px-2 pt-2 text-xs font-semibold text-slate-500">{group.title}</span>
            {group.items.map(({ tab, label, icon: Icon, badge }) => {
              const b = dash && badge?.(dash);
              const current = tab === active;
              return (
                <Link
                  key={tab}
                  to={tabPath(tab)}
                  aria-current={current ? 'page' : undefined}
                  className={menuItem({ isActive: current })}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                  {b && <span className={`ml-auto rounded-full px-1.5 text-xs ${b.count ? b.tone : 'bg-slate-100 text-slate-500'}`}>{num(b.count)}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {/* 狭い幅では本文が下へ押し出されるので、本文の後ろに出す（CaseMenusBelow） */}
      <div className="space-y-3 max-lg:hidden">
        <CaseDataMenu caseId={caseId} />
        <GlobalCaseMenu />
      </div>
    </aside>
  );
}

// 狭い幅で本文の後ろに出す、取込・出力と共通のメニュー（広い幅では Sidebar の中）。
// caseId が null のときは取引の無い案件で、取込の入口は本文にあるので共通のメニューだけ
export function CaseMenusBelow({ caseId }: { caseId: number | null }) {
  return (
    <aside aria-label="取込・出力と案件の操作" className="space-y-3 lg:hidden print:hidden">
      {caseId !== null && <CaseDataMenu caseId={caseId} />}
      <GlobalCaseMenu />
    </aside>
  );
}
