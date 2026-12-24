'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** <dialog> を使う。フォーカスの閉じ込めと Escape はブラウザに任せる */
export function Modal({ title, onClose, width = 560, children, footer }: { title: string; onClose: () => void; width?: number; children: ReactNode; footer?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="modal no-print" style={{ '--modal-width': `${width}px` } as React.CSSProperties} aria-label={title} onClose={onClose}>
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>閉じる</button>
        {footer}
      </div>
    </dialog>
  );
}
