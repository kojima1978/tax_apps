'use client';

import { useEffect, useRef, useState } from 'react';
import { api, downloadJson, messageOf } from '@/src/lib/api';
import { exportFileName } from '@/src/lib/export-filename';
import { dateTimeText } from '@/src/lib/format';
import { METHODS, type CaseRecord } from '@/src/lib/schema';
import { AppHeader } from './AppHeader';
import { CaseTopNav } from './CaseNav';
import { useCase, type SaveState } from './case-context';

const SAVE_LABEL: Record<SaveState, string> = { saved: '保存済み', dirty: '未保存', saving: '保存中…', error: '保存できません', conflict: '保存を止めています' };

export function CaseHeader() {
  const { id, body, updatedAt, saveState, saveError, save, reload } = useCase();
  const header = useRef<HTMLElement>(null);
  const [reloadError, setReloadError] = useState('');
  const [exportError, setExportError] = useState('');
  // 高さは知らせの有無や折り返しで変わる。サイドバーと、欄へ移るときの止まる位置に使う
  useEffect(() => {
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--case-header', `${header.current?.offsetHeight ?? 0}px`));
    if (header.current) observer.observe(header.current);
    return () => { observer.disconnect(); root.style.removeProperty('--case-header'); };
  }, []);
  const exportCase = async () => {
    setExportError('');
    if (await save() === null) return;
    try { downloadJson(exportFileName(body.testator.name, 'json'), await api<CaseRecord>(`/cases/${id}`)); } catch (error) { setExportError(messageOf(error)); }
  };
  return (
    <header ref={header} className="no-print sticky top-0 z-20 border-b bg-white shadow-sm">
      <AppHeader>
        <span className="max-w-[16em] truncate border-l pl-4 text-lg font-bold">{body.testator.name || '（氏名 未入力）'}</span>
        <span className="whitespace-nowrap"><span className="hint mr-1.5">担当</span>{body.staffName || '未設定'}</span>
        <span className="whitespace-nowrap"><span className="hint mr-1.5">方式</span>{METHODS[body.method]}</span>
        <span className={`ml-auto ${saveState === 'error' || saveState === 'conflict' ? 'badge badge-warn' : 'hint'}`} role="status" title={`最終保存 ${dateTimeText(updatedAt)}`}>{SAVE_LABEL[saveState]}{saveState === 'saved' && ` ${dateTimeText(updatedAt).slice(5)}`}</span>
        {(saveState === 'dirty' || saveState === 'error') && <button type="button" className="btn btn-small" onClick={() => void save()}>いま保存</button>}
        <button type="button" className="btn btn-small" onClick={() => void exportCase()}>案件を書き出す</button>
      </AppHeader>
      {exportError && <p className="error mx-4 my-2">{exportError}</p>}
      {saveState === 'conflict' && (
        <div className="notice mx-4 my-2 flex flex-wrap items-center gap-3">
          <span>{saveError}。この画面の入力はまだ残っていますが、保存されません。必要なところを控えてから読み直してください。</span>
          <button type="button" className="btn btn-small" onClick={() => {
            if (window.confirm('この画面の未保存の入力を捨てて、保存されている内容を読み直します。')) reload().catch((error) => setReloadError(messageOf(error)));
          }}>読み直す</button>
          {reloadError}
        </div>
      )}
      {saveState === 'error' && <p className="error mx-4 my-2">{saveError}。入力は画面に残っています。</p>}
      <CaseTopNav />
    </header>
  );
}
