import { useEffect, useRef } from 'react';

/**
 * 色で示す行を、一覧に現れたときに1回だけ見える位置へ出す。
 * 描き直しのたびに動かすと、読んでいる途中でその行へ引き戻される
 */
export function useFocusRow(focusId: number | null, rows: unknown[]) {
  const rowRef = useRef<HTMLTableRowElement>(null);
  const shownId = useRef<number | null>(null);
  useEffect(() => {
    if (focusId === shownId.current) return;
    if (focusId !== null) {
      if (!rowRef.current) return;
      rowRef.current.scrollIntoView({ block: 'nearest' });
    }
    shownId.current = focusId;
  }, [focusId, rows]);
  return rowRef;
}
