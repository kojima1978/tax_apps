import { useState } from 'react';
import { FolderOpen, Plus, X } from 'lucide-react';
import { DialogOverlay } from '@/components/ui/ConfirmDialog';
import type { SavedCase } from '@/utils/caseWorkspace';

type Props = {
  cases: SavedCase[];
  activeId: string | null;
  clientName: string;
  categories: string[];
  onOpen: (id: string | null) => boolean;
  onCreate: (title: string, included: string[] | null) => boolean;
  onClose: () => void;
};

const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:hover:bg-slate-700';

export function CaseWorkspaceDialog({ cases, activeId, clientName, categories, onOpen, onCreate, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'list' | 'new' | 'copy'>('list');
  const [included, setIncluded] = useState(categories);
  const [error, setError] = useState(false);
  const complete = (success: boolean) => { if (success) onClose(); else setError(true); };
  const changeMode = (next: 'new' | 'copy') => {
    setMode(next);
    setTitle(next === 'copy' ? clientName : '');
    setError(false);
  };
  const filtered = [...cases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).filter(item => `${item.title} ${item.clientName} ${item.deceasedName}`.includes(query.trim()));
  const hasAssetCategories = categories.some(name => name.includes('現金預金')) && categories.some(name => name.includes('不動産'));
  const baseCategories = /マイナンバー|身分関係|現金預金|債務|贈与|^その他$/;
  return <div className="no-print"><DialogOverlay labelledBy="case-workspace-title" onClose={onClose} maxWidth="w-full max-w-3xl">
    <div className="flex max-h-[82vh] flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="case-workspace-title" className="text-xl font-bold">案件管理</h2>
        <button type="button" onClick={onClose} className={button} aria-label="閉じる"><X size={18} /></button>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">選択した案件はこのブラウザに自動保存されます。</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">保存先にアクセスできません。作業を続ける前にファイル保存で控えを作成してください。</p>}
      {mode === 'list' ? <>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800" onClick={() => changeMode('new')}><Plus size={16} />新規案件</button>
          <button type="button" className={button} onClick={() => changeMode('copy')}>現在の内容を別案件として保存</button>
          <button type="button" className={button} disabled={!activeId} onClick={() => complete(onOpen(null))}>下書きに戻る</button>
        </div>
        <input type="search" aria-label="案件を検索" placeholder="案件名・依頼者名・被相続人名" value={query} onChange={event => setQuery(event.target.value)} className="min-h-11 rounded-lg border border-slate-300 bg-transparent px-3 text-sm dark:border-slate-600" />
        <div className="min-h-0 flex-1 space-y-2 overflow-auto">
          {filtered.length === 0 && <p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500 dark:bg-slate-700">{query ? '該当する案件がありません。' : '保存された案件はありません。'}</p>}
          {filtered.map(item => <button key={item.id} type="button" onClick={() => complete(onOpen(item.id))} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:bg-emerald-50 dark:hover:bg-slate-700 ${activeId === item.id ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-600'}`}>
            <FolderOpen size={20} className="shrink-0 text-emerald-700" /><span className="min-w-0 flex-1"><strong className="block break-words">{item.title}{activeId === item.id && '（作業中）'}</strong><span className="block text-xs text-slate-500 dark:text-slate-400">{item.clientName || '依頼者未入力'} · {new Date(item.updatedAt).toLocaleString('ja-JP')}</span></span><span className="text-sm text-emerald-700 dark:text-emerald-300">開く</span>
          </button>)}
        </div>
      </> : <>
        <label className="text-sm font-bold">案件名<input autoFocus value={title} onChange={event => setTitle(event.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-transparent px-3 font-normal dark:border-slate-600" placeholder="例：山田様 相続税申告" /></label>
        {mode === 'new' && <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">初期テンプレートの対象カテゴリ</h3><div className="flex gap-2"><button type="button" className={button} onClick={() => setIncluded(categories)}>全て選択</button><button type="button" className={button} onClick={() => setIncluded([])}>全て解除</button></div></div>
          {hasAssetCategories && <div className="mb-3 flex flex-wrap gap-2" aria-label="財産構成テンプレート">
            <button type="button" className={button} onClick={() => setIncluded(categories.filter(name => baseCategories.test(name)))}>預貯金中心</button>
            <button type="button" className={button} onClick={() => setIncluded(categories.filter(name => baseCategories.test(name) || name.includes('不動産')))}>不動産あり</button>
            <button type="button" className={button} onClick={() => setIncluded(categories.filter(name => baseCategories.test(name) || /有価証券|生命保険|非上場株式/.test(name)))}>金融資産あり</button>
          </div>}
          <div className="grid gap-2 sm:grid-cols-2">{categories.map(name => <label key={name} className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm dark:border-slate-600"><input type="checkbox" checked={included.includes(name)} onChange={event => setIncluded(old => event.target.checked ? [...old, name] : old.filter(value => value !== name))} />{name}</label>)}</div>
          <p className="mt-2 text-xs text-slate-500">選ばないカテゴリは対象外になります。後から変更できます。</p>
        </div>}
        <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => setMode('list')}>戻る</button><button type="button" disabled={!title.trim() || (mode === 'new' && included.length === 0)} onClick={() => complete(onCreate(title, mode === 'new' ? included : null))} className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-40">{mode === 'new' ? '案件を作成' : '別案件として保存'}</button></div>
      </>}
    </div>
  </DialogOverlay></div>;
}
