import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PowerOfAttorneySheet } from '@/utils/powerOfAttorney/record';
import { PowerOfAttorneySheetView } from '@/components/powerOfAttorney/PowerOfAttorneySheetView';

// A4 の横幅（CSS の 96dpi で数える）
const SHEET_WIDTH_PX = (210 * 96) / 25.4;

type Zoom = 'fit' | 'actual';
const ZOOM_OPTIONS: { value: Zoom; label: string }[] = [
  { value: 'fit', label: '幅に合わせる' },
  { value: 'actual', label: '実寸' },
];

export const sheetDomId = (key: string) => `poa-sheet-${key}`;

/** プレビューの横幅を見張り、紙が収まる倍率を返す（実寸より大きくはしない） */
function useFitScale(zoom: Zoom) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = zoom === 'actual' || width === 0 ? 1 : Math.min(1, width / SHEET_WIDTH_PX);
  return { ref, scale };
}

// 紙へ移動したとき、上の帯の下に空ける隙間
const JUMP_GAP_PX = 8;

/** 上の帯の高さ。紙のボタンが折り返したり注意が出たりで変わるので見張る */
function useHeight(ref: RefObject<HTMLDivElement | null>) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

/**
 * 縮めて出す1枚。transform は場所を取ったまま見た目だけ縮むので、外側の箱に縮めた後の
 * 大きさを持たせる（高さは文字の大きさ合わせで変わるので見張る）。印刷では CSS が両方外す
 */
const ScaledSheet = ({ sheet, scale }: { sheet: PowerOfAttorneySheet; scale: number }) => {
  const innerRef = useRef<HTMLDivElement>(null);
  const height = useHeight(innerRef);
  return (
    <div
      className="poa-scale-outer shadow-lg print:shadow-none"
      style={{ width: SHEET_WIDTH_PX * scale, height: height === 0 ? undefined : height * scale }}
    >
      <div ref={innerRef} className="poa-scale-inner w-fit origin-top-left print:w-auto" style={scale === 1 ? undefined : { transform: `scale(${scale})` }}>
        <PowerOfAttorneySheetView sheet={sheet} />
      </div>
    </div>
  );
};

/**
 * 画面の右側：刷る紙の一覧。上の帯で枚数・紙への移動・倍率を出す
 */
export const PreviewPane = ({ sheets, onBackToForm }: { sheets: PowerOfAttorneySheet[]; onBackToForm: () => void }) => {
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [visibleKey, setVisibleKey] = useState<string>();
  const { ref, scale } = useFitScale(zoom);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const toolbarHeight = useHeight(toolbarRef);

  useEffect(() => {
    const pages = ref.current;
    const toolbar = toolbarRef.current;
    const preview = toolbar?.parentElement;
    if (!pages || !toolbar || !preview) return;
    const updateVisiblePage = () => {
      const top = Math.max(0, toolbar.getBoundingClientRect().bottom);
      let mostVisible = 0;
      let key: string | undefined;
      for (const page of pages.querySelectorAll<HTMLElement>('[data-sheet-key]')) {
        const { top: pageTop, bottom } = page.getBoundingClientRect();
        const visible = Math.min(bottom, window.innerHeight) - Math.max(pageTop, top);
        if (visible > mostVisible) {
          mostVisible = visible;
          key = page.dataset.sheetKey;
        }
      }
      if (key) setVisibleKey(key);
    };
    const observer = new ResizeObserver(updateVisiblePage);
    observer.observe(pages);
    observer.observe(toolbar);
    preview.addEventListener('scroll', updateVisiblePage, { passive: true });
    window.addEventListener('scroll', updateVisiblePage, { passive: true });
    window.addEventListener('resize', updateVisiblePage);
    return () => {
      observer.disconnect();
      preview.removeEventListener('scroll', updateVisiblePage);
      window.removeEventListener('scroll', updateVisiblePage);
      window.removeEventListener('resize', updateVisiblePage);
    };
  }, [ref]);

  const currentSheet = sheets.find((sheet) => sheet.key === visibleKey) ?? sheets[0];
  const jump = (key: string) => {
    setVisibleKey(key);
    document.getElementById(sheetDomId(key))?.scrollIntoView({ block: 'start' });
  };

  return (
    <section id="poa-preview" tabIndex={-1} aria-labelledby="poa-preview-title" className="poa-preview flex-1 min-w-0 lg:overflow-y-auto print:overflow-visible">
      {/* 縦積みのときは画面の見出しが上に貼り付くので、こちらは横並びのときだけ貼り付ける */}
      <div ref={toolbarRef} className="poa-preview-toolbar no-print z-[5] px-4 py-2.5 sm:px-6 lg:sticky lg:top-0 lg:py-1">
        <div className="flex flex-wrap items-center gap-2.5 lg:flex-nowrap">
          <h2 id="poa-preview-title" className="mr-auto whitespace-nowrap text-sm font-bold">プレビュー</h2>
          <button type="button" onClick={onBackToForm} className="ml-auto min-h-11 rounded-lg px-2 text-sm font-semibold text-emerald-800 underline underline-offset-2 focus-visible:outline-2 dark:text-emerald-300 lg:hidden">
            入力に戻る
          </button>
          {sheets.length > 1 ? (
            <select
              aria-label="プレビューのページへ移動"
              value={currentSheet.key}
              onChange={(event) => jump(event.target.value)}
              className="poa-secondary min-h-11 min-w-0 max-w-full grow truncate rounded-lg px-3 text-sm sm:grow-0"
            >
              {sheets.map((sheet, index) => <option key={sheet.key} value={sheet.key}>{sheet.label}　{index + 1} / {sheets.length}</option>)}
            </select>
          ) : currentSheet ? (
            <span className="poa-sheet-count truncate text-xs">{currentSheet.label}　1 / 1</span>
          ) : null}
          <div className="poa-zoom flex shrink-0 gap-0.5 rounded-lg p-1" role="group" aria-label="表示の大きさ">
            {ZOOM_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={zoom === option.value}
                onClick={() => setZoom(option.value)}
                className="min-h-9 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-xs font-semibold"
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 印刷ではスクロール領域にしない（overflow があると2枚目以降が切れる） */}
      <div className="poa-preview-canvas overflow-x-auto p-4 md:px-8 lg:px-4 lg:pt-2 print:p-0 print:overflow-visible">
        <div ref={ref} className="space-y-6 print:space-y-0">
          {sheets.map((sheet) => (
            <div
              key={sheet.key}
              id={sheetDomId(sheet.key)}
              data-sheet-key={sheet.key}
              className="poa-page w-fit mx-auto print:w-auto print:mx-0"
              style={{ scrollMarginTop: `calc(var(--poa-mobile-header, 0px) + ${toolbarHeight + JUMP_GAP_PX}px)` }}
            >
              <ScaledSheet sheet={sheet} scale={scale} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
