import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText, FileSpreadsheet, FileIcon, Download, ExternalLink,
  ArrowLeft, Home, Plus, Pencil, Trash2, GripVertical, X, Upload, Printer,
} from 'lucide-react';
import { useOverlayDismiss } from '@/hooks/useOverlayDismiss';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useCompanyInfo, type CompanyInfo } from '@/shared/staff-directory/company';
import { CompanyField } from '@/components/ui/CompanyField';
import { selectedOperatorHeaders } from '@/shared/staff-directory/operator';
import { ResourcePreview } from './ResourcePreview';

// --- Types ---

type Resource = {
  id: number;
  title: string;
  description: string;
  filename: string | null;
  url: string | null;
  sort_order: number;
  company_ids: number[];
};
// --- API helpers ---

const BASE = '/inheritance-tax-docs/api/resources/';

async function fetchResources(companyId: number | null = null): Promise<Resource[]> {
  const search = companyId === null ? '' : `?companyId=${encodeURIComponent(String(companyId))}`;
  const res = await fetch(`${BASE}${search}`);
  if (!res.ok) throw new Error('参考資料の取得に失敗しました');
  return res.json();
}

async function createResource(form: FormData): Promise<Resource> {
  const res = await fetch(BASE, { method: 'POST', headers: selectedOperatorHeaders(), body: form });
  if (!res.ok) throw new Error((await res.json()).error ?? '登録に失敗しました');
  return res.json();
}

async function updateResource(id: number, form: FormData): Promise<Resource> {
  const res = await fetch(`${BASE}${id}/`, { method: 'PUT', headers: selectedOperatorHeaders(), body: form });
  if (!res.ok) throw new Error((await res.json()).error ?? '更新に失敗しました');
  return res.json();
}

async function deleteResource(id: number): Promise<void> {
  const res = await fetch(`${BASE}${id}/`, { method: 'DELETE', headers: selectedOperatorHeaders() });
  if (!res.ok) throw new Error((await res.json()).error ?? '削除に失敗しました');
}

async function reorderResources(ids: number[]): Promise<void> {
  await fetch(`${BASE}reorder`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...selectedOperatorHeaders() },
    body: JSON.stringify({ ids }),
  });
}

// --- Icon helper ---

const EXT_ICONS: Record<string, typeof FileText> = {
  xlsx: FileSpreadsheet,
  xls: FileSpreadsheet,
  doc: FileIcon,
  docx: FileIcon,
};

function getIcon(resource: Resource) {
  if (!resource.filename) return FileText;
  const ext = resource.filename.split('.').pop() ?? '';
  return EXT_ICONS[ext] ?? FileText;
}

// --- Sortable Card ---

