import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, ImagePlus, MessageSquarePlus, Pencil, Plus, RefreshCw, Search, X } from 'lucide-react';
import { operatorRequestHeaders, useOperator, type Operator } from '@/shared/staff-directory/operator';
import { OperatorPicker } from '@/shared/staff-directory/OperatorPicker';
import {
  IMPROVEMENT_APP, IMPROVEMENT_STATUSES, MAX_IMPROVEMENT_IMAGE_BYTES, MAX_IMPROVEMENT_IMAGES, MAX_IMPROVEMENT_LINKS,
  type ImprovementChange, type ImprovementRequest, type ImprovementStatus,
} from '@/constants/improvementRequests';
import {
  findImprovementError, matchesImprovement, mergeImprovementDraft, toImprovementDraft,
  type ImprovementConflict, type ImprovementDraft, type ImprovementField, type ImprovementText,
} from '@/utils/powerOfAttorney/improvementForm';
import { warekiFromIsoDate } from '@/utils/powerOfAttorney/wareki';

const API = '/power-of-attorney/api/improvements';
const INPUT = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal scroll-mt-10 scroll-mb-24 aria-invalid:border-red-600';
// 欄が多いと保存が画面の下に隠れるので、フォームの下端の帯を画面の下に留める
const SAVE_BAR = 'sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white py-3';
const PRIMARY = 'poa-primary inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
const SECONDARY = 'poa-secondary inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-50';
// 操作者の部品は既定がヘッダー用の h-7（28px）。フォームの中では隣のボタンと同じ 44px にそろえる
const PICKER_IN_FORM = 'h-11! px-3! text-sm!';
// 「画像を追加」は label なので、中の input が押せない（上限の枚数・保存中）ときの見た目を has- で付ける
const IMAGE_PICKER_DISABLED = 'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50';
const STATUS_STYLE: Record<ImprovementStatus, string> = {
  未対応: 'bg-slate-100 text-slate-700',
  確認中: 'bg-blue-50 text-blue-800',
  対応中: 'bg-amber-50 text-amber-900',
  完了: 'bg-emerald-50 text-emerald-900',
  保留: 'bg-slate-100 text-slate-800',
};

type FieldError = { field: ImprovementField; message: string } | null;
const EMPTY_TEXT: ImprovementText = { title: '', description: '', links: '' };
const focusField = (field: ImprovementField) => document.getElementById(`improvement-${field}`)?.focus();

class RequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function request<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new RequestError(data?.error ?? '処理できませんでした。時間をおいてお試しください。', response.status);
  return data as T;
}

// 保存値は UTC の 'YYYY-MM-DD HH:MM:SS'。日本時間の日付にして和暦を添える（例：令和8年12月1日（2026/12/01））
// 一覧の行は狭いので short で和暦だけにする
const dateLabel = (utc: string, short = false) => {
  const iso = new Date(utc.replace(' ', 'T') + 'Z').toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  const wareki = warekiFromIsoDate(iso);
  const western = iso.replaceAll('-', '/');
  if (!wareki) return western;
  return short ? wareki : `${wareki}（${western}）`;
};
const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const HISTORY_FIELDS = [
  ['title', '件名'], ['description', '依頼内容'], ['status', '対応状況'], ['response', '対応メモ'],
] as const;
const CHANGE_LABEL = { baseline: '移行時点の記録', create: '登録', update: '編集' } as const;
const imageUrl = (requestId: number, imageId: number) => `${API}/${requestId}/images/${imageId}`;

