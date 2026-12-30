import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Download, History, Pencil, Plus, Printer, Save, Trash2 } from 'lucide-react';
import {
  EMPTY_GUIDELINE_META, GUIDELINE_DEFAULT, guidelineDetails, validGuidelineBlocks, validGuidelineMeta,
  type GuidelineBlock, type GuidelineContent, type GuidelineDocumentData, type GuidelineMeta, type GuidelineRevision, type GuidelineSummary,
} from '@/constants/guideline';
import { exportFileName } from '@/utils/exportFileName';

const API = '/inheritance-tax-docs/api/guideline';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700';
const primary = button + ' border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:hover:bg-emerald-800';
const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
const panel = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800';
const labels = { title: 'タイトル', heading: '見出し', paragraph: '本文', item: '項目' };
const kindLabels = { standard: '標準版', template: 'テンプレート', customer: '顧客別' };

async function request<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const response = await fetch(API + path, body === undefined ? undefined : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? '操作に失敗しました。');
  return result;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function GuidelineDocument({ content, scale = 1 }: { content: GuidelineContent; scale?: number }) {
  const details = guidelineDetails(content.meta);
  return <article className="guideline-document" style={{ '--guideline-scale': scale } as CSSProperties}>
    {content.blocks.map(({ kind, text }, index) => {
      if (kind === 'title') return <div key={index}><h1>{text}</h1>{details && <p className="guideline-details">{details}</p>}</div>;
      if (kind === 'heading') return <h2 key={index}>{text}</h2>;
      if (kind === 'item') {
        const [heading, ...body] = text.split('\n');
        return <div key={index} className="guideline-item"><strong>{heading}</strong>{body.length > 0 && <p>{body.join('\n')}</p>}</div>;
      }
      return <p key={index}>{text}</p>;
    })}
  </article>;
}

function MetaFields({ meta, onChange, customer, disabled }: {
  meta: GuidelineMeta; onChange: (meta: GuidelineMeta) => void; customer: boolean; disabled: boolean;
}) {
  const fields = customer ? [
    { key: 'name', label: '文書名', type: 'text' }, { key: 'customer', label: '顧客名', type: 'text' },
    { key: 'date', label: '作成日', type: 'date' }, { key: 'contact', label: '担当者', type: 'text' },
  ] as const : [{ key: 'name', label: '文書名', type: 'text' }] as const;
  return <div className="grid gap-3 sm:grid-cols-2">
    {fields.map(({ key, label, type }) => <label key={key} className="text-sm font-bold">{label}
      <input className={field} type={type} value={meta[key]} maxLength={100} disabled={disabled}
        onChange={event => onChange({ ...meta, [key]: event.target.value })} />
    </label>)}
  </div>;
}

