import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

interface ModalProps {
  /** 見出し（h2）の id。読み上げの題名に使う */
  labelledBy: string;
  /** 幅などダイアログごとの見た目 */
  className?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * ダイアログの共通の作法。Esc・背景のクリックで閉じ、Tab は中だけを巡り、閉じたら元の場所へ戻す。
 *
 * 開いたときのフォーカスは枠そのものに置く。先頭の欄に置くと、開いた勢いの Enter や
 * スペースで選択が変わってしまう。autoFocus の欄がある場合はそちらを優先する。
 */
export function Modal({ labelledBy, className, onClose, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  // 描画の時点で控える（layout effect では autoFocus の欄へもう移っている）
  const [opener] = useState(() => document.activeElement);

  // 戻すのを layout の後始末で行うのは、「閉じて該当欄へ移動」のフォーカス（focusField は
  // setTimeout で当てる）より必ず先に済ませるため。
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      const dialog = dialogRef.current;
      if (event.key !== 'Tab' || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      const outside = !dialog.contains(active) || active === dialog;
      if (event.shiftKey ? outside || active === first : !dialog.contains(active) || active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="no-print app-modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className={`app-modal${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
