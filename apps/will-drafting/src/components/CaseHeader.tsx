'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { api, downloadJson, messageOf } from '@/src/lib/api';
import { CASE_TABS, tabMark } from '@/src/lib/case-tabs';
import { exportFileName } from '@/src/lib/export-filename';
import { dateTimeText } from '@/src/lib/format';
import { METHODS, type CaseRecord } from '@/src/lib/schema';
import { AppHeader } from './AppHeader';
import { useCase, type SaveState } from './case-context';

const SAVE_LABEL: Record<SaveState, string> = { saved: '保存済み', dirty: '未保存', saving: '保存中…', error: '保存できません', conflict: '保存を止めています' };

export function CaseHeader() {
  const { id, body, checks, updatedAt, saveState, saveError, save, reload } = useCase();
  const pathname = usePathname();
  const [reloadError, setReloadError] = useState('');
  const [exportError, setExportError] = useState('');
  const exportCase = async () => {
    setExportError('');
    if (await save() === null) return;
    try { downloadJson(exportFileName(body.testator.name, 'json'), await api<CaseRecord>(`/cases/${id}`)); } catch (error) { setExportError(messageOf(error)); }
  };
  return (
    <header className="no-print sticky top-0 z-20 bg-white shadow-sm">
      <AppHeader />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pt-1.5">
        <span className="text-xl font-bold">{body.testator.name || '（氏名 未入力）'}</span>
        <span><span className="hint mr-1.5">担当</span>{body.staffName || '未設定'}</span>
        <span><span className="hint mr-1.5">方式</span>{METHODS[body.method]}</span>
        <span className={`ml-auto ${saveState === 'error' || saveState === 'conflict' ? 'badge badge-warn' : 'hint'}`} role="status">{SAVE_LABEL[saveState]}（最終保存 {dateTimeText(updatedAt)}）</span>
        {(saveState === 'dirty' || saveState === 'error') && <button type="button" className="btn btn-small" onClick={() => void save()}>いま保存</button>}
        <button type="button" className="btn btn-small" onClick={() => void exportCase()}>案件を書き出す</button>
        {exportError && <span className="error">{exportError}</span>}
      </div>
      {saveState === 'conflict' && (
        <div className="notice mx-4 mt-2 flex flex-wrap items-center gap-3">
          <span>{saveError}。この画面の入力はまだ残っていますが、保存されません。必要なところを控えてから読み直してください。</span>
          <button type="button" className="btn btn-small" onClick={() => {
            if (window.confirm('この画面の未保存の入力を捨てて、保存されている内容を読み直します。')) reload().catch((error) => setReloadError(messageOf(error)));
          }}>読み直す</button>
          {reloadError}
        </div>
      )}
      {saveState === 'error' && <p className="error mx-4 mt-2">{saveError}。入力は画面に残っています。</p>}
      <nav className="mt-1 flex overflow-x-auto border-b px-2">
        {CASE_TABS.map(({ tab, label, withClient }) => {
          const current = pathname.includes(`/${tab}`);
          const mark = tabMark(tab, body, checks);
          return (
            <Link key={tab} href={`/cases/${id}/${tab}`} aria-current={current ? 'page' : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3 py-2 ${current ? 'border-teal-700 font-bold text-teal-800' : 'border-transparent hover:bg-slate-50'}`}>
              {withClient && <span className="rounded border border-teal-600 px-1 text-xs font-normal text-teal-800">面談</span>}{label}{mark && <span className={`badge !px-1.5 !text-xs ${mark.attention ? 'badge-warn' : ''}`}>{mark.text}</span>}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