function SortableResourceCard({
  resource, basePath, index, companies, readOnly, onEdit, onDelete, onPreview,
}: {
  resource: Resource;
  basePath: string;
  index: number;
  companies: CompanyInfo[];
  readOnly: boolean;
  onEdit: (r: Resource) => void;
  onDelete: (r: Resource) => void;
  onPreview: (r: Resource) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: resource.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isExternal = !!resource.url;
  const Icon = getIcon(resource);
  const href = isExternal
    ? resource.url!
    : resource.filename ? `${basePath}files/${encodeURIComponent(resource.filename)}` : undefined;
  const isUnavailable = href === undefined;
  const canPreview = !isExternal && !!resource.filename && /\.(pdf|png|jpe?g|xlsx?|docx?|pptx?|csv|txt)$/i.test(resource.filename);

  return (
    <div ref={setNodeRef} style={style} className="group flex flex-wrap sm:flex-nowrap items-start gap-3 p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm hover:shadow-md transition-all">
      {!readOnly && (
        <button
          {...attributes}
          {...listeners}
          className="flex-shrink-0 flex items-center justify-center min-w-6 min-h-6 cursor-grab active:cursor-grabbing text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          tabIndex={-1}
          aria-label="ドラッグして並び替え"
          title="ドラッグして並び替え"
        >
          <GripVertical className="w-4 h-4" />
        </button>
      )}

      <a
        href={href}
        aria-disabled={isUnavailable}
        onClick={isUnavailable ? (event) => event.preventDefault() : canPreview ? (event) => { event.preventDefault(); onPreview(resource); } : undefined}
        {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : { download: resource.filename })}
        className={`flex-1 flex items-start gap-3 min-w-[180px] ${isUnavailable ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
          <Icon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            <span className="inline-flex items-center justify-center w-5 h-5 mr-1.5 rounded bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 text-xs font-bold leading-none">{index}</span>
            {resource.title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{resource.description}</p>
          {isUnavailable && <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">資料元を確認してください</p>}
          {!readOnly && <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">公開範囲: {resource.company_ids.length === 0 ? '全社共通' : resource.company_ids.map((id) => companies.find((company) => company.id === id)?.name ?? `会社ID ${id}`).join('、')}</p>}
        </div>
        <div className="flex-shrink-0 self-center text-slate-500 dark:text-slate-400">
          {isExternal ? <ExternalLink className="w-4 h-4" /> : canPreview ? <Printer className="w-4 h-4" /> : <Download className="w-4 h-4" />}
        </div>
      </a>

      {!isExternal && !isUnavailable && <div className="flex shrink-0 flex-wrap items-center gap-2">
        {canPreview && <button onClick={() => onPreview(resource)} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-800" aria-label={`${resource.title}を表示・印刷`}><Printer className="h-4 w-4" aria-hidden="true" />表示・印刷</button>}
        <a href={href} download={resource.filename ?? ''} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700" aria-label={`${resource.title}をダウンロード`} title="ダウンロード"><Download className="h-4 w-4" aria-hidden="true" /></a>
      </div>}

      {/* キーボード操作でも表示されるよう focus-within を併用 */}
      {!readOnly && <div className="flex-shrink-0 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button onClick={() => onEdit(resource)} className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50" title="編集" aria-label={`${resource.title}を編集`}>
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button onClick={() => onDelete(resource)} className="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50" title="削除" aria-label={`${resource.title}を削除`}>
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>}
    </div>
  );
}

// --- Form Modal ---

export function ResourceFormModal({
  resource, companies, onClose, onSaved, initialFile, initialTitle,
}: {
  resource: Resource | null; // null = create
  companies: Array<CompanyInfo & { id: number }>;
  onClose: () => void;
  onSaved: () => void;
  initialFile?: File;
  initialTitle?: string;
}) {
  const [title, setTitle] = useState(resource?.title ?? initialTitle ?? '');
  const [description, setDescription] = useState(resource?.description ?? '');
  const [url, setUrl] = useState(resource?.url ?? '');
  const [mode, setMode] = useState<'file' | 'url'>(resource?.url ? 'url' : 'file');
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [companyIds, setCompanyIds] = useState<number[]>(resource?.company_ids ?? []);
  const fileRef = useRef<HTMLInputElement>(null);
  const dismiss = useOverlayDismiss(onClose);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError('タイトルは必須です'); return; }
    if (mode === 'url') {
      try {
        const parsed = new URL(url.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error();
      } catch {
        setError('外部リンクはhttp://またはhttps://で指定してください');
        return;
      }
    } else if (!file && !resource?.filename) {
      setError('ファイルを選択してください');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const form = new FormData();
      form.append('title', title.trim());
      form.append('description', description.trim());
      form.append('companyIds', JSON.stringify(companyIds));
      if (mode === 'url') {
        form.append('url', url.trim());
        if (resource?.filename) form.append('removeFile', 'true');
      } else {
        if (file) form.append('file', file);
      }
      if (resource) {
        await updateResource(resource.id, form);
      } else {
        await createResource(form);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" {...dismiss}>
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md p-6 space-y-4"
      >
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
            {resource ? '参考資料を編集' : '参考資料を追加'}
          </h2>
          <button type="button" onClick={onClose} className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" aria-label="閉じる">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 dark:bg-red-950/50 rounded p-2">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">タイトル *</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm"
            autoFocus
          />
        </div>

        <fieldset className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <legend className="px-1 text-sm font-medium">公開範囲</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="radio" checked={companyIds.length === 0} onChange={() => setCompanyIds([])} className="h-4 w-4 accent-emerald-600" />全社共通</label>
          <div className="grid gap-1 sm:grid-cols-2">{companies.map((company) => <label key={company.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={companyIds.includes(company.id)} onChange={(event) => setCompanyIds((current) => event.target.checked ? [...current, company.id] : current.filter((id) => id !== company.id))} className="h-4 w-4 accent-emerald-600" />{company.name}</label>)}</div>
          <p className="mt-1 text-xs text-slate-500">会社を1件以上選ぶと指定会社限定になります。</p>
        </fieldset>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">説明</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm resize-y"
          />
        </div>

        <div>
          <div className="flex gap-2 mb-2">
            <button
              type="button"
              onClick={() => setMode('file')}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${mode === 'file' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600'}`}
            >
              ファイル
            </button>
            <button
              type="button"
              onClick={() => setMode('url')}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${mode === 'url' ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700' : 'bg-slate-50 dark:bg-slate-700 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-600'}`}
            >
              外部リンク
            </button>
          </div>

          {mode === 'file' ? (
            <div>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.docx,.doc,.pptx,.ppt,.csv,.txt,.zip,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-500 dark:text-slate-400 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors w-full justify-center"
              >
                <Upload className="w-4 h-4" />
                {file ? file.name : resource?.filename ?? 'ファイルを選択'}
              </button>
            </div>
          ) : (
            <input
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm"
            />
          )}
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-500 text-white rounded-lg font-bold text-sm transition-colors"
          >
            {saving ? '保存中...' : resource ? '更新' : '登録'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-400 text-sm hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            キャンセル
          </button>
        </div>
      </form>
    </div>
  );
}

// --- Confirm Dialog ---

function ConfirmDeleteDialog({
  resource, onClose, onConfirmed,
}: {
  resource: Resource;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const dismiss = useOverlayDismiss(onClose);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteResource(resource.id);
      onConfirmed();
      onClose();
    } catch {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" {...dismiss}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">削除確認</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          「{resource.title}」を非表示にしますか？履歴から復元できます。
        </p>
        <div className="flex gap-2">
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="flex-1 py-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-400 text-white rounded-lg font-bold text-sm"
          >
            {deleting ? '削除中...' : '削除'}
          </button>
          <button onClick={onClose} className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-400 text-sm">
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Main Page ---

export const ResourcesPage = ({ embedded = false, readOnly = false }: { embedded?: boolean; readOnly?: boolean }) => {
  const basePath = '/inheritance-tax-docs/';
  const { company, companies, status: companyStatus } = useCompanyInfo();
  const selectableCompanies = companies.filter((item): item is CompanyInfo & { id: number } => item.id !== null);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editTarget, setEditTarget] = useState<Resource | null | undefined>(undefined); // undefined=closed, null=create
  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);
  const [previewTarget, setPreviewTarget] = useState<Resource | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const load = useCallback(async () => {
    if (readOnly && companyStatus === 'loading') return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchResources(readOnly ? company.id : null);
      setResources(data);
    } catch (error) {
      setResources([]);
      setLoadError(error instanceof Error ? error.message : '参考資料の取得に失敗しました');
    } finally {
      setLoading(false);
    }
  }, [company.id, companyStatus, readOnly]);

  useEffect(() => { load(); }, [load]);

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = resources.findIndex((r) => r.id === active.id);
    const newIndex = resources.findIndex((r) => r.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const newOrder = arrayMove(resources, oldIndex, newIndex);
    setResources(newOrder);
    await reorderResources(newOrder.map((r) => r.id));
  }, [resources]);

  return (
    <div className="w-full animate-fade-in">
      {!embedded && <div className="sticky top-0 z-10 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {/* PCは固定サイドバーを使う。サイドバーが消える狭い画面だけ戻り先を表示する。 */}
              <nav className="flex items-center gap-1 lg:hidden" aria-label="戻り先">
                <a href="/" className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-emerald-400" title="ポータルに戻る" aria-label="ポータルに戻る">
                  <Home className="h-5 w-5" aria-hidden="true" />
                </a>
                <Link to="/" className="flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-emerald-400" title="書類リストに戻る">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span className="text-sm font-medium">書類リスト</span>
                </Link>
              </nav>
              <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{readOnly ? '参考資料' : '参考資料マスタ'}</h1>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {/* 参考資料は会社ごとに違うため、対象会社をヘッダー右端に固定する。 */}
              {readOnly && <CompanyField />}
              {!readOnly && <button
                onClick={() => setEditTarget(null)}
                className="flex items-center gap-1 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> 追加
              </button>}
            </div>
          </div>
        </div>
      </div>}

      <div className={embedded ? '' : 'p-4 md:px-8 md:py-6'}>
        <div className="max-w-4xl mx-auto">
          <Link to="/resources/guideline" className="mb-3 flex min-h-11 items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            <span><strong className="block">相続対策の基本ガイドライン</strong><span className="text-sm">本文の編集・保存・印刷／PDF保存</span></span>
            <FileText className="h-6 w-6 shrink-0" aria-hidden="true" />
          </Link>
          <Link to="/resources/strategy-table" className="mb-5 flex min-h-11 items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            <span><strong className="block">相続税対策の一覧表を作成</strong><span className="text-sm">10項目のサンプル・表の取り込み・Excel出力・参考資料への登録</span></span>
            <FileSpreadsheet className="h-6 w-6 shrink-0" aria-hidden="true" />
          </Link>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
              {readOnly
                ? '対象会社で利用できる案内資料、ひな形、チェックシート、外部リンクを表示しています。'
                : '案内資料、ひな形、チェックシート、外部リンクを共通マスタとして登録します。ドラッグで表示順を変更できます。'}
            </p>
            {embedded && !readOnly && (
              <button
                onClick={() => setEditTarget(null)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <Plus className="h-4 w-4" />参考資料を追加
              </button>
            )}
          </div>

          {loading ? (
            <p className="text-center text-slate-500 dark:text-slate-400 py-10">読み込み中...</p>
          ) : loadError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-900 dark:bg-red-950/40">
              <p className="text-sm font-medium text-red-700 dark:text-red-300">{loadError}</p>
              <button onClick={() => void load()} className="mt-3 min-h-11 cursor-pointer rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 transition-colors hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-500 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950">再読み込み</button>
            </div>
          ) : resources.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-slate-500 dark:text-slate-400 mb-4">{readOnly ? 'この会社で利用できる参考資料はありません' : '参考資料がありません'}</p>
              {!readOnly && <button onClick={() => setEditTarget(null)} className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-sm font-bold transition-colors">
                最初の参考資料を追加
              </button>}
            </div>
          ) : readOnly ? (
            <div className="grid gap-3">
              {resources.map((resource, i) => (
                <SortableResourceCard key={resource.id} resource={resource} basePath={basePath} index={i + 1} companies={companies} readOnly onEdit={() => {}} onDelete={() => {}} onPreview={setPreviewTarget} />
              ))}
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={resources.map((r) => r.id)} strategy={verticalListSortingStrategy}>
                <div className="grid gap-3">
                  {resources.map((resource, i) => (
                    <SortableResourceCard
                      key={resource.id}
                      resource={resource}
                      basePath={basePath}
                      index={i + 1}
                      companies={companies}
                      readOnly={false}
                      onEdit={(r) => setEditTarget(r)}
                      onDelete={(r) => setDeleteTarget(r)}
                      onPreview={setPreviewTarget}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>

      {previewTarget && <ResourcePreview resource={previewTarget} onClose={() => setPreviewTarget(null)} />}
      {editTarget !== undefined && (
        <ResourceFormModal
          resource={editTarget}
          companies={selectableCompanies}
          onClose={() => setEditTarget(undefined)}
          onSaved={load}
        />
      )}

      {deleteTarget && (
        <ConfirmDeleteDialog
          resource={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirmed={load}
        />
      )}
    </div>
  );
};