export function GuidelinePage() {
  const [doc, setDoc] = useState<GuidelineDocumentData | null>(null);
  const [saved, setSaved] = useState<GuidelineDocumentData | null>(null);
  const [list, setList] = useState<GuidelineSummary[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<GuidelineRevision[] | null>(null);
  const [revision, setRevision] = useState<GuidelineRevision | null>(null);
  const [creation, setCreation] = useState<'template' | 'customer' | null>(null);
  const [source, setSource] = useState('standard');
  const [newMeta, setNewMeta] = useState(EMPTY_GUIDELINE_META);
  const [addKind, setAddKind] = useState<Exclude<GuidelineBlock['kind'], 'title'>>('item');
  const [scale, setScale] = useState(1);
  const [overflow, setOverflow] = useState(false);
  const measure = useRef<HTMLDivElement>(null);
  const dirty = doc !== null && JSON.stringify(doc) !== JSON.stringify(saved);
  const valid = doc !== null && validGuidelineBlocks(doc.blocks) && validGuidelineMeta(doc.meta) &&
    !!doc.meta.name.trim() && (doc.kind !== 'customer' || !!doc.meta.customer.trim());

  const accept = (data: GuidelineDocumentData) => {
    setDoc(data); setSaved(data); setEditing(false); setHistory(null); setRevision(null);
    setList(current => current.some(item => item.id === data.id)
      ? current.map(item => item.id === data.id ? data : item) : [...current, data]);
  };
  useEffect(() => {
    let active = true;
    Promise.all([request<GuidelineSummary[]>('/documents'), request<GuidelineDocumentData>('/')])
      .then(([documents, data]) => { if (active) { setList(documents); setDoc(data); setSaved(data); } })
      .catch(() => { if (active) setError('ガイドラインを読み込めませんでした。'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useLayoutEffect(() => {
    const wrapper = measure.current;
    const paper = wrapper?.querySelector<HTMLElement>('.guideline-document');
    if (!paper) return;
    const fit = () => {
      let candidate = 1;
      paper.style.setProperty('--guideline-scale', String(candidate));
      while (paper.getBoundingClientRect().height > 1005 && candidate > 0.77) {
        candidate = Math.max(0.77, Math.round((candidate - 0.025) * 1000) / 1000);
        paper.style.setProperty('--guideline-scale', String(candidate));
      }
      setScale(candidate); setOverflow(paper.getBoundingClientRect().height > 1005);
    };
    fit();
    let active = true;
    void document.fonts.ready.then(() => { if (active) fit(); });
    return () => { active = false; };
  }, [doc]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '操作に失敗しました。'); }
    finally { setBusy(false); }
  };
  const discard = () => !dirty || window.confirm('未保存の変更を破棄しますか？');
  const choose = (id: string) => {
    if (!discard()) return;
    void run(async () => { accept(await request<GuidelineDocumentData>('/documents/' + id)); setCreation(null); });
  };
  const save = () => {
    if (!valid) return;
    void run(async () => {
      accept(await request<GuidelineDocumentData>('/documents/' + doc.id, doc, 'PUT'));
      setMessage('保存しました。');
    });
  };
  const startCreation = (kind: 'template' | 'customer') => {
    if (!discard()) return;
    setDoc(saved); setEditing(false); setHistory(null); setRevision(null);
    setCreation(kind); setSource(doc?.kind === 'template' ? doc.id : 'standard');
    setNewMeta({ ...EMPTY_GUIDELINE_META, date: kind === 'customer' ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date()) : '' });
  };
  const create = () => {
    if (!creation) return;
    void run(async () => {
      const data = await request<GuidelineDocumentData>('/documents', { kind: creation, sourceId: source, meta: newMeta });
      accept(data); setCreation(null); setEditing(true); setMessage('新しい文書を作成しました。');
    });
  };
  const updateBlocks = (blocks: GuidelineBlock[]) => setDoc(current => current ? { ...current, blocks } : current);
  const move = (index: number, direction: number) => {
    if (!doc) return;
    const blocks = [...doc.blocks];
    [blocks[index], blocks[index + direction]] = [blocks[index + direction], blocks[index]];
    updateBlocks(blocks);
  };
  const restore = (content: GuidelineContent) => {
    if (!doc || !discard()) return;
    setDoc({ ...doc, blocks: content.blocks, meta: content.meta }); setEditing(true);
    setRevision(null); setHistory(null); setMessage('復元内容を確認して保存してください。');
  };
  const exportDocument = (format: 'docx' | 'pdf') => {
    if (!valid) return;
    void run(async () => {
      const name = exportFileName([doc.meta.customer, doc.blocks[0].text], format);
      if (format === 'docx') {
        const { createGuidelineWord } = await import('@/utils/guidelineWord');
        download(await createGuidelineWord(doc.blocks, doc.meta, scale), name);
      } else {
        const response = await fetch(API + '/pdf', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...doc, scale }),
        });
        if (!response.ok) throw new Error('PDFの作成に失敗しました。時間をおいて再試行してください。');
        download(await response.blob(), name);
      }
      setMessage('ダウンロードしました。');
    });
  };

  return <main className="mx-auto max-w-5xl p-4 md:p-8 print:p-0">
    <style media="print">{'@page { size: A4 portrait; margin: 15mm; }'}</style>
    <div className="no-print mb-5 space-y-4">
      <Link to="/resources" onClick={event => { if (!discard()) event.preventDefault(); }} className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-300">参考資料に戻る</Link>
      <h1 className="text-2xl font-bold">相続対策の基本ガイドライン</h1>
      <section className={panel + ' space-y-3'}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-60 flex-1 text-sm font-bold">文書を選択
            <select className={field} value={doc?.id ?? ''} disabled={busy || !doc} onChange={event => choose(event.target.value)}>
              {(['standard', 'template', 'customer'] as const).map(kind => <optgroup key={kind} label={kindLabels[kind]}>
                {list.filter(item => item.kind === kind).map(item => <option key={item.id} value={item.id}>{item.meta.customer ? item.meta.customer + '｜' : ''}{item.meta.name}</option>)}
              </optgroup>)}
            </select>
          </label>
          <button className={button} disabled={busy || !doc} onClick={() => startCreation('template')}><Plus size={16} />テンプレート作成</button>
          <button className={primary} disabled={busy || !doc} onClick={() => startCreation('customer')}><Plus size={16} />顧客別文書作成</button>
        </div>
        {creation && <div className="space-y-3 border-t border-slate-200 pt-3">
          <h2 className="font-bold">{kindLabels[creation]}の新規作成</h2>
          <label className="block text-sm font-bold">作成元
            <select className={field} value={source} disabled={busy} onChange={event => setSource(event.target.value)}>
              {list.filter(item => item.kind !== 'customer').map(item => <option key={item.id} value={item.id}>{item.meta.name}</option>)}
            </select>
          </label>
          <MetaFields meta={newMeta} onChange={setNewMeta} customer={creation === 'customer'} disabled={busy} />
          <div className="flex gap-2"><button className={primary} disabled={busy || !newMeta.name.trim() || (creation === 'customer' && !newMeta.customer.trim())} onClick={create}>作成</button>
            <button className={button} disabled={busy} onClick={() => setCreation(null)}>キャンセル</button></div>
        </div>}
      </section>
      {doc && <section className={panel + ' space-y-3'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">{kindLabels[doc.kind]} · {doc.meta.name}</h2>
          <p className="text-xs text-slate-500">更新日時 {saved?.updatedAt ? new Date(saved.updatedAt).toLocaleString('ja-JP') : '記録なし'}・版 {doc.version}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editing ? <><button className={primary} disabled={!valid || busy} onClick={save}><Save size={16} />保存</button>
            <button className={button} disabled={busy} onClick={() => { setDoc(saved); setEditing(false); }}>キャンセル</button></>
            : <button className={primary} disabled={busy || !!creation} onClick={() => { setEditing(true); setHistory(null); }}><Pencil size={16} />編集</button>}
          <button className={button} disabled={busy} onClick={() => {
            if (history) { setHistory(null); setRevision(null); return; }
            void run(async () => setHistory(await request<GuidelineRevision[]>('/documents/' + doc.id + '/history')));
          }}><History size={16} />編集履歴</button>
          <button className={button} disabled={busy} onClick={() => restore({ blocks: GUIDELINE_DEFAULT, meta: doc.meta })}>原本に戻す</button>
          <button className={button} disabled={!valid || busy} onClick={() => window.print()}><Printer size={16} />印刷プレビュー</button>
          <button className={button} disabled={!valid || busy} onClick={() => exportDocument('docx')}><Download size={16} />Word</button>
          <button className={button} disabled={!valid || busy} onClick={() => exportDocument('pdf')}><Download size={16} />PDF</button>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">{overflow ? '文章量が多いため、読みやすさを保って複数ページに出力します。' : 'A4縦1枚に自動調整'}（本文 約{(11 * scale).toFixed(1)}pt）{dirty && '・未保存の変更あり'}</p>
        {busy && <p role="status" className="text-sm">処理中…</p>}
      </section>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{message}</p>}
      {history && doc && <section className={panel + ' space-y-3'}>
        <h2 className="font-bold">編集履歴</h2>
        <div className="max-h-60 space-y-2 overflow-y-auto">
          {history.map(item => <div key={item.version} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <span className="text-sm">版 {item.version}　{item.updatedAt ? new Date(item.updatedAt).toLocaleString('ja-JP') : '移行前（日時記録なし）'}{item.version === doc.version && '（現在）'}</span>
            <button className={button} onClick={() => setRevision(item)}>内容を確認</button>
          </div>)}
        </div>
        {revision && <><div className="flex items-center justify-between gap-2"><h3 className="font-bold">版 {revision.version} の内容</h3><button className={primary} onClick={() => restore(revision)}>この版に復元</button></div>
          <div className="rounded-lg border border-slate-200 p-4"><GuidelineDocument content={revision} /></div></>}
      </section>}
      {doc && editing && <section className={panel + ' space-y-4'}>
        <MetaFields meta={doc.meta} customer={doc.kind === 'customer'} disabled={busy} onChange={meta => setDoc({ ...doc, meta })} />
        <p className="text-sm">印刷・ダウンロードには未保存の入力も反映されます。</p>
        {doc.blocks.map((block, index) => <div key={index} className="space-y-2 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={'guideline-block-' + index} className="text-sm font-bold">{index + 1}. {labels[block.kind]}</label>
            {index > 0 && <div className="flex gap-1">
              <button className={button} disabled={busy || index === 1} aria-label={index + '番目を上へ'} onClick={() => move(index, -1)}><ArrowUp size={16} /></button>
              <button className={button} disabled={busy || index === doc.blocks.length - 1} aria-label={index + '番目を下へ'} onClick={() => move(index, 1)}><ArrowDown size={16} /></button>
              <button className={button} disabled={busy} aria-label={index + '番目を削除'} onClick={() => updateBlocks(doc.blocks.filter((_, i) => i !== index))}><Trash2 size={16} /></button>
            </div>}
          </div>
          <textarea id={'guideline-block-' + index} className={field + ' resize-y'} value={block.text} maxLength={3000} disabled={busy}
            rows={Math.max(2, Math.ceil(block.text.length / 45) + 1)} onChange={event => updateBlocks(doc.blocks.map((item, i) => i === index ? { ...item, text: event.target.value } : item))} />
        </div>)}
        <div className="flex items-center gap-2">
          <select aria-label="追加する項目の種類" className={field + ' max-w-48'} value={addKind} onChange={event => setAddKind(event.target.value as typeof addKind)}>
            <option value="heading">見出し</option><option value="paragraph">本文</option><option value="item">項目</option>
          </select>
          <button className={button} disabled={busy || doc.blocks.length >= 100} onClick={() => updateBlocks([...doc.blocks, { kind: addKind, text: '' }])}><Plus size={16} />追加</button>
        </div>
      </section>}
      {!doc && !error && <p role="status">読み込み中…</p>}
      {!doc && error && <button className={button} onClick={() => window.location.reload()}>再試行</button>}
    </div>
    {doc && <>
      <div className="no-print guideline-measure" ref={measure} aria-hidden="true"><GuidelineDocument content={doc} /></div>
      <div className="guideline-preview mx-auto"><GuidelineDocument content={doc} scale={scale} /></div>
    </>}
  </main>;
}
