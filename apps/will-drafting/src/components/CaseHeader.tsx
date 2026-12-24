'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { api, downloadJson, messageOf } from '@/src/lib/api';
import type { CaseTab } from '@/src/lib/checks';
import { exportFileName } from '@/src/lib/export-filename';
import { dateTimeText } from '@/src/lib/format';
import { METHODS, type CaseBody, type CaseRecord } from '@/src/lib/schema';
import { AppHeader } from './AppHeader';
import { useCase, type SaveState } from './case-context';

const TABS: { tab: CaseTab; label: string; isEmpty: (body: CaseBody) => boolean }[] = [
  { tab: 'family', label: '① 家族関係', isEmpty: (body) => body.persons.length === 0 },
  { tab: 'assets', label: '② 財産', isEmpty: (body) => body.assets.length === 0 },
  { tab: 'allocation', label: '③ 分け方', isEmpty: (body) => body.dispositions.length === 0 },
  { tab: 'check', label: '④ 確認', isEmpty: () => false },
  { tab: 'draft', label: '⑤ 文案と印刷', isEmpty: () => false },
];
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 pt-2">
        <span className="text-lg font-bold">{body.testator.name || '（氏名 未入力）'}</span>
        <span>担当: {body.staffName || '未設定'}</span>
        <span>方式: {METHODS[body.method]}</span>
        <span className="hint" role="status">{SAVE_LABEL[saveState]}（最終保存 {dateTimeText(updatedAt)}）</span>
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
        {TABS.map(({ tab, label, isEmpty }) => {
          const current = pathname.includes(`/${tab}`);
          const mark = isEmpty(body) ? '未入力' : checks.some((item) => item.tab === tab && item.level === 'fix') ? '確認あり' : '';
          return (
            <Link key={tab} href={`/cases/${id}/${tab}`} aria-current={current ? 'page' : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 ${current ? 'border-teal-700 font-bold text-teal-800' : 'border-transparent hover:bg-slate-50'}`}>
              {label}{mark && <span className={`rounded px-1.5 text-xs font-normal ${mark === '未入力' ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-900'}`}>{mark}</span>}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
