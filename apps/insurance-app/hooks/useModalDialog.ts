import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// 重なって開いたとき、キー操作に応えるのは一番上のダイアログだけ
const openDialogs: symbol[] = [];

/**
 * ダイアログの共通の作法: 開いたら中へフォーカス、Tab は中で回す、Escape で閉じる、
 * 閉じたら元の場所へフォーカスを戻す。`isOpen` を渡せば、常に置いてあるダイアログでも使える。
 */
export function useModalDialog(
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  { isOpen = true, initialFocus }: { isOpen?: boolean; initialFocus?: string } = {},
) {
  // 親の再描画で onClose が変わってもフォーカスを奪い直さない
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!isOpen) return;
    const token = Symbol('dialog');
    openDialogs.push(token);
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    (initialFocus ? dialog?.querySelector<HTMLElement>(initialFocus) : dialog)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== token) return;
      if (event.key === 'Escape') {
        // 日本語の変換を取り消す Escape では閉じない
        if (event.isComposing) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const elements = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter(element => element.offsetParent !== null);
      if (elements.length === 0) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(token), 1);
      previouslyFocused?.focus();
    };
  }, [dialogRef, isOpen, initialFocus]);
}

/** 入力が残っているときだけ、閉じる前に確かめる。 */
export function confirmDiscard(hasChanges: boolean): boolean {
  return !hasChanges || window.confirm('入力した内容は反映されていません。破棄して閉じますか？');
}
