import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUp, ExternalLink, FileText, Landmark, Pencil, Plus, Search, Upload } from 'lucide-react';
import { selectedOperatorHeaders } from '@/shared/staff-directory/operator';
import { FinancialPdfPreview } from './FinancialPdfPreview';
import { filledProcedureTypes } from '@/utils/powerOfAttorney/procedureStatus';
import { warekiFromIsoDate } from '@/utils/powerOfAttorney/wareki';
import {
  INSTITUTION_TYPES, PROCEDURE_FIELDS, PROCEDURE_TYPES, REGIONS, emptyInstitution, emptyProcedure,
  type Institution, type InstitutionInput, type ProcedureType,
} from '@/constants/financialProcedures';

const API = '/power-of-attorney/api/financial-procedures';
const FIELD = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const BUTTON = 'poa-secondary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold disabled:opacity-50';
const PRIMARY = 'poa-primary inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';
const LINK = 'inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 underline underline-offset-2';
type Pdf = { id: number; procedureType: ProcedureType; filename: string };

async function request<T>(path = '', init?: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error ?? '処理できませんでした。時間をおいてお試しください。');
  return data as T;
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s/g, '');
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

export function FinancialProceduresPage() {
  const [records, setRecords] = useState<Institution[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [kind, setKind] = useState('');
  // 手続き情報を入れた金融機関だけに絞る（80件の大半は未登録で、入れたものを探しにくかった）
  const [onlyFilled, setOnlyFilled] = useState(false);
  const [type, setType] = useState<ProcedureType>('balance');
  const [draft, setDraft] = useState<InstitutionInput | Institution>();
  const [pdfs, setPdfs] = useState<Pdf[]>([]);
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

  const filtered = records.filter((item) =>
    (!region || item.region === region) && (!kind || item.kind === kind) &&
    (!onlyFilled || filledProcedureTypes(item.procedures).length > 0) &&
    normalize(`${item.name} ${item.aliases}`).includes(normalize(query))
  );
  const current = records.find(({ id }) => id === selectedId) ?? filtered[0];
  const currentId = current?.id;
  useEffect(() => {
    const controller = new AbortController();
    setPdfs([]);
    setPreview(undefined);
    setPdfError('');
    setPdfNotice('');
    if (currentId === undefined) return;
    setPdfLoading(true);
    request<Pdf[]>(`/${currentId}/pdfs`, { signal: controller.signal })
      .then(setPdfs)
      .catch((err: Error) => { if (!controller.signal.aborted) setPdfError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setPdfLoading(false); });
    return () => controller.abort();
  }, [currentId]);

  useEffect(() => {
    if (!draft) return;
    const preventLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', preventLeave);
    return () => window.removeEventListener('beforeunload', preventLeave);
  }, [draft]);

  const edit = (value: InstitutionInput | Institution) => {
    setError('');
    setMessage('');
    setDraft(value);
  };
  const select = (id: number) => {
    if (draft && !window.confirm('編集中の内容を取り消して、別の金融機関を開きますか？')) return;
    setSelectedId(id);
    setDraft(undefined);
    setError('');
    setMessage('');
    if (window.matchMedia('(max-width: 767px)').matches) {
      document.getElementById('financial-detail')?.scrollIntoView({ block: 'start' });
    }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || busy) return;
    const existing = 'id' in draft ? draft : null;
    setBusy(true);
    setError('');
    try {
      const saved = await request<Institution>(existing ? `/${existing.id}` : '', {
        method: existing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...selectedOperatorHeaders() },
        body: JSON.stringify(draft),
      });
      setRecords((items) => existing ? items.map((item) => item.id === saved.id ? saved : item) : [...items, saved]);
      setSelectedId(saved.id);
      setDraft(undefined);
      setMessage('保存しました。');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const addPdf = async (file: File) => {
    if (currentId === undefined || busy) return;
    setBusy(true);
    setPdfWork('uploading');
    setPdfError('');
    setPdfNotice('');
    const data = new FormData();
    data.append('pdf', file);
    data.append('procedureType', type);
    try {
      const pdf = await request<Pdf>(`/${currentId}/pdfs`, { method: 'POST', body: data });
      setPdfs((items) => [...items, pdf]);
      setPdfNotice(`「${pdf.filename}」を添付しました。`);
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); setPdfWork(undefined); }
  };

  const pdfUrl = (pdf: Pdf) => `${API}/${currentId}/pdfs/${pdf.id}`;
  const deletePdf = async (pdf: Pdf) => {
    if (!window.confirm(`「${pdf.filename}」を削除しますか？`)) return;
    setBusy(true);
    setPdfWork('deleting');
    setPdfError('');
    setPdfNotice('');
    try {
      await request(`/${currentId}/pdfs/${pdf.id}`, { method: 'DELETE' });
      setPdfs((items) => items.filter(({ id }) => id !== pdf.id));
      if (preview?.id === pdf.id) setPreview(undefined);
      setPdfNotice(`「${pdf.filename}」を削除しました。`);
    } catch (err) { setPdfError((err as Error).message); }
    finally { setBusy(false); setPdfWork(undefined); }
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
    edit({ ...emptyInstitution(), name });
    if (window.matchMedia('(max-width: 767px)').matches) document.getElementById('financial-detail')?.scrollIntoView({ block: 'start' });
  };
  const visiblePdfs = pdfs.filter((pdf) => pdf.procedureType === type);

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
              <input type="search" placeholder="例: 阿波、JA、信金" className={`${FIELD} pl-9`} value={query} onChange={(event) => setQuery(event.target.value)} />
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-sm">地域<select className={`${FIELD} mt-1`} value={region} onChange={(event) => setRegion(event.target.value)}><option value="">すべて</option>{REGIONS.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="min-w-0 text-sm">業態<select className={`${FIELD} mt-1`} value={kind} onChange={(event) => setKind(event.target.value)}><option value="">すべて</option>{INSTITUTION_TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:text-slate-400">
            <input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={onlyFilled} disabled={filledCount === 0 && !onlyFilled} onChange={(event) => setOnlyFilled(event.target.checked)} />
            <span className="whitespace-nowrap">手続き情報ありだけ<span className="text-xs text-slate-600">（{filledCount}件）</span></span>
          </label>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <p className="flex items-center gap-2">
              {loading ? '読み込み中…' : filtering ? `${filtered.length}件 / 全${records.length}件` : `${filtered.length}件`}
              {filtering && !loading && filtered.length > 0 ? <button type="button" className="min-h-9 cursor-pointer underline" onClick={clearFilters}>条件をクリア</button> : null}
            </p>
            <button type="button" className="min-h-9 cursor-pointer underline disabled:opacity-50" disabled={loading || !!draft} onClick={() => void load()}>一覧を読み直す</button>
          </div>
          {!loading && filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-600">
              <p>{records.length === 0 ? '登録された金融機関はありません。' : '条件に合う金融機関はありません。'}</p>
              <div className="mt-3 flex flex-col items-center gap-2">
                {filtering ? <button type="button" className={BUTTON} onClick={clearFilters}>条件をクリア</button> : null}
                <button type="button" className={`${BUTTON} poa-next`} disabled={busy || !!draft} onClick={() => startCreate(query.trim())}>
                  <Plus className="h-4 w-4" aria-hidden="true" />{query.trim() ? `「${query.trim()}」を新しく登録` : '新しく登録'}
                </button>
              </div>
            </div>
          ) : (
            <ul className="max-h-64 space-y-1 overflow-y-auto md:max-h-none md:min-h-48 md:flex-1">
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
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
          {!current && !draft && <p className="text-sm text-slate-600">金融機関を検索するか、新しく登録してください。</p>}
          {(current || draft) && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-bold">{draft && !('id' in draft) ? '金融機関の新規登録' : current?.name}</h2>
                  {current && !draft && <>
                    <p className="text-sm text-slate-600">{current.region} · {current.kind} · {current.nameCheckedOn ? `名称確認日 ${dateLabel(current.nameCheckedOn)}` : '名称未確認'}</p>
                    {current.aliases && <p className="mt-1 text-sm text-slate-600">別名・旧名 {current.aliases}</p>}
                    {current.website && <a className={LINK} href={current.website} target="_blank" rel="noopener noreferrer">金融機関の公式サイト <ExternalLink size={14} aria-hidden="true" /></a>}
                  </>}
                </div>
                {current && !draft && <button type="button" className={BUTTON} onClick={() => edit(current)}><Pencil size={15} aria-hidden="true" />登録内容を編集</button>}
              </div>
              <div role="group" aria-label="相続手続きの種類" className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
                {PROCEDURE_TYPES.map((item) => {
                  const filled = filledTypes.includes(item.id);
                  return (
                    <button key={item.id} type="button" aria-pressed={type === item.id} aria-label={`${item.label}（${filled ? '登録あり' : '未登録'}）`} onClick={() => { setType(item.id); setPreview(undefined); setPdfNotice(''); }} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold hover:bg-slate-100 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-emerald-700">
                      {/* 情報の入っている手続きだけ印を付ける。開かなくても未登録のタブが分かる */}
                      <span className={`h-2 w-2 shrink-0 rounded-full ${filled ? 'bg-emerald-600' : 'border border-slate-300'}`} aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {draft ? (
                <form className="space-y-4" onSubmit={save}>
                  <fieldset disabled={busy} className="space-y-4">
                    <details open={!('id' in draft)} className="rounded-lg bg-slate-50 p-3">
                      <summary className="cursor-pointer text-sm font-semibold">金融機関の基本情報</summary>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="text-sm">金融機関名<input required maxLength={120} className={`${FIELD} mt-1`} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
                        <label className="text-sm">別名・旧名<input maxLength={300} className={`${FIELD} mt-1`} value={draft.aliases} onChange={(event) => setDraft({ ...draft, aliases: event.target.value })} /></label>
                        <label className="text-sm">地域<select className={`${FIELD} mt-1`} value={draft.region} onChange={(event) => setDraft({ ...draft, region: event.target.value as InstitutionInput['region'] })}>{REGIONS.map((item) => <option key={item}>{item}</option>)}</select></label>
                        <label className="text-sm">業態<select className={`${FIELD} mt-1`} value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as InstitutionInput['kind'] })}>{INSTITUTION_TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
                        <label className="text-sm">公式サイト<input type="url" className={`${FIELD} mt-1`} value={draft.website} onChange={(event) => setDraft({ ...draft, website: event.target.value })} /></label>
                        <label className="text-sm">名称確認日<input type="date" className={`${FIELD} mt-1`} value={draft.nameCheckedOn} onChange={(event) => setDraft({ ...draft, nameCheckedOn: event.target.value })} /><WarekiHint iso={draft.nameCheckedOn} /></label>
                      </div>
                    </details>
                    {/* どの手続きの欄を入力しているかを欄の上に。タブを切り替えても入力は残り、保存は4種類まとめて */}
                    <div>
                      <h3 className="text-sm font-bold">{typeLabel}の手続き</h3>
                      <p className="text-xs text-slate-600">上のボタンでほかの手続きに切り替えても入力は残ります。保存すると4種類まとめて登録します。</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {PROCEDURE_FIELDS.map(({ key, label }, index) => {
                        const update = (value: string) => setDraft({ ...draft, procedures: { ...draft.procedures, [type]: { ...(procedure ?? emptyProcedure()), [key]: value } } });
                        return <label key={key} className="block text-sm font-medium">{label}
                          {index < 4
                            ? <textarea rows={3} maxLength={2000} className={`${FIELD} mt-1`} value={procedure?.[key] ?? ''} onChange={(event) => update(event.target.value)} />
                            : <input type={key === 'checkedOn' ? 'date' : key.endsWith('Url') ? 'url' : 'text'} maxLength={2000} className={`${FIELD} mt-1`} value={procedure?.[key] ?? ''} onChange={(event) => update(event.target.value)} />}
                          {key === 'checkedOn' ? <WarekiHint iso={procedure?.checkedOn ?? ''} /> : null}
                        </label>;
                      })}
                    </div>
                    <p className="text-xs text-slate-600">PDFは保存したあと、該当の手続きから添付できます。</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" className={PRIMARY}>{busy ? '保存中…' : '保存'}</button>
                      <button type="button" className={BUTTON} onClick={() => { setDraft(undefined); setError(''); }}>キャンセル</button>
                    </div>
                  </fieldset>
                </form>
              ) : (
                <>
                  {filledTypes.includes(type) || visiblePdfs.length ? (
                    <p className="text-sm font-semibold text-slate-700">{procedure?.checkedOn ? `確認日 ${dateLabel(procedure.checkedOn)}` : '確認日は未入力'}</p>
                  ) : (
                    <div className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-600">
                      <p>{typeLabel}の手続き情報はまだ登録されていません。</p>
                      {current ? <button type="button" className={`${BUTTON} poa-next mt-3`} disabled={busy} onClick={() => edit(current)}><Pencil size={15} aria-hidden="true" />{typeLabel}の手続きを登録</button> : null}
                    </div>
                  )}
                  {procedure && <dl className="grid gap-3 sm:grid-cols-2">
                    {PROCEDURE_FIELDS.filter(({ key }) => key !== 'checkedOn' && !!procedure[key]).map(({ key, label }) => (
                      <div key={key} className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm">
                        <dt className="font-semibold">{label}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words">{key.endsWith('Url') ? <a className={LINK} href={procedure[key]} target="_blank" rel="noopener noreferrer">リンクを開く <ExternalLink size={14} aria-hidden="true" /></a> : procedure[key]}</dd>
                      </div>
                    ))}
                  </dl>}
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">添付PDF</h3>
                      <label className={`${BUTTON} focus-within:outline-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50`}><Upload size={15} aria-hidden="true" />{pdfWork === 'uploading' ? '添付中…' : 'PDFを添付'}<input aria-label="PDFを添付" className="sr-only" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) void addPdf(file);
                      }} /></label>
                    </div>
                    {pdfError && <p role="alert" className="text-sm text-red-700">{pdfError}</p>}
                    <p role="status" className="text-sm text-emerald-800 empty:hidden">{pdfWork === 'deleting' ? '削除中…' : pdfNotice}</p>
                    {pdfLoading && <p className="text-sm text-slate-600">読み込み中…</p>}
                    {!pdfLoading && !visiblePdfs.length && <p className="text-sm text-slate-600">添付されたPDFはありません。</p>}
                    <ul className="space-y-1">
                      {visiblePdfs.map((pdf) => (
                        <li key={pdf.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <button type="button" className={BUTTON} aria-pressed={preview?.id === pdf.id} onClick={() => setPreview(preview?.id === pdf.id ? undefined : pdf)}><FileText size={15} aria-hidden="true" />{pdf.filename}をプレビュー</button>
                          <button type="button" className="min-h-10 cursor-pointer px-2 text-sm text-red-700 underline disabled:cursor-not-allowed disabled:opacity-50" disabled={busy} onClick={() => void deletePdf(pdf)}>削除</button>
                        </li>
                      ))}
                    </ul>
                    {preview && <FinancialPdfPreview
                      resource={{ id: preview.id, title: preview.filename, filename: preview.filename }}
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
