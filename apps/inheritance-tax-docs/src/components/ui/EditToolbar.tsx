import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, FileSpreadsheet, ChevronsUpDown, ChevronsDownUp, RotateCcw, Download, Upload, Menu, Home, Trash2, BookOpen, FolderOpen, Undo2 } from 'lucide-react';
import { DOC_LIST_TYPE_LABELS, usesDeceasedName, type DocListType } from '@/constants';
import type { CompanyInfo } from '@/shared/staff-directory/company';
import { CompanyField } from './CompanyField';
import { APP_PAGES, REGISTER_LINKS } from '@/constants/navigation';

const control = 'inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';
const inputClass = 'min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
const navItem = 'flex min-h-11 items-center gap-3 px-4 py-2 text-sm font-medium hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:hover:bg-slate-700';
const NAV_LINKS = APP_PAGES.filter(page => page.to !== '/');

type EditToolbarProps = {
  docListType: DocListType;
  onDocListTypeChange: (type: DocListType) => void;
  targetYear: number;
  onTargetYearChange: (year: number) => void;
  clientName: string;
  onClientNameChange: (name: string) => void;
  deceasedName: string;
  onDeceasedNameChange: (name: string) => void;
  personInCharge: string;
  onPersonInChargeChange: (name: string) => void;
  onExpandAll: (expand: boolean) => void;
  onShowResetDialog: () => void;
  onJsonExport: () => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPrint: () => void;
  onOpenAcquisitionGuides: () => void;
  onExcelExport: () => void;
  hideSubmittedInPrint: boolean;
  toggleHideSubmitted: () => void;
  isExporting: boolean;
  trashCount: number;
  onOpenTrash: () => void;
  onCompanySwitched: (company: CompanyInfo) => void;
  caseTitle: string;
  saveStatus: string;
  saveError: boolean;
  onOpenCases: () => void;
  canUndo: boolean;
  onUndo: () => void;
};

