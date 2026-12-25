import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Download, ExternalLink, FileText, GripVertical, Landmark, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { selectedOperatorHeaders } from '@/shared/staff-directory/operator';
import { FinancialPdfPreview } from './FinancialPdfPreview';
import { createFinancialZip, safeArchiveName } from '@/utils/powerOfAttorney/financialZip';
import { findInstitutionError, isInstitutionChanged, type InstitutionError, type InstitutionField } from '@/utils/powerOfAttorney/institutionForm';
import { matchesInstitution } from '@/utils/powerOfAttorney/institutionSearch';
import { filledProcedureTypes } from '@/utils/powerOfAttorney/procedureStatus';
import { warekiFromIsoDate } from '@/utils/powerOfAttorney/wareki';
import {
  INSTITUTION_TYPES, PROCEDURE_FIELDS, PROCEDURE_TYPES, REGIONS, emptyInstitution, emptyProcedure,
  type Institution, type InstitutionInput, type ProcedureType,
} from '@/constants/financialProcedures';

const API = '/power-of-attorney/api/financial-procedures';
const FIELD = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
// 下に留めた保存の帯に隠れない位置まで送る
const FORM_FIELD = `${FIELD} mt-1 scroll-mt-4 scroll-mb-24 aria-invalid:border-red-600`;
const BUTTON = 'poa-secondary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-50';
const PRIMARY = 'poa-primary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
const LINK = 'inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 underline underline-offset-2';
type Pdf = { id: number; procedureType: ProcedureType; filename: string; category: 'document' | 'example'; mimeType: string; displayName: string; version: number; sortOrder: number };
type ProcedureLink = { id: number; procedureType: ProcedureType; url: string; displayName: string; version: number; sortOrder: number };
type LinkCategory = Pdf['category'];
type ResourceItem = { kind: 'file'; item: Pdf } | { kind: 'link'; item: ProcedureLink };
type ResourceDrag = { category: LinkCategory; source: string; target?: string; after?: boolean };
const resourceKey = ({ kind, item }: ResourceItem) => `${kind}:${item.id}`;
type PendingFile = { id: number; file: File; name: string; error?: string };
type LinkForm = { url: string; name: string; editing?: ProcedureLink };
const emptyLinkForm = (): LinkForm => ({ url: '', name: '' });

async function request<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error ?? '処理できませんでした。時間をおいてお試しください。');
  return data as T;
}

const fieldId = (field: InstitutionField) => `financial-${field}`;
/** 描き直したあとで欄へ移る（タブの切替や折りたたみを開いてからでないと欄が無い） */
const focusLater = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
/** 日付は和暦を先に、西暦を括弧で添える（読めない値はそのまま） */
const dateLabel = (iso: string) => {
  const wareki = warekiFromIsoDate(iso);
  return wareki ? `${wareki}（${iso.replaceAll('-', '/')}）` : iso;
};
/** カレンダーの欄の下に和暦を出す（選んだ日を和暦で確かめられるように） */
const WarekiHint = ({ iso }: { iso: string }) => {
  const wareki = warekiFromIsoDate(iso);
  return wareki ? <span className="mt-1 block text-xs font-normal text-slate-600">{wareki}</span> : null;
};

