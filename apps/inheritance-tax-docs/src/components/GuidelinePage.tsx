import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Pencil, Printer, Save } from 'lucide-react';
import type { GuidelineBlock } from '@/constants/guideline';
import { exportFileName } from '@/utils/exportFileName';

const API = '/inheritance-tax-docs/api/guideline';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700';
const primary = `${button} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:hover:bg-emerald-800`;
const labels = { title: 'タイトル', heading: '見出し', paragraph: '本文', item: '項目' };

function GuidelineDocument({ blocks }: { blocks: GuidelineBlock[] }) {
  return <article className="guideline-document mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-10">
    {blocks.map(({ kind, text }, index) => {
      if (kind === 'title') return <h1 key={index}>{text}</h1>;
      if (kind === 'heading') return <h2 key={index}>{text}</h2>;
      if (kind === 'item') {
        const [heading, ...body] = text.split('\n');
        return <div key={index} className="guideline-item"><strong>{heading}</strong>{body.length > 0 && <p>{body.join('\n')}</p>}</div>;
      }
      return <p key={index}>{text}</p>;
    })}
  </article>;
}

export function GuidelinePage() {
  const [blocks, setBlocks] = useState<GuidelineBlock[] | null>(null);
  const [savedBlocks, setSavedBlocks] = useState<GuidelineBlock[]>([]);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const dirty = blocks !== null && JSON.stringify(blocks) !== JSON.stringify(savedBlocks);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void (async () => {
      try {
        const res = await fetch(API, { signal: controller.signal });
        if (!res.ok) throw new Error('ガイドラインを読み込めませんでした。');
        const data = await res.json() as { blocks: GuidelineBlock[]; version: number };
        if (!controller.signal.aborted) { setBlocks(data.blocks); setSavedBlocks(data.blocks); setVersion(data.version); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '読み込みに失敗しました。');
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const valid = blocks !== null && blocks.every(block => block.text.trim() && block.text.length <= 3000);
  const save = async () => {
    if (!valid || saving) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const res = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blocks, version }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? '保存できませんでした。');
      setSavedBlocks(blocks); setVersion(result.version); setEditing(false); setMessage('保存しました。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '保存できませんでした。'); }
    finally { setSaving(false); }
  };

  const downloadWord = async () => {
    if (!valid || saving || exporting) return;
    setExporting(true); setError('');
    try {
      const { createGuidelineWord } = await import('@/utils/guidelineWord');
      const blob = await createGuidelineWord(blocks);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(blocks[0].text, 'docx');
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('Wordファイルの作成に失敗しました。もう一度お試しください。'); }
    finally { setExporting(false); }
  };

  return <main className="mx-auto max-w-5xl p-4 md:p-8 print:p-0">
    {/* ページ全体の用紙を指定して、共通のA4横設定への切り替えで白紙が挿入されるのを防ぐ。 */}
    <style media="print">{'@page { size: A4 portrait; margin: 15mm; }'}</style>
    <div className="no-print mb-5 space-y-4">
      <Link to="/resources" onClick={event => { if (dirty && !window.confirm('未保存の変更を破棄しますか？')) event.preventDefault(); }} className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-300">参考資料に戻る</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">相続対策の基本ガイドライン</h1><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">配布用の文書を編集・保存し、A4縦で印刷できます。</p></div>
        {blocks && <div className="flex flex-wrap gap-2">
          {editing ? <><button className={button} disabled={saving} onClick={() => { setBlocks(savedBlocks); setEditing(false); setError(''); }}>キャンセル</button><button className={primary} disabled={!valid || saving} onClick={() => void save()}><Save size={16} />{saving ? '保存中…' : '保存'}</button></> : <button className={button} onClick={() => { setEditing(true); setMessage(''); }}><Pencil size={16} />編集</button>}
          <button className={button} disabled={!valid || saving} onClick={() => window.print()}><Printer size={16} />印刷／PDF保存</button>
          <button className={button} disabled={!valid || saving || exporting} onClick={() => void downloadWord()}><Download size={16} />{exporting ? 'Word作成中…' : 'Wordダウンロード'}</button>
        </div>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{message}</p>}
      {editing && <p className="text-sm text-slate-600 dark:text-slate-300">各欄の文章を変更できます。印刷・Word出力には現在の入力内容が反映されます。保存すると共通のガイドラインが更新されます。</p>}
    </div>
    {!blocks && <div className="no-print text-center">{error ? <button className={button} onClick={() => setAttempt(value => value + 1)}>再試行</button> : <p role="status">読み込み中…</p>}</div>}
    {blocks && editing && <section className="no-print mx-auto max-w-3xl space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
      {blocks.map((block, index) => <label key={index} className="block text-sm font-bold">{index + 1}. {labels[block.kind]}
        <textarea value={block.text} maxLength={3000} disabled={saving} rows={Math.max(2, Math.ceil(block.text.length / 35) + 1)} className="mt-1 block w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-normal text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" onChange={event => setBlocks(current => current?.map((item, i) => i === index ? { ...item, text: event.target.value } : item) ?? null)} />
      </label>)}
    </section>}
    {blocks && <div className={editing ? 'hidden print:block' : ''}><GuidelineDocument blocks={blocks} /></div>}
  </main>;
}
