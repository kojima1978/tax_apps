import { StrictMode, useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, NavLink, Route, RouterProvider, Routes, useBlocker, useLocation, type BlockerFunction } from 'react-router-dom';
import { ClipboardList, Database, FilePenLine, History, Home, Landmark, Menu, MessageSquarePlus, X, type LucideIcon } from 'lucide-react';
import { PowerOfAttorneyPage } from '@/components/PowerOfAttorneyPage';
import { PoaPrincipalsPage } from '@/components/PoaPrincipalsPage';
import { PoaMatterMasterPage } from '@/components/PoaMatterMasterPage';
import { AuditLogPage } from '@/components/AuditLogPage';
import { FinancialProceduresPage } from '@/components/FinancialProceduresPage';
import { ImprovementRequestsPage } from '@/components/ImprovementRequestsPage';
import { UnsavedInputContext } from '@/hooks/useDiscardGuard';
import { OperatorPicker } from '@/shared/staff-directory/OperatorPicker';
import './globals.css';

const APP_PAGES = [
  { to: '/', label: '委任状を作成', shortLabel: '作成', icon: FilePenLine },
  { to: '/principals', label: '被相続人・委任者DB', shortLabel: '人物DB', icon: Database },
  { to: '/matters', label: '委任事項マスタ', shortLabel: '委任事項', icon: ClipboardList },
  { to: '/financial-procedures', label: '金融機関手続きDB', shortLabel: '金融機関', icon: Landmark },
  { to: '/improvements', label: '改善依頼', shortLabel: '改善依頼', icon: MessageSquarePlus },
  { to: '/history', label: '操作履歴', shortLabel: '操作履歴', icon: History },
] as const;

function ManagementPage({ title, description, icon: Icon, children }: { title: string; description: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <header className="poa-header poa-management-heading flex min-h-[57px] items-center px-4 py-3">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Icon className="h-5 w-5 text-emerald-700" aria-hidden="true" />{title}</h1>
      </header>
      <main className="poa-management-content mx-auto w-full max-w-[1100px] px-4 py-4 md:px-8 md:py-6">
        <p className="mb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>
        {children}
      </main>
    </>
  );
}

function App() {
  const [dirty, setDirty] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // アプリの中の移動は、メニューでもブラウザの「戻る」「進む」でもここを通る（beforeunload は来ない）。
  // 作成画面は URL の後ろ（?principal= など）が変わっても入力が残るので聞かない。人物DBはタブ（?tab=）が変わると
  // 開いているダイアログごと消えるので聞く
  useBlocker(useCallback<BlockerFunction>(({ currentLocation, nextLocation }) => (
    dirty
    && (currentLocation.pathname !== nextLocation.pathname
      || (currentLocation.pathname !== '/' && currentLocation.search !== nextLocation.search))
    && !window.confirm('入力した内容は保存されていません。このまま移ると消えます。画面を切り替えますか？')
  ), [dirty]));
  return (
    <div className="poa-app min-h-screen text-slate-800 dark:text-slate-200">
      <aside className="poa-app-nav no-print" aria-label="主要メニュー">
        <div className="poa-brand">
          <span className="poa-brand-icon"><FilePenLine aria-hidden="true" /></span>
          <span className="lg:sr-only">委任状</span>
        </div>
        <div className="poa-operator">
          <OperatorPicker usage="委任状の操作履歴に名前が残ります" />
          <span className="hidden lg:block" aria-hidden="true">操作者</span>
        </div>
        <button type="button" className="poa-secondary flex min-h-11 min-w-11 items-center justify-center rounded-lg lg:hidden" aria-label={menuOpen ? 'メニューを閉じる' : '画面メニューを開く'} aria-expanded={menuOpen} aria-controls="poa-app-pages" onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
        <nav id="poa-app-pages" className={`poa-app-links ${menuOpen ? 'grid' : 'hidden'} lg:flex`} aria-label="委任状メニュー">
          {APP_PAGES.map(({ to, label, shortLabel, icon: Icon }) => {
            // 作成画面の入力はどこにも残らない。入力の途中なら、どの画面も別タブで開いて手元の入力を置いておく
            const opensNewTab = pathname === '/' && to !== '/' && (dirty || to === '/financial-procedures' || to === '/improvements');
            return (
              <NavLink
                key={to}
                className="poa-menu-item"
                to={to}
                end={to === '/'}
                aria-label={label}
                title={opensNewTab ? `${label}を別タブで開く` : label}
                target={opensNewTab ? '_blank' : undefined}
                rel={opensNewTab ? 'noopener' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                <Icon aria-hidden="true" />
                <span>{shortLabel}</span>
              </NavLink>
            );
          })}
          <a className="poa-menu-item poa-mobile-portal lg:hidden" href="/"><Home aria-hidden="true" /><span>ポータル</span></a>
        </nav>
        <a className="poa-menu-item poa-desktop-portal hidden lg:flex" href="/"><Home aria-hidden="true" /><span>ポータル</span></a>
      </aside>
      <Routes>
        <Route path="/" element={<PowerOfAttorneyPage onDirtyChange={setDirty} />} />
        <Route path="/principals" element={
          <ManagementPage icon={Database} title="被相続人・委任者DB" description="委任状に呼び出す被相続人や委任者を検索・登録し、相続人との関係を管理します。ここでの変更は相続税案件管理には反映されません。">
            <UnsavedInputContext value={setDirty}><PoaPrincipalsPage /></UnsavedInputContext>
          </ManagementPage>
        } />
        <Route path="/matters" element={
          <ManagementPage icon={ClipboardList} title="委任事項マスタ" description="委任状で使う全社共通の定型文を編集し、印刷順や提出先ごとの選択項目を設定します。">
            <PoaMatterMasterPage onDirtyChange={setDirty} />
          </ManagementPage>
        } />
        {/* 旧アプリ（inheritance-tax-docs の /masters?tab=poa-matters）の呼び名で来ても委任事項マスタを開く */}
        <Route path="/masters" element={<Navigate to="/matters" replace />} />
        <Route path="/history" element={
          <ManagementPage icon={History} title="操作履歴" description="委任者、被相続人、委任事項、金融機関の変更を時系列で確認できます。">
            <AuditLogPage />
          </ManagementPage>
        } />
        <Route path="/financial-procedures" element={<FinancialProceduresPage onDirtyChange={setDirty} />} />
        <Route path="/improvements" element={<ImprovementRequestsPage onDirtyChange={setDirty} />} />
        <Route path="*" element={<main className="p-6"><h1>ページが見つかりません</h1><NavLink to="/">委任状に戻る</NavLink></main>} />
      </Routes>
    </div>
  );
}

function CrashPage() {
  return (
    <main className="p-6">
      <h1 className="text-lg font-bold">画面を表示できませんでした</h1>
      <p className="my-3 text-sm">読み込み直しても直らないときは、管理者に知らせてください。</p>
      <button type="button" className="min-h-11 font-bold underline" onClick={() => window.location.reload()}>読み込み直す</button>
    </main>
  );
}

// 「戻る」を止める useBlocker は、この形のルーターでしか使えない
const router = createBrowserRouter([{ path: '*', element: <App />, errorElement: <CrashPage /> }], { basename: '/power-of-attorney' });

createRoot(document.getElementById('root')!).render(
  <StrictMode><RouterProvider router={router} /></StrictMode>,
);
