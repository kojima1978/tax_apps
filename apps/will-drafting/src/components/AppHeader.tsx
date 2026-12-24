'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ReactNode } from 'react';
// 選択のダイアログを body 直下へ出す部品なので、サーバーでは描けない
const OperatorPicker = dynamic(() => import('@/src/shared/staff-directory/OperatorPicker').then((module) => module.OperatorPicker), { ssr: false });

export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-white px-4 py-2">
      {/* ポータルは basePath の外なので Link は使えない */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="text-sm text-slate-600 hover:underline">ポータル</a>
      <Link href="/" className="text-base font-bold">遺言書作成補助</Link>
      <nav className="flex gap-3 text-sm"><Link href="/" className="hover:underline">案件一覧</Link><Link href="/masters/clauses" className="hover:underline">定型文</Link></nav>
      {children}
      <div className="ml-auto"><OperatorPicker usage="印刷の控えに、操作した人として残ります" /></div>
    </div>
  );
}