export function FinancialProceduresPage({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const [records, setRecords] = useState<Institution[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [kind, setKind] = useState('');
  // 手続き情報を入れた金融機関だけに絞る（80件の大半は未登録で、入れたものを探しにくかった）
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [type, setType] = useState<ProcedureType>('balance');
  const [draft, setDraft] = useState<InstitutionInput | Institution>();
  // 編集を始めたときの内容。変えていなければ、やめるときに確認しない
  const [draftBase, setDraftBase] = useState<InstitutionInput>();
  const [fieldError, setFieldError] = useState<InstitutionError>();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const [pdfs, setPdfs] = useState<Pdf[]>([]);
  const [resourceDrag, setResourceDrag] = useState<ResourceDrag>();
  const [selectedResources, setSelectedResources] = useState<Record<LinkCategory, string[]>>({ document: [], example: [] });
  const [editingPdf, setEditingPdf] = useState<Pdf>();
  const [pdfName, setPdfName] = useState('');
  const [pendingFiles, setPendingFiles] = useState<Record<LinkCategory, PendingFile[]>>({ document: [], example: [] });
  const nextPendingFileId = useRef(0);
  const [fileDropCategory, setFileDropCategory] = useState<LinkCategory>();
  const [uploadProgress, setUploadProgress] = useState<{ category: LinkCategory; current: number; total: number }>();
  const [downloadProgress, setDownloadProgress] = useState<{ current: number; total: number }>();
  const [links, setLinks] = useState<Record<LinkCategory, ProcedureLink[]>>({ document: [], example: [] });
  const [linkForms, setLinkForms] = useState<Record<LinkCategory, LinkForm>>({ document: emptyLinkForm(), example: emptyLinkForm() });
  const [preview, setPreview] = useState<Pdf>();
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  // 添付・削除の進み具合と結果を PDF の欄で知らせる（添付中も見た目が変わらず、終わっても何も出なかった）
  const [pdfWork, setPdfWork] = useState<'uploading' | 'deleting'>();
  const [pdfNotice, setPdfNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try { setRecords(await request<Institution[]>('', { signal })); }
    catch (err) { if (!signal?.aborted) setError((err as Error).message); }
    finally { if (!signal?.aborted) setLoading(false); }
  };
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  const matchesFilter = (item: Institution) =>
    (!region || item.region === region) && (!kind || item.kind === kind) &&
    (!onlyFilled || filledProcedureTypes(item.procedures).length > 0) &&
    matchesInstitution(item, query);
  const filtered = records.filter(matchesFilter);
  const current = records.find(({ id }) => id === selectedId) ?? filtered[0];
  const currentId = current?.id;
  useEffect(() => {
    const controller = new AbortController();
    setPdfs([]);
    setLinks({ document: [], example: [] });
    setPreview(undefined);
    setPdfError('');
    setPdfNotice('');
    if (currentId === undefined) return;
    setPdfLoading(true);
    Promise.all([
      request<Pdf[]>(`/${currentId}/pdfs`, { signal: controller.signal }),
      request<ProcedureLink[]>(`/${currentId}/document-links`, { signal: controller.signal }),
      request<ProcedureLink[]>(`/${currentId}/example-links`, { signal: controller.signal }),
    ])
      .then(([files, document, example]) => { setPdfs(files); setLinks({ document, example }); })
      .catch((err: Error) => { if (!controller.signal.aborted) setPdfError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setPdfLoading(false); });
    return () => controller.abort();
  }, [currentId]);
  useEffect(() => { setLinkForms({ document: emptyLinkForm(), example: emptyLinkForm() }); setEditingPdf(undefined); setPdfName(''); setPendingFiles({ document: [], example: [] }); setFileDropCategory(undefined); setResourceDrag(undefined); setSelectedResources({ document: [], example: [] }); }, [currentId, type]);

  // 選んだ金融機関が一覧の枠の外にあるときだけ、一覧の中を送る（登録した直後は末尾に入る）
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('[aria-current="true"]');
    if (!list || !row) return;
    const frame = list.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (box.top < frame.top) list.scrollTop -= frame.top - box.top;
    else if (box.bottom > frame.bottom) list.scrollTop += box.bottom - frame.bottom;
  }, [currentId, records]);

  // 画面の切替・タブを閉じるときの確認は main.tsx が持つ
  const dirty = !!draft && !!draftBase && isInstitutionChanged(draftBase, draft);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const edit = (value: InstitutionInput | Institution, focus: InstitutionField) => {
    setError('');
    setMessage('');
    setFieldError(undefined);
    setDraftBase(value);
    setDraft(value);
    setDetailsOpen(!('id' in value));
    focusLater(fieldId(focus));
  };
  const change = (next: InstitutionInput | Institution) => {
    setDraft(next);
    setFieldError(undefined);
  };
  /** 編集を終えたら詳細の頭へ戻す（長いフォームの下で保存すると結果が画面の外に出ていた） */
  const showDetailTop = () => requestAnimationFrame(() => {
    document.getElementById('financial-heading')?.focus({ preventScroll: true });
    const detail = document.getElementById('financial-detail');
    if (detail && detail.getBoundingClientRect().top < 0) detail.scrollIntoView({ block: 'start' });
  });
  const cancel = () => {
    if (dirty && !window.confirm('編集した内容を取り消しますか？')) return;
    setDraft(undefined);
    setError('');
    showDetailTop();
  };
  const showFieldError = (found: InstitutionError) => {
    if (found.procedureType) setType(found.procedureType);
    else setDetailsOpen(true);
    setFieldError(found);
    focusLater(fieldId(found.field));
  };
  const select = (id: number) => {
    if (dirty && !window.confirm('編集中の内容を取り消して、別の金融機関を開きますか？')) return;
    setSelectedId(id);
    setDraft(undefined);
    setError('');
    setMessage('');
    if (window.matchMedia('(max-width: 767px)').matches) {
      document.getElementById('financial-detail')?.scrollIntoView({ block: 'start' });
    }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || busy) return;
    // 途中まで打った日付は値が空で届くので、欄の状態から拾う
    const halfDate = event.currentTarget.querySelector<HTMLInputElement>('input[type="date"]:invalid');
    const found = halfDate
      ? { field: halfDate.name as InstitutionField, procedureType: halfDate.name === 'checkedOn' ? type : undefined, message: '日付を年月日まで入力してください。' }
      : findInstitutionError(draft);
    if (found) { showFieldError(found); return; }
    const existing = 'id' in draft ? draft : null;
    setBusy(true);
    setError('');
    try {
      const saved = await request<Institution>(existing ? `/${existing.id}` : '', {
        method: existing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...selectedOperatorHeaders() },
        body: JSON.stringify({ ...draft, procedures: Object.fromEntries(Object.entries(draft.procedures).map(([key, value]) => [key, { ...value, formUrl: '' }])) }),
      });
      setRecords((items) => existing ? items.map((item) => item.id === saved.id ? saved : item) : [...items, saved]);
      setSelectedId(saved.id);
      setDraft(undefined);
      setMessage(existing ? '保存しました。' : `「${saved.name}」を登録しました。`);
      // 登録したものが絞り込みで一覧に出ないと、登録できたか分からない
      if (!matchesFilter(saved)) clearFilters();
      showDetailTop();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const queueFiles = (category: LinkCategory, files: File[]) => {
    if (busy || pdfLoading || !files.length) return;
    const entries = files.map((file) => ({ id: nextPendingFileId.current++, file, name: '' }));
    setPendingFiles((previous) => ({ ...previous, [category]: [...previous[category], ...entries] }));
    setPdfError('');
    setPdfNotice('');
  };

  const updatePendingFiles = (category: LinkCategory, update: (items: PendingFile[]) => PendingFile[]) => {
    setPendingFiles((previous) => ({ ...previous, [category]: update(previous[category]) }));
  };

  const addPdfs = async (category: LinkCategory) => {
    const queue = pendingFiles[category];
    if (currentId === undefined || busy || pdfLoading || !queue.length) return;
    setBusy(true);
    setPdfWork('uploading');
    setPdfError('');
    setPdfNotice('');
    let succeeded = 0;
    const total = queue.length;
    try {
      for (const [index, entry] of queue.entries()) {
        setUploadProgress({ category, current: index + 1, total });
        try {
          if (entry.file.size > 12 * 1024 * 1024) throw new Error('ファイルは12MB以内で選んでください。');
          const data = new FormData();
          data.append('pdf', entry.file);
          data.append('procedureType', type);
          data.append('category', category);
          data.append('displayName', entry.name);
          const pdf = await request<Pdf>(`/${currentId}/pdfs`, { method: 'POST', body: data });
          setPdfs((items) => [...items, pdf]);
          updatePendingFiles(category, (items) => items.filter(({ id }) => id !== entry.id));
          succeeded++;
        } catch (err) {
          updatePendingFiles(category, (items) => items.map((item) => item.id === entry.id ? { ...item, error: (err as Error).message } : item));
        }
      }
      setPdfNotice(`${succeeded}件のファイルを登録しました。`);
      if (succeeded < total) setPdfError(`${total - succeeded}件を登録できませんでした。ファイルごとのエラーを確認してください。`);
    } finally {
      setBusy(false);
      setPdfWork(undefined);
      setUploadProgress(undefined);
    }
  };

  const dragOverFiles = (event: DragEvent<HTMLLabelElement>, category: LinkCategory) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = busy || pdfLoading ? 'none' : 'copy';
    if (!busy && !pdfLoading) setFileDropCategory(category);
  };

  const dropFiles = (event: DragEvent<HTMLLabelElement>, category: LinkCategory) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    setFileDropCategory(undefined);
    queueFiles(category, Array.from(event.dataTransfer.files));
  };
  const pdfUrl = (pdf: Pdf) => `${API}/${currentId}/pdfs/${pdf.id}`;
  const changeLinkForm = (category: LinkCategory, form: LinkForm) => {
    setLinkForms((previous) => ({ ...previous, [category]: form }));
  };
  const updateLinks = (category: LinkCategory, next: ProcedureLink[]) => {
    setLinks((previous) => ({ ...previous, [category]: next }));
    if (category === 'document') {
      setRecords((previous) => previous.map((record) => {
        if (record.id !== currentId) return record;
        const procedure = { ...(record.procedures[type] ?? emptyProcedure()), formUrl: next.filter((link) => link.procedureType === type).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)[0]?.url ?? '' };
        const procedures = { ...record.procedures };
        if (Object.values(procedure).some(Boolean)) procedures[type] = procedure;
        else delete procedures[type];
        return { ...record, procedures };
      }));
    }
  };
  const saveLink = async (event: FormEvent, category: LinkCategory) => {
    event.preventDefault();
    const { url, name, editing } = linkForms[category];
    if (currentId === undefined || busy || !url.trim()) return;
    setBusy(true);
    setPdfError('');
    setPdfNotice('');
    try {
      const saved = await request<ProcedureLink>(`/${currentId}/${category}-links${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ procedureType: type, url, displayName: name, version: editing?.version }),
      });
      updateLinks(category, editing ? links[category].map((link) => link.id === saved.id ? saved : link) : [...links[category], saved]);
      changeLinkForm(category, emptyLinkForm());
      setPdfNotice(editing ? 'リンクを更新しました。' : 'リンクを登録しました。');
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); }
  };
  const selectResources = (category: LinkCategory, keys: string[]) => {
    setSelectedResources((previous) => ({ ...previous, [category]: keys }));
  };
  const downloadResources = async (category: LinkCategory, files: Pdf[]) => {
    if (!current || busy || !files.length) return;
    setBusy(true);
    setPdfError('');
    setPdfNotice('');
    try {
      const zip = await createFinancialZip(files.map((file) => ({ ...file, url: pdfUrl(file) })), (current, total) => setDownloadProgress({ current, total }));
      const objectUrl = URL.createObjectURL(zip);
      const link = document.createElement('a');
      const categoryLabel = category === 'document' ? '手続き書類' : '記入例';
      const procedureLabel = PROCEDURE_TYPES.find(({ id }) => id === type)?.label ?? type;
      link.href = objectUrl;
      link.download = safeArchiveName(`${current.name}_${procedureLabel}_${categoryLabel}`) + '.zip';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setPdfNotice(`${files.length}件のファイルをZIPでダウンロードしました。`);
    } catch (err) { setPdfError((err as Error).message); }
    finally { setDownloadProgress(undefined); setBusy(false); }
  };
  const deleteResources = async (category: LinkCategory, resources: ResourceItem[]) => {
    if (currentId === undefined || busy || !resources.length) return;
    const categoryLabel = category === 'document' ? '手続き書類' : '記入例';
    const message = resources.length === 1
      ? `「${resources[0].item.displayName || (resources[0].kind === 'file' ? resources[0].item.filename : resources[0].item.url)}」を削除しますか？`
      : `選択した${categoryLabel} ${resources.length}件を削除しますか？`;
    if (!window.confirm(message)) return;
    setBusy(true);
    setPdfWork('deleting');
    setPdfError('');
    setPdfNotice('');
    try {
      await request(`/${currentId}/resources/delete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ procedureType: type, category, items: resources.map(({ kind, item }) => ({ kind, id: item.id })) }),
      });
      const removed = new Set(resources.map(resourceKey));
      setPdfs((files) => files.filter(({ id }) => !removed.has(`file:${id}`)));
      if (resources.some(({ kind }) => kind === 'link')) updateLinks(category, links[category].filter(({ id }) => !removed.has(`link:${id}`)));
      setPreview((pdf) => pdf && removed.has(`file:${pdf.id}`) ? undefined : pdf);
      if (editingPdf && removed.has(`file:${editingPdf.id}`)) setEditingPdf(undefined);
      const editingLink = linkForms[category].editing;
      if (editingLink && removed.has(`link:${editingLink.id}`)) changeLinkForm(category, emptyLinkForm());
      setSelectedResources((previous) => ({ ...previous, [category]: previous[category].filter((key) => !removed.has(key)) }));
      setPdfNotice(`${resources.length}件の資料を削除しました。`);
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); setPdfWork(undefined); }
  };
  const moveResource = async (category: LinkCategory, items: ResourceItem[], index: number, targetIndex: number) => {
    if (currentId === undefined || busy || index < 0 || targetIndex < 0 || targetIndex >= items.length || index === targetIndex) return;
    const ordered = [...items];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(targetIndex, 0, moved);
    const keys = (values: ResourceItem[]) => values.map(({ kind, item }) => ({ kind, id: item.id }));
    setBusy(true);
    setPdfError('');
    setPdfNotice('');
    try {
      await request(`/${currentId}/resource-order`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ procedureType: type, category, previous: keys(items), order: keys(ordered) }),
      });
      const positions = new Map(ordered.map(({ kind, item }, position) => [`${kind}:${item.id}`, position + 1]));
      setPdfs((files) => files.map((file) => ({ ...file, sortOrder: positions.get(`file:${file.id}`) ?? file.sortOrder })));
      updateLinks(category, links[category].map((link) => ({ ...link, sortOrder: positions.get(`link:${link.id}`) ?? link.sortOrder })));
      setPdfNotice('表示順を保存しました。');
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); }
  };
  const dragResource = (event: DragEvent<HTMLSpanElement>, category: LinkCategory, resource: ResourceItem) => {
    if (busy) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', resourceKey(resource));
    const row = event.currentTarget.closest('li');
    if (row) event.dataTransfer.setDragImage(row, 18, 18);
    setResourceDrag({ category, source: resourceKey(resource) });
  };
  const dragOverResource = (event: DragEvent<HTMLLIElement>, category: LinkCategory, resource: ResourceItem) => {
    if (busy || resourceDrag?.category !== category) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const target = resourceKey(resource);
    const bounds = event.currentTarget.getBoundingClientRect();
    const after = event.clientY >= bounds.top + bounds.height / 2;
    if (resourceDrag.target !== target || resourceDrag.after !== after) {
      setResourceDrag({ ...resourceDrag, target, after });
    }
  };
  const dropResource = (event: DragEvent<HTMLLIElement>, category: LinkCategory, resources: ResourceItem[], index: number) => {
    if (resourceDrag?.category !== category) return;
    event.preventDefault();
    const source = resources.findIndex((item) => resourceKey(item) === resourceDrag.source);
    setResourceDrag(undefined);
    if (source < 0 || source === index || busy) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const insertAt = index + (event.clientY >= bounds.top + bounds.height / 2 ? 1 : 0);
    void moveResource(category, resources, source, insertAt - (source < insertAt ? 1 : 0));
  };
  const savePdfName = async (event: FormEvent) => {
    event.preventDefault();
    if (currentId === undefined || !editingPdf || busy) return;
    setBusy(true);
    setPdfError('');
    setPdfNotice('');
    try {
      const saved = await request<Pdf>(`/${currentId}/pdfs/${editingPdf.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: pdfName, version: editingPdf.version }),
      });
      setPdfs((items) => items.map((pdf) => pdf.id === saved.id ? saved : pdf));
      setPreview((pdf) => pdf?.id === saved.id ? saved : pdf);
      setEditingPdf(undefined);
      setPdfNotice('表示名を更新しました。');
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); }
  };
  const procedure = (draft ?? current)?.procedures[type];
  const filledTypes = (draft ?? current) ? filledProcedureTypes((draft ?? current)!.procedures) : [];
  const typeLabel = PROCEDURE_TYPES.find(({ id }) => id === type)?.label ?? '';
  const filtering = query !== '' || region !== '' || kind !== '' || onlyFilled;
  const clearFilters = () => { setQuery(''); setRegion(''); setKind(''); setOnlyFilled(false); };
  const filledCount = records.filter((item) => filledProcedureTypes(item.procedures).length > 0).length;
  const backToList = () => document.getElementById('financial-list')?.scrollIntoView({ block: 'start' });
  const startCreate = (name = '') => {
    setType('balance');
    edit({ ...emptyInstitution(), name }, 'name');
  };
  const errorOf = (field: InstitutionField) => fieldError?.field === field && (!fieldError.procedureType || fieldError.procedureType === type) ? fieldError.message : '';
  const fieldProps = (field: InstitutionField) => ({
    id: fieldId(field), name: field, className: FORM_FIELD,
    'aria-invalid': errorOf(field) ? true : undefined,
    'aria-describedby': errorOf(field) ? `${fieldId(field)}-error` : undefined,
  });
  const errorText = (field: InstitutionField) => errorOf(field)
    ? <p id={`${fieldId(field)}-error`} role="alert" className="mt-1 text-xs text-red-700">{errorOf(field)}</p> : null;
  const visiblePdfs = pdfs.filter((pdf) => pdf.procedureType === type);
  const visibleLinks = [...links.document, ...links.example].filter((link) => link.procedureType === type);

  return (
    <>
      <header className="poa-header poa-management-heading flex flex-wrap items-center justify-between gap-2 px-4 py-1.5">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Landmark className="h-5 w-5 text-emerald-700" aria-hidden="true" />金融機関手続きDB</h1>
        <button type="button" className={PRIMARY} disabled={busy || !!draft} onClick={() => startCreate()}><Plus className="h-4 w-4" aria-hidden="true" />
          {/* 狭い画面は「登録」だけにして見出しと1行に収める（全文だと 375px でボタンが次の行へ落ちていた） */}
          <span><span className="max-sm:sr-only">金融機関を</span>登録</span>
        </button>
      </header>
    <main className="poa-management-content mx-auto w-full max-w-7xl space-y-5 px-4 py-5 md:px-7">
      <p className="text-sm text-slate-600">残高証明書、入出金明細、名義変更に必要な書類と確認先を探せます。</p>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(230px,1fr)_minmax(0,2fr)]">
        {/* 広い画面では一覧の枠を画面の高さに収めて留める（一覧だけ 65vh にしていた頃は枠が画面より約150px高く、
            ページと一覧の2か所でスクロールが起き、一覧の末尾が画面の外に隠れていた）。137px = 枠の上端117px＋下の余白20px */}
        <aside id="financial-list" aria-label="金融機関一覧" className="poa-card min-w-0 scroll-mt-14 space-y-3 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-137px)] md:flex-col">
          <label className="block text-sm font-medium">金融機関名・旧名で検索
            <span className="relative mt-1 block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" placeholder="例: 阿波、JA、信金" className={`${FIELD} pl-9`} value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} />
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-sm">地域<select className={`${FIELD} mt-1`} value={region} disabled={busy} onChange={(event) => setRegion(event.target.value)}><option value="">すべて</option>{REGIONS.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="min-w-0 text-sm">業態<select className={`${FIELD} mt-1`} value={kind} disabled={busy} onChange={(event) => setKind(event.target.value)}><option value="">すべて</option>{INSTITUTION_TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:text-slate-400">
            <input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={onlyFilled} disabled={busy || (filledCount === 0 && !onlyFilled)} onChange={(event) => setOnlyFilled(event.target.checked)} />
            <span className="whitespace-nowrap">手続き情報ありだけ<span className="text-xs text-slate-600">（{filledCount}件）</span></span>
          </label>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <p className="flex items-center gap-2">
              {loading ? '読み込み中…' : filtering ? `${filtered.length}件 / 全${records.length}件` : `${filtered.length}件`}
              {filtering && !loading && filtered.length > 0 ? <button type="button" className="min-h-9 cursor-pointer underline" disabled={busy} onClick={clearFilters}>条件をクリア</button> : null}
            </p>
            <button type="button" className="min-h-9 cursor-pointer underline disabled:opacity-50" disabled={busy || loading || !!draft} onClick={() => void load()}>一覧を読み直す</button>
          </div>
          {!loading && filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-600">
              <p>{records.length === 0 ? '登録された金融機関はありません。' : '条件に合う金融機関はありません。'}</p>
              <div className="mt-3 flex flex-col items-center gap-2">
                {filtering ? <button type="button" className={BUTTON} disabled={busy} onClick={clearFilters}>条件をクリア</button> : null}
                <button type="button" className={`${BUTTON} poa-next`} disabled={busy || !!draft} onClick={() => startCreate(query.trim())}>
                  <Plus className="h-4 w-4" aria-hidden="true" />{query.trim() ? `「${query.trim()}」を新しく登録` : '新しく登録'}
                </button>
              </div>
            </div>
          ) : (
            <ul ref={listRef} className="max-h-64 space-y-1 overflow-y-auto md:max-h-none md:min-h-48 md:flex-1">
              {filtered.map((item) => {
                const filled = filledProcedureTypes(item.procedures).length;
                return (
                  <li key={item.id}>
                    <button type="button" aria-current={currentId === item.id ? 'true' : undefined} disabled={busy} onClick={() => select(item.id)} className="flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 aria-current:bg-emerald-50 aria-current:ring-1 aria-current:ring-inset aria-current:ring-emerald-700">
                      <span className="min-w-0">
                        <span className="block font-semibold">{item.name}</span>
                        <span className="text-xs text-slate-600">{item.region} · {item.kind}</span>
                      </span>
                      {/* 手続き情報の入っている金融機関を一覧で見分けられるように（未登録は何も出さない） */}
                      {filled > 0 ? <span className="mt-0.5 shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900" title={`4種類の手続きのうち${filled}種類の情報があります`}>手続き {filled}/{PROCEDURE_TYPES.length}</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
        <section id="financial-detail" aria-label="金融機関の手続き詳細" className="poa-card min-w-0 space-y-4">
          {/* 狭い画面では一覧が上にあり、金融機関を選ぶと詳細へ飛ぶので、戻る道を詳細の頭に置く */}
          {(current || draft) && <button type="button" className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm text-slate-600 underline md:hidden" onClick={backToList}><ArrowUp size={14} aria-hidden="true" />一覧へ戻る</button>}
          {error && !draft && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
          {!current && !draft && <p className="text-sm text-slate-600">金融機関を検索するか、新しく登録してください。</p>}
          {(current || draft) && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 id="financial-heading" tabIndex={-1} className="break-words text-lg font-bold outline-none">{draft && !('id' in draft) ? '金融機関の新規登録' : current?.name}</h2>
                  {current && !draft && <>
                    <p className="text-sm text-slate-600">{current.region} · {current.kind} · {current.nameCheckedOn ? `名称確認日 ${dateLabel(current.nameCheckedOn)}` : '名称未確認'}</p>
                    {current.aliases && <p className="mt-1 text-sm text-slate-600">別名・旧名 {current.aliases}</p>}
                    {current.website && <a className={LINK} href={current.website} target="_blank" rel="noopener noreferrer">金融機関の公式サイト <ExternalLink size={14} aria-hidden="true" /></a>}
                  </>}
                </div>
                {current && !draft && <button type="button" className={BUTTON} onClick={() => edit(current, 'documents')}><Pencil size={15} aria-hidden="true" />登録内容を編集</button>}
              </div>
              <div role="group" aria-label="相続手続きの種類" className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
                {PROCEDURE_TYPES.map((item) => {
                  const filled = filledTypes.includes(item.id);
                  return (
                    <button key={item.id} type="button" aria-pressed={type === item.id} disabled={busy} aria-label={`${item.label}（${filled ? '登録あり' : '未登録'}）`} onClick={() => { setType(item.id); setPreview(undefined); setPdfNotice(''); }} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold hover:bg-slate-100 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-emerald-700">
                      {/* 情報の入っている手続きだけ印を付ける。開かなくても未登録のタブが分かる */}
                      <span className={`h-2 w-2 shrink-0 rounded-full ${filled ? 'bg-emerald-600' : 'border border-slate-300'}`} aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {draft ? (
                <form noValidate className="space-y-4" onSubmit={save}>
                  <fieldset disabled={busy} className="space-y-4">
                    <details open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)} className="rounded-lg bg-slate-50 p-3">
                      <summary className="cursor-pointer text-sm font-semibold">金融機関の基本情報</summary>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div><label className="block text-sm">金融機関名<span className="ml-1 text-xs text-red-700">必須</span><input {...fieldProps('name')} aria-required="true" maxLength={120} value={draft.name} onChange={(event) => change({ ...draft, name: event.target.value })} /></label>{errorText('name')}</div>
                        <label className="text-sm">別名・旧名<input maxLength={300} className={FORM_FIELD} value={draft.aliases} onChange={(event) => change({ ...draft, aliases: event.target.value })} /></label>
                        <label className="text-sm">地域<select className={FORM_FIELD} value={draft.region} onChange={(event) => change({ ...draft, region: event.target.value as InstitutionInput['region'] })}>{REGIONS.map((item) => <option key={item}>{item}</option>)}</select></label>
                        <label className="text-sm">業態<select className={FORM_FIELD} value={draft.kind} onChange={(event) => change({ ...draft, kind: event.target.value as InstitutionInput['kind'] })}>{INSTITUTION_TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
                        <div><label className="block text-sm">公式サイト<input {...fieldProps('website')} type="url" maxLength={2000} placeholder="https://" value={draft.website} onChange={(event) => change({ ...draft, website: event.target.value })} /></label>{errorText('website')}</div>
                        <div><label className="block text-sm">名称確認日<input {...fieldProps('nameCheckedOn')} type="date" max="9999-12-31" value={draft.nameCheckedOn} onChange={(event) => change({ ...draft, nameCheckedOn: event.target.value })} /><WarekiHint iso={draft.nameCheckedOn} /></label>{errorText('nameCheckedOn')}</div>
                      </div>
                    </details>
                    {/* どの手続きの欄を入力しているかを欄の上に。タブを切り替えても入力は残り、保存は4種類まとめて */}
                    <div>
                      <h3 className="text-sm font-bold">{typeLabel}の手続き</h3>
                      <p className="text-xs text-slate-600">上のボタンでほかの手続きに切り替えても入力は残ります。保存すると4種類まとめて登録します。</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {PROCEDURE_FIELDS.filter(({ key }) => key !== 'formUrl').map(({ key, label }, index) => {
                        const update = (value: string) => change({ ...draft, procedures: { ...draft.procedures, [type]: { ...(procedure ?? emptyProcedure()), [key]: value } } });
                        return <div key={key}><label className="block text-sm font-medium">{label}
                          {index < 4
                            ? <textarea {...fieldProps(key)} rows={3} maxLength={2000} value={procedure?.[key] ?? ''} onChange={(event) => update(event.target.value)} />
                            : <input {...fieldProps(key)} type={key === 'checkedOn' ? 'date' : key.endsWith('Url') ? 'url' : 'text'} max={key === 'checkedOn' ? '9999-12-31' : undefined} placeholder={key.endsWith('Url') ? 'https://' : undefined} maxLength={2000} value={procedure?.[key] ?? ''} onChange={(event) => update(event.target.value)} />}
                          {key === 'checkedOn' ? <WarekiHint iso={procedure?.checkedOn ?? ''} /> : null}
                        </label>{errorText(key)}</div>;
                      })}
                    </div>
                    <p className="text-xs text-slate-600">PDF・リンクは保存したあと、該当の手続きから登録できます。</p>
                    {/* 欄が多く、保存が画面の下に隠れていたので帯を下に留める */}
                    <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white py-3">
                      {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
                      <button type="submit" className={PRIMARY} disabled={'id' in draft && !dirty}>{busy ? '保存中…' : '保存'}</button>
                      <button type="button" className={BUTTON} onClick={cancel}>キャンセル</button>
                    </div>
                  </fieldset>
                </form>
              ) : (
                <>
                  {filledTypes.includes(type) || visiblePdfs.length || visibleLinks.length ? (
                    <p className="text-sm font-semibold text-slate-700">{procedure?.checkedOn ? `確認日 ${dateLabel(procedure.checkedOn)}` : '確認日は未入力'}</p>
                  ) : (
                    <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-600">
                      <p>{typeLabel}の手続き情報はまだ登録されていません。</p>
                      {current ? <button type="button" className={`${BUTTON} poa-next mt-3`} disabled={busy} onClick={() => edit(current, 'documents')}><Pencil size={15} aria-hidden="true" />{typeLabel}の手続きを登録</button> : null}
                    </div>
                  )}
                  {procedure && <dl className="grid gap-3 sm:grid-cols-2">
                    {PROCEDURE_FIELDS.filter(({ key }) => key !== 'checkedOn' && key !== 'formUrl' && !!procedure[key]).map(({ key, label }) => (
                      <div key={key} className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm">
                        <dt className="font-semibold">{label}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words">{key.endsWith('Url') ? <a className={LINK} href={procedure[key]} target="_blank" rel="noopener noreferrer">リンクを開く <ExternalLink size={14} aria-hidden="true" /></a> : procedure[key]}</dd>
                      </div>
                    ))}
                  </dl>}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    {pdfError && <p role="alert" className="text-sm text-red-700">{pdfError}</p>}
                    <p role="status" className="text-sm text-emerald-800 empty:hidden">{downloadProgress ? `${downloadProgress.current}/${downloadProgress.total}件 ZIP作成中…` : uploadProgress ? `${uploadProgress.current}/${uploadProgress.total}件 登録中…` : pdfWork === 'deleting' ? '削除中…' : pdfNotice}</p>
                    {pdfLoading && <p className="text-sm text-slate-600">読み込み中…</p>}
                    {(['document', 'example'] as const).map((category) => {
                      const files = visiblePdfs.filter((pdf) => (pdf.category ?? 'document') === category);
                      const categoryLinks = links[category].filter((link) => link.procedureType === type);
                      const resources: ResourceItem[] = [
                        ...files.map((item) => ({ kind: 'file' as const, item })),
                        ...categoryLinks.map((item) => ({ kind: 'link' as const, item })),
                      ];
                      resources.sort((a, b) => a.item.sortOrder - b.item.sortOrder || a.kind.localeCompare(b.kind) || a.item.id - b.item.id);
                      const linkForm = linkForms[category];
                      const queue = pendingFiles[category];
                      const selected = resources.filter((resource) => selectedResources[category].includes(resourceKey(resource)));
                      const allSelected = resources.length > 0 && selected.length === resources.length;
                      const selectedFiles = selected.flatMap((resource) => resource.kind === 'file' ? [resource.item] : []);
                      const label = category === 'example' ? '記入例を添付' : 'PDFを添付';
                      return <section key={category} className="space-y-2 rounded-lg border border-slate-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold">{category === 'example' ? '記入例' : '手続き書類'}</h3>
                        </div>
                        <label className={`flex min-h-16 cursor-pointer flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-3 text-sm focus-within:outline-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${fileDropCategory === category ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-emerald-600'}`}
                          onDragOver={(event) => dragOverFiles(event, category)}
                          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFileDropCategory(undefined); }}
                          onDrop={(event) => dropFiles(event, category)}>
                          <Upload size={17} aria-hidden="true" />
                          <span className="font-semibold">{fileDropCategory === category ? 'ここにファイルをドロップ' : 'ファイルをドロップ、または選択'}</span>
                          <span className="text-xs text-slate-500">{category === 'example' ? 'PDF・JPEG・PNG・WebP' : 'PDF'} / 1件12MBまで</span>
                          <input aria-label={label} className="sr-only" type="file" multiple accept={category === 'example' ? 'application/pdf,image/jpeg,image/png,image/webp' : 'application/pdf,.pdf'} disabled={busy || pdfLoading} onChange={(event) => {
                            queueFiles(category, Array.from(event.currentTarget.files ?? []));
                            event.currentTarget.value = '';
                          }} />
                        </label>
                        {queue.length > 0 && <form onSubmit={(event) => { event.preventDefault(); void addPdfs(category); }} className="space-y-2 rounded-lg bg-slate-50 p-2">
                          <p className="text-xs font-semibold text-slate-700">登録待ち {queue.length}件</p>
                          <ul className="space-y-2">
                            {queue.map((entry) => <li key={entry.id} className="flex flex-wrap items-end gap-2">
                              <p className="w-full min-w-0 break-all text-xs text-slate-600">{entry.file.name}</p>
                              <label className="min-w-0 flex-1 basis-52 text-xs font-semibold">表示名（任意）
                                <input aria-label={`${entry.file.name}の表示名`} className={FIELD} placeholder={entry.file.name} value={entry.name} maxLength={120} disabled={busy} onChange={(event) => updatePendingFiles(category, (items) => items.map((item) => item.id === entry.id ? { ...item, name: event.target.value } : item))} />
                              </label>
                              <button type="button" className={BUTTON} disabled={busy} aria-label={`${entry.file.name}を登録待ちから除外`} onClick={() => updatePendingFiles(category, (items) => items.filter(({ id }) => id !== entry.id))}>除外</button>
                              {entry.error && <p role="alert" className="w-full text-xs text-red-700">{entry.error}</p>}
                            </li>)}
                          </ul>
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="submit" className={PRIMARY} disabled={busy || pdfLoading}>{uploadProgress?.category === category ? '登録中…' : `${queue.length}件を登録`}</button>
                            <button type="button" className={BUTTON} disabled={busy} onClick={() => updatePendingFiles(category, () => [])}>キャンセル</button>
                          </div>
                        </form>}
                        {!pdfLoading && !files.length && !categoryLinks.length && <p className="text-sm text-slate-600">登録された資料はありません。</p>}
                        {resources.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 py-1 text-sm">
                          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 font-medium text-slate-700">
                            <input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={allSelected} aria-label={category === 'document' ? '手続き書類をすべて選択' : '記入例をすべて選択'}
                              ref={(input) => { if (input) input.indeterminate = !allSelected && selected.length > 0; }}
                              disabled={busy || pdfLoading} onChange={(event) => selectResources(category, event.target.checked ? resources.map(resourceKey) : [])} />
                            すべて選択
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-slate-600">{selected.length}件選択</span>
                            {files.length > 0 && <button type="button" className={`${BUTTON} min-h-10`} disabled={busy || pdfLoading || !selectedFiles.length}
                              title="選択したPDF・画像をZIPでダウンロード" onClick={() => void downloadResources(category, selectedFiles)}>
                              <Download size={15} aria-hidden="true" />ZIPダウンロード{selectedFiles.length > 0 ? `（${selectedFiles.length}件）` : ''}
                            </button>}
                            <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
                              disabled={busy || pdfLoading || !selected.length} onClick={() => void deleteResources(category, selected)}>
                              <Trash2 size={15} aria-hidden="true" />選択した資料を削除
                            </button>
                          </div>
                        </div>}
                        <ul className="space-y-1">
                          {resources.map((resource, index) => {
                            const { item } = resource;
                            const title = item.displayName || (resource.kind === 'file' ? resource.item.filename : resource.item.url);
                            const key = resourceKey(resource);
                            const isSelected = selectedResources[category].includes(key);
                            const dragging = resourceDrag?.category === category && resourceDrag.source === key;
                            const dropTarget = resourceDrag?.category === category && resourceDrag.target === key && !dragging;
                            return <li key={key}
                              className={`relative flex flex-wrap items-center gap-2 rounded-md text-sm ${dragging ? 'opacity-50' : isSelected ? 'bg-emerald-50' : ''}`}
                              onDragOver={(event) => dragOverResource(event, category, resource)}
                              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setResourceDrag((drag) => drag?.target === key ? { ...drag, target: undefined } : drag); }}
                              onDrop={(event) => dropResource(event, category, resources, index)}
                            >
                              <input type="checkbox" aria-label={`${title}を選択`} className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-700" checked={isSelected} disabled={busy || pdfLoading}
                                onChange={(event) => selectResources(category, event.target.checked ? [...selectedResources[category], key] : selectedResources[category].filter((item) => item !== key))} />
                              {dropTarget && <span aria-hidden="true" className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-emerald-600 ${resourceDrag?.after ? '-bottom-0.5' : '-top-0.5'}`} />}
                              {resources.length > 1 && <div className="inline-flex shrink-0 items-center gap-0.5" role="group" aria-label={`${title}の表示順`}>
                                <span draggable={!busy} onDragStart={(event) => dragResource(event, category, resource)} onDragEnd={() => setResourceDrag(undefined)}
                                  className="inline-flex min-h-9 min-w-8 cursor-grab touch-none select-none items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 active:cursor-grabbing"
                                  title="ドラッグして表示順を変更" aria-label={`${title}をドラッグして移動`}>
                                  <GripVertical size={17} aria-hidden="true" />
                                </span>
                                <button type="button" className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30" title="上へ移動" aria-label={`${title}を上へ移動`} disabled={busy || index === 0} onClick={() => void moveResource(category, resources, index, index - 1)}><ArrowUp size={16} aria-hidden="true" /></button>
                                <button type="button" className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30" title="下へ移動" aria-label={`${title}を下へ移動`} disabled={busy || index === resources.length - 1} onClick={() => void moveResource(category, resources, index, index + 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                              </div>}
                              {resource.kind === 'file' ? <>
                                <button type="button" className={BUTTON} aria-pressed={preview?.id === resource.item.id} onClick={() => setPreview(preview?.id === resource.item.id ? undefined : resource.item)}><FileText size={15} aria-hidden="true" />{title}をプレビュー</button>
                                <button type="button" className={BUTTON} disabled={busy} onClick={() => { setEditingPdf(resource.item); setPdfName(resource.item.displayName); focusLater('pdf-name'); }}><Pencil size={15} aria-hidden="true" />表示名を編集</button>
                                <button type="button" className="min-h-10 cursor-pointer px-2 text-sm text-red-700 underline disabled:opacity-50" disabled={busy} onClick={() => void deleteResources(category, [resource])}>削除</button>
                                {editingPdf?.id === resource.item.id && <form onSubmit={savePdfName} className="flex w-full flex-wrap items-end gap-2">
                                  <label className="min-w-0 flex-1 basis-52 text-xs font-semibold">表示名（任意）
                                    <input id="pdf-name" className={FIELD} placeholder={resource.item.filename} value={pdfName} maxLength={120} disabled={busy} onChange={(event) => setPdfName(event.target.value)} />
                                  </label>
                                  <button type="submit" className={BUTTON} disabled={busy}>変更を保存</button>
                                  <button type="button" className={BUTTON} disabled={busy} onClick={() => setEditingPdf(undefined)}>キャンセル</button>
                                </form>}
                              </> : <>
                                <a href={resource.item.url} target="_blank" rel="noopener noreferrer" title={resource.item.url} className={`${LINK} min-w-0 break-all`}><ExternalLink size={15} className="shrink-0" aria-hidden="true" />{title}</a>
                                <button type="button" className={BUTTON} disabled={busy} onClick={() => { changeLinkForm(category, { editing: resource.item, name: resource.item.displayName, url: resource.item.url }); focusLater(`${category}-link-name`); }}><Pencil size={15} aria-hidden="true" />編集</button>
                                <button type="button" className="min-h-10 cursor-pointer px-2 text-sm text-red-700 underline disabled:opacity-50" disabled={busy} onClick={() => void deleteResources(category, [resource])}>削除</button>
                              </>}
                            </li>;
                          })}
                        </ul>
                        <>
                          <form onSubmit={(event) => void saveLink(event, category)} className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-2">
                            <label className="min-w-0 flex-1 basis-52 text-xs font-semibold">表示名（任意）
                              <input id={`${category}-link-name`} className={`${FIELD} mt-1`} placeholder={category === 'example' ? '例：残高証明書の記入例' : '例：残高証明書申請書'} value={linkForm.name} maxLength={120} disabled={busy || pdfLoading} onChange={(event) => changeLinkForm(category, { ...linkForm, name: event.target.value })} />
                            </label>
                            <label className="min-w-0 flex-1 basis-52 text-xs font-semibold">{category === 'example' ? '記入例のURL' : '手続き書類のURL'}
                              <input type="url" className={`${FIELD} mt-1`} placeholder="https://..." value={linkForm.url} maxLength={2000} required disabled={busy || pdfLoading} onChange={(event) => changeLinkForm(category, { ...linkForm, url: event.target.value })} />
                            </label>
                            <button type="submit" className={BUTTON} disabled={busy || pdfLoading || !linkForm.url.trim()}>{linkForm.editing ? '変更を保存' : 'リンクを登録'}</button>
                            {linkForm.editing && <button type="button" className={BUTTON} disabled={busy} onClick={() => changeLinkForm(category, emptyLinkForm())}>キャンセル</button>}
                          </form>
                        </>
                      </section>;
                    })}
                    {preview && <FinancialPdfPreview
                      resource={{ id: preview.id, title: preview.displayName || preview.filename, filename: preview.filename }}
                      previewUrl={pdfUrl(preview)}
                      downloadUrl={pdfUrl(preview)}
                      onClose={() => setPreview(undefined)}
                    />}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
    </>
  );
}
