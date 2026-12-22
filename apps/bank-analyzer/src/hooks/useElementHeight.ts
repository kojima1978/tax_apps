// 要素の高さを測る。折り返しで高さが変わる固定の帯の下に、表の見出しを止めるために使う

import { useEffect, useState } from 'react';

export function useElementHeight<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => {
      observer.disconnect();
      setHeight(0);
    };
  }, [el]);
  return [setEl, height];
}
