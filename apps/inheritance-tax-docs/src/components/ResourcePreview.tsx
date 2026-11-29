import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { StrategyRow } from '@/constants/strategyTable';
import { StrategyDocument } from './StrategyDocument';

const action = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold hover:bg-slate-100 disabled:opacity-50';
type PageSize = { width: number; height: number };

export function ResourcePreview({ resource, onClose }: {
  resource: { id: number; title: string; filename: string | null };
  onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [pages, setPages] = useState<PageSize[]>([]);
  const [image, setImage] = useState('');
  const [strategy, setStrategy] = useState<{ title: string; note: string; rows: StrategyRow[] } | null>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement;
    const previousOverflow = document.body.style.overflow;
    const appRoot = document.getElementById('root');
    const previousInert = appRoot?.inert ?? false;
    if (appRoot) appRoot.inert = true;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key === 'Tab') {
        const controls = Array.from(document.querySelectorAll<HTMLElement>('.resource-preview button:not(:disabled), .resource-preview a[href], .resource-preview [tabindex="0"]'));
        if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p' && !document.querySelector('.resource-preview[data-ready="true"]')) event.preventDefault();
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      if (appRoot) appRoot.inert = previousInert;
      document.removeEventListener('keydown', keydown);
      previousFocus.current?.focus();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let blobUrl = '';
    let destroyPdf: (() => void) | undefined;
    setReady(false); setError(''); setStrategy(null); setImage(''); setPages([]);
    canvasHost.current?.replaceChildren();
    const load = async () => {
      try {
        const response = await fetch(`/inheritance-tax-docs/api/resources/${resource.id}/preview`, { signal: controller.signal });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error ?? '資料の読み込みに失敗しました。');
        }
        const type = response.headers.get('content-type') ?? '';
        if (type.includes('application/json')) {
          const body = await response.json();
          if (!cancelled) { setStrategy(body.document); setReady(true); }
        } else if (type.startsWith('image/')) {
          blobUrl = URL.createObjectURL(await response.blob());
          if (!cancelled) setImage(blobUrl);
        } else {
          const [pdfjs, workerUrl, buffer] = await Promise.all([
            import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), response.arrayBuffer(),
          ]);
          if (cancelled) return;
          pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
          const assetBase = '/inheritance-tax-docs/pdfjs-assets/';
          const task = pdfjs.getDocument({ data: new Uint8Array(buffer), cMapUrl: `${assetBase}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assetBase}standard_fonts/`, wasmUrl: `${assetBase}wasm/` });
          destroyPdf = () => { void task.destroy(); };
          const pdf = await task.promise;
          if (pdf.numPages > 100) throw new Error('100ページを超える資料はダウンロードして印刷してください。');
          const sizes: PageSize[] = [];
          let pixels = 0;
          for (let i = 1; i <= pdf.numPages; i++) {
            if (cancelled) return;
            const page = await pdf.getPage(i);
            const original = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: 2 });
            pixels += viewport.width * viewport.height;
            if (pixels > 80_000_000) throw new Error('資料が大きいため表示できません。ダウンロードして印刷してください。');
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            canvas.setAttribute('role', 'img');
            canvas.setAttribute('aria-label', `${i}ページ目`);
            const wrapper = document.createElement('div');
            wrapper.className = 'resource-pdf-page';
            wrapper.style.page = `resourcePage${i}`;
            wrapper.append(canvas);
            canvasHost.current?.append(wrapper);
            await page.render({ canvas, viewport }).promise;
            sizes.push({ width: original.width, height: original.height });
            page.cleanup();
          }
          if (!cancelled) { setPages(sizes); setReady(true); }
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : '資料を表示できませんでした。');
      }
    };
    void load();
    return () => { cancelled = true; controller.abort(); destroyPdf?.(); if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [resource.id, attempt]);

  return createPortal(<div className="resource-preview fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-900" role="dialog" aria-modal="true" aria-label={`${resource.title}の表示・印刷`} data-ready={ready}>
    <header className="no-print flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-4 py-3 shadow-sm">
      <h2 className="mr-auto text-base font-bold">{resource.title}</h2>
      {pages.length > 0 && <span className="text-sm text-slate-600">{pages.length}ページ</span>}
      <button className={`${action} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`} disabled={!ready} onClick={() => window.print()}>印刷</button>
      <a className={action} href={`/inheritance-tax-docs/files/${encodeURIComponent(resource.filename ?? '')}`} download={resource.filename ?? ''}>ダウンロード</a>
      <button className={action} onClick={onClose} ref={closeButton}>閉じる</button>
    </header>
    {!ready && !error && <p className="no-print p-6 text-center" role="status">資料を準備しています。Office資料は初回のみ変換に時間がかかります。</p>}
    {error && <div role="alert" className="no-print m-4 rounded-xl border border-red-200 bg-white p-5"><p className="text-red-700">{error}</p><button className={`${action} mt-3`} onClick={() => setAttempt((value) => value + 1)}>再試行</button></div>}
    <div className="resource-preview-scroll flex-1 overflow-auto p-4" tabIndex={0} aria-label="資料本文">
      {strategy && <StrategyDocument {...strategy} />}
      {image && <img className="resource-preview-image mx-auto max-w-full bg-white" src={image} alt={resource.title} onLoad={() => setReady(true)} onError={() => setError('画像を表示できませんでした。')} />}
      <div className="resource-pdf-pages mx-auto max-w-5xl" ref={canvasHost} />
    </div>
    <style>{`@media print { ${pages.map((size, i) => `@page resourcePage${i + 1} { size: ${size.width}pt ${size.height}pt; margin: 0; }`).join(' ')} }`}</style>
  </div>, document.body);
}