export function EditToolbar({
  docListType, onDocListTypeChange, targetYear, onTargetYearChange, clientName, onClientNameChange,
  deceasedName, onDeceasedNameChange, personInCharge, onPersonInChargeChange,
  onExpandAll, onShowResetDialog, onJsonExport, onFileSelect, onPrint, onOpenAcquisitionGuides, onExcelExport,
  hideSubmittedInPrint, toggleHideSubmitted, isExporting, trashCount, onOpenTrash, onCompanySwitched,
  caseTitle, saveStatus, saveError, onOpenCases, canUndo, onUndo,
}: EditToolbarProps) {
  const [showNavMenu, setShowNavMenu] = useState(false);
  const navMenuRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const update = () => document.documentElement.style.setProperty('--document-toolbar-height', `${toolbar.offsetHeight}px`);
    const observer = new ResizeObserver(update);
    observer.observe(toolbar);
    update();
    return () => { observer.disconnect(); document.documentElement.style.removeProperty('--document-toolbar-height'); };
  }, []);
  useEffect(() => {
    if (!showNavMenu) return;
    const dismiss = (event: MouseEvent) => {
      if (!navMenuRef.current?.contains(event.target as Node)) setShowNavMenu(false);
    };
    document.addEventListener('mousedown', dismiss);
    return () => document.removeEventListener('mousedown', dismiss);
  }, [showNavMenu]);

  const caseFields = [
    { id: 'client-name', label: '依頼者名', value: clientName, onChange: onClientNameChange },
    ...(usesDeceasedName(docListType) ? [{ id: 'deceased-name', label: '被相続人名', value: deceasedName, onChange: onDeceasedNameChange }] : []),
    { id: 'person-in-charge', label: '担当者', value: personInCharge, onChange: onPersonInChargeChange },
  ];

  return <header ref={toolbarRef} className="no-print z-10 border-b border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:sticky lg:top-0">
    <div className="mx-auto max-w-7xl px-4 py-4 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <a href="/" className={control + ' lg:hidden'} aria-label="ポータルに戻る"><Home size={18} /></a>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">必要書類管理</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenCases} className={control}><FolderOpen size={17} aria-hidden="true" />案件管理</button>
          <button type="button" onClick={onPrint} className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            <Printer size={17} aria-hidden="true" />印刷プレビュー
          </button>
          {docListType === 'inheritance-tax' && <button type="button" onClick={onOpenAcquisitionGuides} className={control}><BookOpen size={17} aria-hidden="true" />取得案内</button>}
          <button type="button" onClick={onExcelExport} disabled={isExporting} className={control}><FileSpreadsheet size={17} aria-hidden="true" />{isExporting ? '出力中…' : 'Excel'}</button>
          <div className="relative lg:hidden" ref={navMenuRef} onKeyDown={event => { if (event.key === 'Escape') setShowNavMenu(false); }}>
            <button type="button" className={control} onClick={() => setShowNavMenu(open => !open)} aria-label="画面メニューを開く" aria-expanded={showNavMenu} aria-haspopup="menu"><Menu size={18} /></button>
            {showNavMenu && <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-800">
              {NAV_LINKS.map(link => <Link key={link.to} to={link.to} role="menuitem" className={navItem} onClick={() => setShowNavMenu(false)}><link.icon size={17} aria-hidden="true" />{link.label}</Link>)}
              <div className="my-1 border-t border-slate-200 dark:border-slate-700" role="separator" />
              {REGISTER_LINKS.map(link => <a key={link.href} href={link.href} target="_blank" rel="noopener" title={link.title} role="menuitem" className={navItem} onClick={() => setShowNavMenu(false)}><link.icon size={17} aria-hidden="true" />{link.label}</a>)}
            </div>}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/60" aria-label="案件情報">
        <label className="min-w-44 flex-1 text-xs font-bold text-slate-600 dark:text-slate-300">
          書類リスト種別
          <select className={inputClass + ' mt-1 font-bold'} value={docListType} onChange={event => onDocListTypeChange(event.target.value as DocListType)}>
            {(Object.entries(DOC_LIST_TYPE_LABELS) as [DocListType, string][]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {docListType === 'income-tax' && <label className="min-w-24 text-xs font-bold text-slate-600 dark:text-slate-300">対象年度
          <select className={inputClass + ' mt-1'} value={targetYear} onChange={event => onTargetYearChange(Number(event.target.value))}>
            {Array.from({ length: 7 }, (_, index) => new Date().getFullYear() + 1 - index).map(year => <option key={year} value={year}>{year}年</option>)}
          </select>
        </label>}
        <CompanyField onSwitched={onCompanySwitched} />
        {caseFields.map(field => <label key={field.id} className="min-w-36 flex-1 text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor={'case-' + field.id}>{field.label}
          <input id={'case-' + field.id} type="text" className={inputClass + ' mt-1 font-normal'} value={field.value} onChange={event => field.onChange(event.target.value)} />
        </label>)}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-1 min-w-0 text-xs"><strong className="block max-w-64 truncate text-slate-700 dark:text-slate-100" title={caseTitle}>{caseTitle}</strong><span role="status" className={saveError ? 'text-red-700 dark:text-red-300' : 'text-slate-500 dark:text-slate-400'}>{saveStatus}</span></div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">印刷対象
            <select className={control} value={hideSubmittedInPrint ? 'remaining' : 'all'} onChange={event => { if (hideSubmittedInPrint !== (event.target.value === 'remaining')) toggleHideSubmitted(); }}>
              <option value="all">全書類</option><option value="remaining">未提出のみ</option>
            </select>
          </label>
          <button type="button" className={control} onClick={onJsonExport}><Download size={16} aria-hidden="true" />ファイルに保存</button>
          <label className={control + ' cursor-pointer focus-within:ring-2 focus-within:ring-emerald-500'}><Upload size={16} aria-hidden="true" />ファイルを読込
            <input type="file" accept=".json" onChange={onFileSelect} className="sr-only" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" aria-label="リスト操作">
          <button type="button" className={control} onClick={onUndo} disabled={!canUndo} title="直前の書類操作を取り消す (Ctrl+Z)"><Undo2 size={16} aria-hidden="true" />元に戻す</button>
          <button type="button" className={control} onClick={() => onExpandAll(true)} title="すべて展開" aria-label="すべて展開"><ChevronsUpDown size={16} aria-hidden="true" />展開</button>
          <button type="button" className={control} onClick={() => onExpandAll(false)} title="すべて折りたたみ" aria-label="すべて折りたたみ"><ChevronsDownUp size={16} aria-hidden="true" />折りたたみ</button>
          <button type="button" className={control} onClick={onShowResetDialog}><RotateCcw size={16} aria-hidden="true" />リセット</button>
          <button type="button" className={control} onClick={onOpenTrash} aria-label={`ゴミ箱（削除した書類・カテゴリ ${trashCount}件）`}><Trash2 size={16} aria-hidden="true" />ゴミ箱{trashCount > 0 && <span className="rounded-full bg-slate-200 px-1.5 text-xs text-slate-700">{trashCount}</span>}</button>
        </div>
      </div>
    </div>
  </header>;
}
