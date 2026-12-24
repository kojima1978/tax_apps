import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const action = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-bold hover:bg-slate-100 disabled:opacity-50';
type PageSize = { width: number; height: number };

export function FinancialPdfPreview({ resource, onClose, previewUrl, downloadUrl }: {
  resource: { id: number; title: string; filename: string | null };
  onClose: () => void;
  previewUrl: string;
  downloadUrl: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [pages, setPages] = useState<PageSize[]>([]);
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
    let destroyPdf: (() => void) | undefined;
    let imageUrl: string | undefined;
    setReady(false); setError(''); setPages([]);
    canvasHost.current?.replaceChildren();
    const load = async () => {
      try {
        const response = await fetch(previewUrl, { signal: controller.signal });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error ?? '資料の読み込みに失敗しました。');
        }
        if (['image/jpeg', 'image/png', 'image/webp'].includes(response.headers.get('content-type') ?? '')) {
          const blob = await response.blob();
          if (cancelled) return;
          imageUrl = URL.createObjectURL(blob);
          const image = document.createElement('img');
          image.alt = resource.title;
          image.className = 'mx-auto max-w-full max-h-[80vh] object-contain bg-white';
          image.onload = () => { if (!cancelled) setReady(true); };
          image.onerror = () => { if (!cancelled) setError('画像を表示できませんでした。'); };
          canvasHost.current?.append(image);
          image.src = imageUrl;
          return;
        }
        const [pdfjs, workerUrl, buffer] = await Promise.all([
          import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), response.arrayBuffer(),
        ]);
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.default;
        const assetBase = '/power-of-attorney/pdfjs-assets/';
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
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : '資料を表示できませんでした。');
      }
    };
    void load();
    return () => { cancelled = true; controller.abort(); destroyPdf?.(); if (imageUrl) URL.revokeObjectURL(imageUrl); };
  }, [resource.id, resource.title, attempt, previewUrl]);

  return createPortal(<div className="resource-preview fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-900" role="dialog" aria-modal="true" aria-label={`${resource.title}の表示・印刷`} data-ready={ready}>
    <header className="no-print flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-4 py-3 shadow-sm">
      <h2 className="mr-auto text-base font-bold">{resource.title}</h2>
      {pages.length > 0 && <span className="text-sm text-slate-600">{pages.length}ページ</span>}
      <button className={`${action} border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800`} disabled={!ready} onClick={() => window.print()}>印刷</button>
      <a className={action} href={downloadUrl} download={resource.filename ?? ''}>ダウンロード</a>
      <button className={action} onClick={onClose} ref={closeButton}>閉じる</button>
    </header>
    {!ready && !error && <p className="no-print p-6 text-center" role="status">資料を準備しています。</p>}
    {error && <div role="alert" className="no-print m-4 rounded-xl border border-red-200 bg-white p-5"><p className="text-red-700">{error}</p><button className={`${action} mt-3`} onClick={() => setAttempt((value) => value + 1)}>再試行</button></div>}
    <div className="resource-preview-scroll flex-1 overflow-auto p-4" tabIndex={0} aria-label="資料本文">
      <div className="resource-pdf-pages mx-auto max-w-5xl" ref={canvasHost} />
    </div>
    <style>{`@media print { ${pages.map((size, i) => `@page resourcePage${i + 1} { size: ${size.width}pt ${size.height}pt; margin: 0; }`).join(' ')} }`}</style>
  </div>, document.body);
}
