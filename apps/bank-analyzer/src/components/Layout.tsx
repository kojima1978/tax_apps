// 全画面共通の枠（Django の base.html のヘッダー）

import { NavLink, Outlet, Link, useMatch } from 'react-router-dom';
import { BookOpen, FolderOpen, Home, Mail, Plus, Settings } from 'lucide-react';
import { UnsavedGuardProvider } from './UnsavedGuard';
import { OperatorPicker } from '@/shared/staff-directory/OperatorPicker';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm whitespace-nowrap sm:px-2.5 ${isActive ? 'bg-white/15 font-semibold text-white' : 'text-slate-200 hover:bg-white/10 hover:text-white'}`;

export function Layout() {
  const caseList = useMatch('/');
  const caseAnalysis = useMatch({ path: '/cases/:caseId', end: true });
  // 取込・直接入力などは、広い画面では左のメニュー（CaseShell）が受け持つ
  const caseWork = useMatch('/cases/:caseId/*');
  return (
    <UnsavedGuardProvider>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">
        メインコンテンツへ移動
      </a>
      {!caseAnalysis && <header className={`sticky top-0 z-40 bg-slate-800 print:hidden ${caseWork ? 'lg:hidden' : ''}`}>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-1 sm:px-4">
          <nav className="flex items-center gap-1" aria-label="主なメニュー">
            <a href="/" className={navClass({ isActive: false })} title="ポータルに戻る">
              <Home size={16} />
              {/* 390px 幅では右側（担当者・文書・新規案件）と並ばないので、狭い画面はアイコンだけにする */}
              <span className="sr-only sm:not-sr-only">ポータル</span>
            </a>
            <NavLink to="/" end className={navClass}>
              <FolderOpen size={16} />
              <span className="sr-only sm:not-sr-only">案件一覧</span>
            </NavLink>
            <NavLink to="/settings" className={navClass}>
              <Settings size={16} />
              <span className="sr-only sm:not-sr-only">設定</span>
            </NavLink>
            <NavLink to="/help" className={navClass}>
              <BookOpen size={16} />
              <span className="sr-only sm:not-sr-only">使い方</span>
            </NavLink>
          </nav>
          <div className="flex items-center gap-1">
            <OperatorPicker variant="dark" usage="取引の分類を変えたとき、変更履歴に名前が残ります" className="mr-1" />
            <a href={`${import.meta.env.BASE_URL}letter`} target="_blank" rel="noopener" className={navClass({ isActive: false })}>
              <Mail size={16} />
              <span className="hidden md:inline">お客様配布用文書</span>
              <span className="sr-only sm:not-sr-only md:hidden">文書</span>
            </a>
            {!caseList && <Link to="/?new=1" className="btn btn-primary ml-1">
              <Plus size={16} />
              <span className="sr-only sm:not-sr-only">新規案件</span>
            </Link>}
          </div>
        </div>
      </header>}
      <main id="main-content" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
    </UnsavedGuardProvider>
  );
}

// 画面の見出しの並び（パンくず）
export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="パンくずリスト" className="mb-3 text-sm text-slate-500 print:hidden">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true">/</span>}
            {item.to ? (
              <Link to={item.to} className="text-blue-700 hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