function LinkList({ links }: { links: string[] }) {
  return <ul className="space-y-1">{links.map((url) => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-emerald-800 underline">{url}</a></li>)}</ul>;
}

function operatorHeaders(operator: Operator) {
  return { ...operatorRequestHeaders(operator), 'x-operator-id': String(operator.id) };
}

function mergeImages(selectedFiles: File[], files: File[], retainedCount: number) {
  const merged = [...new Map([...files, ...selectedFiles].map((file) => [fileKey(file), file])).values()];
  if (merged.length + retainedCount > MAX_IMPROVEMENT_IMAGES || selectedFiles.some((file) => file.size > MAX_IMPROVEMENT_IMAGE_BYTES)) {
    throw new Error('画像は1枚5MB以内、残す分と合わせて3枚まで登録できます。');
  }
  if (selectedFiles.some((file) => !IMAGE_TYPES.includes(file.type))) {
    throw new Error('PNG・JPEG・WebP形式の画像を選んでください。');
  }
  return merged;
}

function RequestHistory({ requestId }: { requestId: number }) {
  const [changes, setChanges] = useState<ImprovementChange[]>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setError('');
    try { setChanges(await request<ImprovementChange[]>(`/${requestId}/history`)); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  };

  return (
    <details className="border-t border-slate-200 pt-3" onToggle={(event) => {
      if (event.currentTarget.open && !changes && !loading && !error) void load();
    }}>
      <summary className="min-h-10 cursor-pointer text-sm font-bold">変更履歴</summary>
      {loading && <p role="status" className="text-sm text-slate-600">変更履歴を読み込み中…</p>}
      {error && <div role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => void load()}>読み直す</button></div>}
      {changes?.length === 0 && <p className="text-sm text-slate-600">変更履歴はありません。</p>}
      <ol className="space-y-3">
        {changes?.map((change) => {
          const removed = (change.before?.images ?? []).filter((id) => !change.after.images.includes(id));
          const added = change.after.images.filter((id) => !change.before?.images.includes(id));
          const stamp = new Date(change.createdAt.replace(' ', 'T') + 'Z').toLocaleString('ja-JP', {
            timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
          });
          return (
            <li key={change.id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">{CHANGE_LABEL[change.action]}</span>
                <span className="text-xs text-slate-600">{stamp}</span>
                <span className="text-xs text-slate-600">{change.operatorId === null ? '操作者IDの記録なし' : `${change.operatorName}（社員ID ${change.operatorId}）`}</span>
              </div>
              <dl className="space-y-2">
                {HISTORY_FIELDS.filter(([field]) => change.before?.[field] !== change.after[field]).map(([field, label]) => (
                  <div key={field}>
                    <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                    {change.before && <dd className="whitespace-pre-wrap break-words text-slate-600">変更前：{change.before[field] || '（空欄）'}</dd>}
                    <dd className="whitespace-pre-wrap break-words">{change.before ? '変更後：' : ''}{change.after[field] || '（空欄）'}</dd>
                  </div>
                ))}
              </dl>
              {JSON.stringify(change.before?.links ?? []) !== JSON.stringify(change.after.links ?? []) && (
                <div className="space-y-1"><p className="text-xs font-semibold text-slate-600">関連リンク</p>
                  {change.before && <><p>変更前</p>{change.before.links?.length ? <LinkList links={change.before.links} /> : <p>なし</p>}</>}
                  <p>変更後</p>{change.after.links?.length ? <LinkList links={change.after.links} /> : <p>なし</p>}
                </div>
              )}
              {[...added.map((id) => ({ id, label: change.before ? '追加した画像' : '添付画像' })), ...removed.map((id) => ({ id, label: '外した画像' }))].map(({ id, label }) => (
                <a key={id} href={imageUrl(requestId, id)} target="_blank" rel="noopener noreferrer" className="mr-3 text-xs text-emerald-800 underline">{label} #{id}</a>
              ))}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function StatusBadge({ status }: { status: ImprovementStatus }) {
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>{status}</span>;
}

function DraftImage({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return (
    <li className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <div className="relative flex aspect-video items-center justify-center">
        {url && <img src={url} alt={file.name} className="h-full w-full object-contain" />}
        <button type="button" aria-label={`${file.name}を外す`} onClick={onRemove} className="absolute right-1 top-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md bg-white text-slate-700 shadow-sm hover:bg-slate-100"><X size={16} aria-hidden="true" /></button>
      </div>
      <p className="truncate px-2 py-1 text-xs text-slate-700" title={file.name}>{file.name}</p>
    </li>
  );
}

/** 新規・編集の両方で使う、件名・依頼内容・関連リンク */
function RequestFields({ value, error, onChange }: {
  value: ImprovementText; error: FieldError; onChange: (value: Partial<ImprovementText>) => void;
}) {
  const props = (field: ImprovementField) => ({
    id: `improvement-${field}`,
    'aria-invalid': error?.field === field || undefined,
    'aria-describedby': error?.field === field ? `improvement-${field}-error` : undefined,
  });
  const errorText = (field: ImprovementField) => error?.field === field &&
    <p id={`improvement-${field}-error`} role="alert" className="mt-1 text-sm text-red-700">{error.message}</p>;
  const required = <span className="ml-1 text-xs text-red-700">必須</span>;
  return <>
    <div><label className="block text-sm font-semibold">件名{required}<input {...props('title')} className={INPUT} placeholder="例：プレビューから入力欄に戻りたい" aria-required="true" maxLength={120} value={value.title} onChange={(event) => onChange({ title: event.target.value })} /></label>{errorText('title')}</div>
    <div><label className="block text-sm font-semibold">依頼内容{required}<textarea {...props('description')} className={`${INPUT} field-sizing-content max-h-96 min-h-32`} placeholder="どの画面で何に困ったか、どうなると使いやすいかを入力" aria-required="true" maxLength={4000} rows={5} value={value.description} onChange={(event) => onChange({ description: event.target.value })} /></label>{errorText('description')}</div>
    <div><label className="block text-sm font-semibold">関連リンク（任意）
      <textarea {...props('links')} className={INPUT} rows={2} maxLength={10004} placeholder="https://example.com/" value={value.links} onChange={(event) => onChange({ links: event.target.value })} />
      <span className="block text-xs font-normal text-slate-600">1行に1件、最大{MAX_IMPROVEMENT_LINKS}件</span>
    </label>{errorText('links')}</div>
  </>;
}

/** 新規・編集の両方で使う画像の欄。画面の写しは Ctrl+V でも足せる（フォームの onPaste から paste を呼ぶ） */
function useDraftImages(retainedCount: number) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const add = (added: File[]) => {
    try { setFiles(mergeImages(added, files, retainedCount)); setError(''); }
    catch (err) { setError((err as Error).message); }
  };
  const paste = (event: ClipboardEvent) => {
    const added = Array.from(event.clipboardData.files);
    // Word・Excel からの貼り付けは文字と画像の両方を持つ。文字があるときは文字の貼り付けを優先する
    if (!added.length || event.clipboardData.types.includes('text/plain')) return;
    event.preventDefault();
    add(added);
  };
  const remove = (file: File) => { setFiles((previous) => previous.filter((entry) => entry !== file)); setError(''); };
  const reset = () => { setFiles([]); setError(''); };
  return { files, error, count: retainedCount + files.length, add, paste, remove, reset, clearError: () => setError('') };
}

function ImageField({ images, children }: { images: ReturnType<typeof useDraftImages>; children?: ReactNode }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${SECONDARY} focus-within:outline-2 ${IMAGE_PICKER_DISABLED}`}><ImagePlus size={16} aria-hidden="true" />画像を追加
          <input className="sr-only" aria-label="画像を追加" type="file" multiple accept={IMAGE_TYPES.join(',')} disabled={images.count >= MAX_IMPROVEMENT_IMAGES} onChange={(event) => {
            const added = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            images.add(added);
          }} />
        </label>
        <span className="text-xs tabular-nums text-slate-600">{images.count} / {MAX_IMPROVEMENT_IMAGES}枚</span>
      </div>
      <p className="mt-1 text-xs text-slate-600">PNG・JPEG・WebP。1枚5MBまで。<span className="hidden md:inline">コピーした画面の画像は Ctrl+V でも貼り付けられます。</span></p>
      {images.error && <p role="alert" className="mt-2 text-sm text-red-700">{images.error}</p>}
      {images.count > 0 && <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {children}
        {images.files.map((file) => <DraftImage key={fileKey(file)} file={file} onRemove={() => images.remove(file)} />)}
      </ul>}
    </div>
  );
}

function RequestDetail({ item, operator, onSave, onLatest, onDirtyChange }: {
  item: ImprovementRequest; operator: Operator | null; onSave: (item: ImprovementRequest) => void;
  onLatest: (item: ImprovementRequest) => void; onDirtyChange: (id: number | undefined) => void;
}) {
  // 編集を始めた時点の内容。一覧を更新して item が新しくなっても、入力はこれと比べて残す
  const [base, setBase] = useState<ImprovementRequest>();
  const editing = base !== undefined;
  const [draft, setDraft] = useState(() => toImprovementDraft(item));
  const images = useDraftImages(draft.images.length);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<FieldError>(null);
  const [outdated, setOutdated] = useState(false);
  const [conflicts, setConflicts] = useState<ImprovementConflict[]>();
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  const editDirty = editing && (images.files.length > 0 || JSON.stringify(draft) !== JSON.stringify(toImprovementDraft(base)));
  // 編集中の変更も「未保存」として親へ伝える（別の依頼を開く・画面を切り替えるときに確かめるため）
  useEffect(() => { onDirtyChange(editDirty ? item.id : undefined); }, [editDirty, item.id, onDirtyChange]);
  useEffect(() => () => onDirtyChange(undefined), [onDirtyChange]);
  useEffect(() => { if (conflicts) conflictRef.current?.focus(); }, [conflicts]);
  const change = (value: Partial<ImprovementDraft>) => {
    setDraft((previous) => ({ ...previous, ...value }));
    if (fieldError && fieldError.field in value) setFieldError(null);
  };
  const startEdit = () => {
    setBase(item);
    setDraft(toImprovementDraft(item));
    images.reset();
    setError('');
    setFieldError(null);
    setOutdated(false);
    setConflicts(undefined);
    requestAnimationFrame(() => focusField('title'));
  };
  const cancel = () => {
    if (editDirty && !window.confirm('編集した内容を取り消しますか？')) return;
    setBase(undefined);
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!base || !operator?.id || !editDirty || saving) return;
    const found = findImprovementError(draft);
    setFieldError(found);
    if (found) { focusField(found.field); return; }
    setSaving(true);
    setError('');
    try {
      const { title, description, links, status, response } = draft;
      const body = new FormData();
      for (const [key, value] of Object.entries({ links, title, description, status, response, version: String(base.version), retainedImageIds: JSON.stringify(draft.images) })) body.append(key, value);
      images.files.forEach((file) => body.append('images', file));
      const updated = await request<ImprovementRequest>(`/${item.id}`, { method: 'PUT', headers: operatorHeaders(operator), body });
      setBase(undefined);
      onSave(updated);
    } catch (err) {
      setError((err as Error).message);
      setOutdated(err instanceof RequestError && err.status === 409);
    } finally { setSaving(false); }
  };
  const takeLatest = async () => {
    if (!base) return;
    setSaving(true);
    try {
      const latest = await request<ImprovementRequest>(`/by-uuid/${item.uuid}`);
      const merged = mergeImprovementDraft(base, draft, latest);
      setDraft(merged.draft);
      setConflicts(merged.conflicts);
      setBase(latest);
      onLatest(latest);
      setError('');
      setOutdated(false);
    } catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <section className="poa-card min-w-0 space-y-4" aria-label="依頼の詳細">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 break-words text-lg font-bold">{item.title}</h2>
          {/* 編集は件名・内容・状況・メモ全部が対象なので、対応メモの見出しの横ではなく件名の行に置く */}
          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge status={item.status} />
            {!editing && <button ref={editButtonRef} type="button" className={SECONDARY} onClick={startEdit}><Pencil size={15} aria-hidden="true" />編集</button>}
          </div>
        </div>
        {/* 日付の途中で折れないよう、項目ごとに折り返す */}
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-relaxed text-slate-600">
          {item.app !== IMPROVEMENT_APP && <span>{item.app}</span>}
          <span className="whitespace-nowrap">受付 {dateLabel(item.createdAt)}</span>
          <span className="whitespace-nowrap">更新 {dateLabel(item.updatedAt)}</span>
          {item.reporter && <span>{item.reporter}{item.reporterId !== null && `（社員ID ${item.reporterId}）`}</span>}
        </p>
      </div>
      {!editing && <p className="whitespace-pre-wrap break-words text-sm">{item.description}</p>}
      {!editing && item.links.length > 0 && <div className="space-y-1"><h3 className="text-sm font-bold">関連リンク</h3><LinkList links={item.links} /></div>}
      {!editing && item.images.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {item.images.map((id, index) => {
            const href = imageUrl(item.id, id);
            return <a key={id} href={href} target="_blank" rel="noopener noreferrer" className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <img src={href} alt={`添付画像 ${index + 1}（別タブで拡大）`} className="aspect-video w-full object-contain" loading="lazy" />
            </a>;
          })}
        </div>
      )}
      <div className="space-y-3 border-t border-slate-200 pt-4">
        {editing ? (
          <form noValidate onSubmit={save} onPaste={images.paste}>
            <fieldset disabled={saving} className="min-w-0 space-y-3">
              {conflicts && <div ref={conflictRef} tabIndex={-1} role="status" className="scroll-mt-4 space-y-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <p>{conflicts.length
                  ? '最新の内容を取り込みました。次の欄は他の利用者も変更しています。このまま保存すると、下の入力で上書きします。'
                  : editDirty ? '最新の内容を取り込みました。入力した内容は残っています。確かめてから、もう一度保存してください。'
                    : '最新の内容を取り込みました。入力した内容は、すでに反映されています。'}</p>
                {conflicts.map(({ label, latest }) => <p key={label} className="whitespace-pre-wrap break-words"><span className="font-semibold">{label}</span>（他の利用者の内容）：{latest || '（空欄）'}</p>)}
              </div>}
              <RequestFields value={draft} error={fieldError} onChange={change} />
              <label className="block text-sm font-semibold">対応状況<select className={INPUT} value={draft.status} onChange={(event) => change({ status: event.target.value as ImprovementStatus })}>
                {IMPROVEMENT_STATUSES.map((entry) => <option key={entry}>{entry}</option>)}
              </select></label>
              <label className="block text-sm font-semibold">対応メモ<textarea className={`${INPUT} field-sizing-content max-h-96 min-h-20`} rows={3} maxLength={4000} value={draft.response} onChange={(event) => change({ response: event.target.value })} /></label>
              <ImageField images={images}>
                {draft.images.map((id, index) => <li key={id} className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  <img src={imageUrl(item.id, id)} alt={`登録済み画像 ${index + 1}`} className="aspect-video w-full object-contain" />
                  <button type="button" aria-label={`登録済み画像 ${index + 1}を外す`} onClick={() => { change({ images: draft.images.filter((image) => image !== id) }); images.clearError(); }} className="absolute right-1 top-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md bg-white shadow-sm"><X size={16} aria-hidden="true" /></button>
                </li>)}
              </ImageField>
              {!operator?.id && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><p>変更履歴に記録する操作者を選んでください。</p><OperatorPicker usage="改善依頼の変更履歴に社員IDと名前を記録します" className={PICKER_IN_FORM} /></div>}
              <div className={SAVE_BAR}>
                {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
                {outdated && <button type="button" className={PRIMARY} onClick={() => void takeLatest()}>最新の内容を取り込む</button>}
                {!outdated && <button type="submit" className={PRIMARY} disabled={!editDirty || !operator?.id}>{saving ? '保存中…' : '変更を保存'}</button>}
                <button type="button" className={SECONDARY} onClick={cancel}>キャンセル</button>
                {!operator?.id && <span className="text-xs text-slate-600">操作者を選ぶと保存できます</span>}
              </div>
            </fieldset>
          </form>
        ) : (
          <>
            <h3 className="text-sm font-bold">対応メモ</h3>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">{item.response || '対応メモはまだありません。'}</p>
          </>
        )}
      </div>
      {/* 保存すると履歴が増えるので、版が変わったら読み直す */}
      <RequestHistory key={item.version} requestId={item.id} />
    </section>
  );
}

const UNFINISHED = '完了以外';
const matchesFilter = (item: ImprovementRequest, filter: string) =>
  !filter || (filter === UNFINISHED ? item.status !== '完了' : item.status === filter);

export function ImprovementRequestsPage({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { selected: operator } = useOperator();
  const [items, setItems] = useState<ImprovementRequest[]>([]);
  const [selected, setSelected] = useState<number>();
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState(EMPTY_TEXT);
  const [fieldError, setFieldError] = useState<FieldError>(null);
  const images = useDraftImages(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  // 編集して未保存の依頼。検索や絞り込みから外れても、保存か取消までは開いたままにする
  const [dirtyId, setDirtyId] = useState<number>();
  const [saved, setSaved] = useState<{ id: number }>();
  const [returned, setReturned] = useState<{ rowId: string }>();
  // 同じ依頼のまま編集を捨てるときに、詳細を作り直す
  const [detailKey, setDetailKey] = useState(0);
  const listHeadingRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const load = async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try { setItems(await request<ImprovementRequest[]>('', { signal })); }
    catch (err) { if (!signal?.aborted) setLoadError((err as Error).message); }
    finally { if (!signal?.aborted) setLoading(false); }
  };
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);
  const keyword = query.trim();
  const matched = items.filter((item) => matchesImprovement(item, keyword));
  const visible = matched.filter((item) => matchesFilter(item, filter));
  // 絞り込みの選択肢に件数を添える（検索語で絞った後の件数。0件の状況を選んで空振りしないように）
  const statusCounts = Object.fromEntries(IMPROVEMENT_STATUSES.map((entry) => [entry, matched.filter((item) => item.status === entry).length]));
  const current = items.find(({ id }) => id === dirtyId) ?? visible.find(({ id }) => id === selected) ?? visible[0];
  const showPanelOnMobile = creating || dirtyId !== undefined || (selected !== undefined && current?.id === selected);
  const hasDraft = Boolean(text.title || text.description || text.links || images.files.length);
  // 1件も無いうちは右の詳細欄に置くものが無い。一覧のカードに案内と登録ボタンを入れて1枚にする
  // （右に案内を置くと狭い画面では詳細欄ごと隠れて、案内が読めなかった）
  const noRequests = !loading && !loadError && items.length === 0 && !creating;

  useEffect(() => {
    const isMobile = window.matchMedia('(max-width: 767px)').matches;
    if (creating || (isMobile && showPanelOnMobile)) panelRef.current?.focus({ preventScroll: true });
    if (isMobile && showPanelOnMobile) panelRef.current?.scrollIntoView({ block: 'start' });
  }, [showPanelOnMobile, creating]);
  useEffect(() => { onDirtyChange(hasDraft || dirtyId !== undefined); }, [hasDraft, dirtyId, onDirtyChange]);
  const confirmDiscardEdit = () => {
    if (dirtyId === undefined) return true;
    if (!window.confirm('編集中の内容を保存せずに移りますか？')) return false;
    setDirtyId(undefined);
    setDetailKey((key) => key + 1);
    return true;
  };
  // 登録・保存のあと、結果の知らせと一覧のその行が見えるところへ戻す
  useEffect(() => {
    if (!saved) return;
    panelRef.current?.focus({ preventScroll: true });
    if (panelRef.current && panelRef.current.getBoundingClientRect().top < 0) panelRef.current.scrollIntoView({ block: 'start' });
    document.getElementById(`improvement-row-${saved.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [saved]);
  const clearDraft = () => { setText(EMPTY_TEXT); setFieldError(null); images.reset(); };
  const startCreate = () => {
    if (!confirmDiscardEdit()) return;
    setCreating(true);
    setFormError('');
    setFieldError(null);
    images.clearError();
    setMessage('');
  };
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const returnToList = () => {
    if (!confirmDiscardEdit()) return;
    // 狭い画面では、一覧の先頭ではなく見ていた行へ戻す
    const rowId = !creating && selected !== undefined ? `improvement-row-${selected}` : '';
    setCreating(false);
    setSelected(undefined);
    setReturned({ rowId });
  };
  useEffect(() => {
    if (returned) (document.getElementById(returned.rowId) ?? listHeadingRef.current)?.focus();
  }, [returned]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!operator?.id || saving) return;
    const found = findImprovementError(text);
    setFieldError(found);
    if (found) { focusField(found.field); return; }
    setSaving(true);
    setFormError('');
    setMessage('');
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries(text)) form.append(key, value);
      images.files.forEach((file) => form.append('images', file));
      const item = await request<ImprovementRequest>('', { method: 'POST', body: form, headers: operatorHeaders(operator) });
      setItems((previous) => [item, ...previous]);
      setFilter('');
      setQuery('');
      setSelected(item.id);
      setCreating(false);
      clearDraft();
      setMessage('改善依頼を登録しました。');
      setSaved({ id: item.id });
    } catch (err) { setFormError((err as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <>
      <header className="poa-header poa-management-heading flex min-h-[57px] flex-wrap items-center justify-between gap-2 px-4 py-1.5">
        <h1 className="flex items-center gap-2 text-lg font-bold"><MessageSquarePlus size={20} aria-hidden="true" className="text-emerald-700" />アプリの改善依頼</h1>
        {/* 0件のときは一覧のカードに同じボタンがあるので、ヘッダーには出さない */}
        {!creating && !noRequests && <button type="button" className={PRIMARY} onClick={startCreate}><Plus size={16} aria-hidden="true" />{hasDraft ? '入力を再開' : '改善を依頼'}</button>}
      </header>
    <main className="poa-management-content mx-auto w-full max-w-7xl space-y-5 px-4 py-5 md:px-7">
      <div className="grid items-start gap-4 md:grid-cols-[minmax(230px,1fr)_minmax(0,2fr)]">
        {/* 広い画面では一覧の枠を画面の高さに収めて留める（一覧だけ 65vh にしていた頃は、件数が増えると枠が画面より高くなり
            ページと一覧の2か所でスクロールが起きた）。97px = 枠の上端77px＋下の余白20px */}
        <aside aria-labelledby="improvement-list-heading" className={`poa-card min-w-0 space-y-3 md:sticky md:top-4 md:flex md:max-h-[calc(100dvh-97px)] md:flex-col ${showPanelOnMobile ? 'hidden' : ''} ${noRequests ? 'md:col-span-2 md:max-w-2xl' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 ref={listHeadingRef} id="improvement-list-heading" tabIndex={-1} className="text-base font-bold">依頼一覧</h2>
            <button type="button" className={`${SECONDARY} w-11 justify-center px-0`} aria-label="一覧を更新" title="一覧を更新" onClick={() => void load()} disabled={loading}><RefreshCw size={16} aria-hidden="true" /></button>
          </div>
          {/* 1件も無いうちは検索・絞り込みを出さない（「すべての対応状況（0）」と空の一覧が並ぶだけだった） */}
          {(loading || items.length > 0) && <div className="grid gap-2">
            <label className="relative block">
              <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-slate-500" aria-hidden="true" />
              <input type="search" aria-label="改善依頼を検索" placeholder="件名・内容・メモで検索" className={`${INPUT} mt-0 min-h-11 pl-9`} value={query} onChange={(event) => { setQuery(event.target.value); setSelected(dirtyId); }} />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select aria-label="対応状況で絞る" className={`${INPUT} mt-0 min-h-10 w-auto max-w-full`} value={filter} onChange={(event) => { setFilter(event.target.value); setSelected(dirtyId); }}>
                <option value="">すべての対応状況（{matched.length}）</option><option value={UNFINISHED}>完了以外（{matched.length - statusCounts['完了']}）</option>{IMPROVEMENT_STATUSES.map((entry) => <option key={entry} value={entry}>{entry}（{statusCounts[entry]}）</option>)}
              </select>
              <p role="status" className="text-xs tabular-nums text-slate-600">{loading ? '読み込み中…' : `${visible.length}件`}</p>
            </div>
          </div>}
          {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
          {!loading && !loadError && visible.length === 0 && (
            <div className="rounded-lg bg-slate-50 px-3 py-4 text-sm text-slate-600">
              <p>{filter || keyword ? '条件に一致する依頼はありません。' : '改善依頼はまだありません。'}</p>
              {noRequests && <>
                <p className="mt-1">使っていて困ったこと・こうなると助かることを、画面の名前と一緒に送ってください。画像も{MAX_IMPROVEMENT_IMAGES}枚まで付けられます。</p>
                <button type="button" className={`${PRIMARY} mt-3`} onClick={startCreate}><Plus size={16} aria-hidden="true" />{hasDraft ? '入力を再開' : '改善を依頼'}</button>
              </>}
              {(filter || keyword) && <button type="button" className="mt-2 cursor-pointer text-emerald-800 underline" onClick={() => { setFilter(''); setQuery(''); setSelected(dirtyId); }}>絞り込みを解除</button>}
            </div>
          )}
          {visible.length > 0 && <ul className="space-y-1 md:min-h-48 md:flex-1 md:overflow-y-auto">
            {visible.map((item) => <li key={item.id}>
              <button id={`improvement-row-${item.id}`} type="button" aria-current={!creating && current?.id === item.id ? 'true' : undefined} disabled={saving} onClick={() => {
                if (item.id !== current?.id && !confirmDiscardEdit()) return;
                setCreating(false);
                setSelected(item.id);
                setMessage('');
              }} className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-100 aria-current:md:bg-emerald-50 aria-current:md:ring-1 aria-current:md:ring-inset aria-current:md:ring-emerald-700">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{item.title}</span>
                  <span className="text-xs text-slate-600">更新 {dateLabel(item.updatedAt, true)}{item.images.length > 0 && ` · 画像${item.images.length}枚`}</span>
                </span>
                <StatusBadge status={item.status} />
                <ChevronRight size={15} className="shrink-0 text-slate-500 md:hidden" aria-hidden="true" />
              </button>
            </li>)}
          </ul>}
        </aside>
        {!noRequests && <div ref={panelRef} tabIndex={-1} className={`min-w-0 space-y-3 ${showPanelOnMobile ? '' : 'hidden md:block'}`}>
          <button type="button" className={`${SECONDARY} md:hidden`} onClick={returnToList} disabled={saving}><ArrowLeft size={16} aria-hidden="true" />依頼一覧へ</button>
          {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}
        {creating ? (
          <form noValidate onSubmit={save} onPaste={images.paste} className="poa-card min-w-0">
            <h2 className="mb-4 text-lg font-bold">改善依頼を登録</h2>
            <fieldset disabled={saving} className="min-w-0 space-y-3">
              <RequestFields value={text} error={fieldError} onChange={(value) => {
                setText((previous) => ({ ...previous, ...value }));
                if (fieldError && fieldError.field in value) setFieldError(null);
              }} />
              <ImageField images={images} />
              {!operator?.id && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><p>依頼の登録者を社員台帳から選んでください。</p><OperatorPicker usage="改善依頼の登録者として社員IDと名前を記録します" className={PICKER_IN_FORM} /></div>}
              <div className={SAVE_BAR}>
                {formError && <p role="alert" className="w-full text-sm text-red-700">{formError}</p>}
                <button type="submit" className={PRIMARY} disabled={!operator?.id}>{saving ? '登録中…' : '登録する'}</button>
                <button type="button" className={SECONDARY} onClick={returnToList}>いったん閉じる</button>
                {hasDraft && <button type="button" className="min-h-11 cursor-pointer px-2 text-sm text-red-700 underline" onClick={() => {
                  if (!window.confirm('入力した内容と添付画像を破棄しますか？')) return;
                  clearDraft();
                  returnToList();
                }}>下書きを破棄</button>}
                {!operator?.id && <span className="text-xs text-slate-600">登録者を選ぶと登録できます</span>}
              </div>
            </fieldset>
          </form>
        ) : current ? <RequestDetail key={`${current.id}:${detailKey}`} item={current} operator={operator} onSave={(item) => {
          setItems((previous) => [item, ...previous.filter(({ id }) => id !== item.id)]);
          if (!matchesFilter(item, filter)) setFilter('');
          if (!matchesImprovement(item, keyword)) setQuery('');
          setSelected(item.id);
          setMessage('変更を保存しました。');
          setSaved({ id: item.id });
        }} onLatest={(item) => setItems((previous) => previous.map((entry) => entry.id === item.id ? item : entry))} onDirtyChange={setDirtyId} /> : (
          <p className="poa-card text-sm text-slate-600">一覧から依頼を選ぶか、新しく登録してください。</p>
        )}
        </div>}
      </div>
    </main>
    </>
  );
}
