'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 畳めるカードの開け閉め。
 * 最初は直すところのあるカードだけ開き、入力している間に勝手に閉じないよう、後からは変えない。
 */
export function useOpenCards(anchors: string[], needsWork: (anchor: string) => boolean) {
  const [open, setOpen] = useState(() => new Set(anchors.filter(needsWork)));
  const focusNext = useRef<string | null>(null);

  // 「欄へ移る」で来たときは、その先のカードを開く
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (target) setOpen((current) => new Set(current).add(target));
  }, []);
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    focusNext.current = null;
  });

  const toggle = useCallback((anchor: string) => setOpen((current) => {
    const next = new Set(current);
    if (!next.delete(anchor)) next.add(anchor);
    return next;
  }), []);
  /** 足したばかりの行を開き、最初の欄へ移る。続けて追加するときは、前のカードを閉じられる */
  const openNew = useCallback((anchor: string, closeOthers = false) => {
    focusNext.current = anchor;
    setOpen((current) => new Set(closeOthers ? [] : current).add(anchor));
  }, []);
  const allOpen = anchors.length > 0 && anchors.every((anchor) => open.has(anchor));
  return { open, toggle, openNew, allOpen, toggleAll: () => setOpen(new Set(allOpen ? [] : anchors)) };
}

export type OpenCards = ReturnType<typeof useOpenCards>;
