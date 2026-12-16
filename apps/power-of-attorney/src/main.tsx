import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { PowerOfAttorneyPage } from '@/components/PowerOfAttorneyPage';
import { PoaPrincipalsPage } from '@/components/PoaPrincipalsPage';
import { PoaMatterMasterPage } from '@/components/PoaMatterMasterPage';
import { AuditLogPage } from '@/components/AuditLogPage';
import { OperatorPicker } from '@/shared/staff-directory/OperatorPicker';
import './globals.css';

function App() {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <nav className="no-print flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-200 bg-white px-4 py-3 text-sm font-semibold" aria-label="委任状メニュー">
        <a href="/" className="text-slate-500 hover:underline">ポータル</a>
        <a href="/power-of-attorney/">委任状を作る</a>
        <a href="/power-of-attorney/principals">被相続人・委任者DB</a>
        <a href="/power-of-attorney/matters">委任事項</a>
        <a href="/power-of-attorney/history">操作履歴</a>
        <div className="ml-auto"><OperatorPicker usage="委任状の操作履歴に名前が残ります" /></div>
      </nav>
      <Routes>
        <Route path="/" element={<PowerOfAttorneyPage />} />
        <Route path="/principals" element={<PoaPrincipalsPage />} />
        <Route path="/matters" element={<main className="mx-auto max-w-5xl p-4"><header className="mb-4 flex flex-wrap justify-between gap-3"><h1 className="text-xl font-bold">委任事項マスタ</h1></header><PoaMatterMasterPage onDirtyChange={setDirty} /></main>} />
        <Route path="/history" element={<main className="mx-auto max-w-5xl p-4"><AuditLogPage /></main>} />
        <Route path="*" element={<main className="p-6"><h1>ページが見つかりません</h1><NavLink to="/">委任状に戻る</NavLink></main>} />
      </Routes>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter basename="/power-of-attorney"><App /></BrowserRouter></StrictMode>,
);
