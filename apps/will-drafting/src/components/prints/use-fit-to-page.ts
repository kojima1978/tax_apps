import { useLayoutEffect, useRef, useState, type CSSProperties, type DependencyList } from 'react';

const MIN_ZOOM = 0.6;
const PX_PER_MM = 96 / 25.4;

/** 中身に合わせて縮め、1ページ（width × height mm。余白を引いた大きさ）に収める */
export function useFitToPage({ width, height, onOverflow, deps, minZoom = MIN_ZOOM }: { width: number; height: number; onOverflow: (overflow: boolean) => void; deps: DependencyList; minZoom?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const limit = height * PX_PER_MM;
    let next = 1;
    const apply = () => { element.style.zoom = String(next); element.style.width = `calc(${width}mm / ${next})`; };
    apply();
    while (element.getBoundingClientRect().height > limit && next > minZoom) { next = Math.max(minZoom, Math.round((next - 0.02) * 100) / 100); apply(); }
    const overflow = element.getBoundingClientRect().height > limit;
    if (overflow && minZoom > MIN_ZOOM) { next = 1; apply(); }
    setZoom(next);
    onOverflow(overflow);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 中身が変わったときだけ測り直す
  }, [width, height, onOverflow, minZoom, ...deps]);
  return { ref, style: { zoom, width: `calc(${width}mm / ${zoom})` } as CSSProperties };
}
