import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ToolbarMenuItem {
  label: string;
  /** 何が起きるかの一言。押す前に読めるように title ではなく本文に出す */
  note: string;
  onSelect: () => void;
  /** 取り消せない操作。線で区切って赤で出す */
  danger?: boolean;
}

/** 操作帯の「その他」。毎日は押さない操作と、取り消せない操作をまとめる。 */
export function ToolbarMenu({ items }: { items: readonly ToolbarMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // 狭い画面では右へはみ出すぶんだけ左へ寄せる（ボタンの位置は文字幅と折り返しで変わる）
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || menu === null) return;
    const overflow = menu.getBoundingClientRect().right + 12 - document.documentElement.clientWidth;
    if (overflow > 0) menu.style.left = `${-overflow}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = buttons.findIndex((button) => button === document.activeElement);
    const next = {
      ArrowDown: (index + 1) % buttons.length,
      ArrowUp: (index - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  return (
    <div className="toolbar-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="app-tool-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        その他 ▾
      </button>
      {open && (
        <div className="toolbar-menu__list" role="menu" aria-label="その他の操作" ref={menuRef} onKeyDown={onMenuKeyDown}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`toolbar-menu__item${item.danger ? ' toolbar-menu__item--danger' : ''}`}
              // 先に閉じてボタンへ戻しておく（開いたダイアログが閉じたときの戻り先になる）
              onClick={() => { close(); item.onSelect(); }}
            >
              <span className="toolbar-menu__label">{item.label}</span>
              <span className="toolbar-menu__note">{item.note}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
