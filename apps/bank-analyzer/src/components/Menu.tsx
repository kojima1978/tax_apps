// 「…」ボタンから開く小さなメニュー。外側を押すか Escape で閉じる。
// trigger を渡すとボタンの中身をそれに替える（「書き出し ▼」のような文字のボタン）
//
// メニューは body の直下へ fixed で出す。表の枠（overflow-x-auto）の中に置くと
// 枠で切られ、一覧の下の方の行ではメニューが画面から見えなくなるため。
// 下に入りきらなければボタンの上へ開く。スクロールや画面の大きさが変わったら閉じる

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

type Props = { label: string; children: (close: () => void) => ReactNode; trigger?: ReactNode; buttonClassName?: string };

const GAP = 4; // ボタンとメニューの間
const MARGIN = 8; // 画面の端から空ける幅

export function Menu({ label, children, trigger, buttonClassName = 'btn btn-secondary btn-sm' }: Props) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // 出した後に大きさを測って置き場所を決める（測る前は隠しておく）
  useLayoutEffect(() => {
    if (!open) {
      setStyle({ visibility: 'hidden' });
      return;
    }
    const button = buttonRef.current?.getBoundingClientRect();
    const menu = menuRef.current?.getBoundingClientRect();
    if (!button || !menu) return;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const below = vh - button.bottom - GAP - MARGIN;
    const above = button.top - GAP - MARGIN;
    const up = menu.height > below && above > below;
    const top = up ? Math.max(MARGIN, button.top - GAP - menu.height) : button.bottom + GAP;
    const left = Math.min(Math.max(MARGIN, button.right - menu.width), vw - menu.width - MARGIN);
    setStyle({ top, left, maxHeight: up ? above : below });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      buttonRef.current?.contains(t as Node) || menuRef.current?.contains(t as Node);
    const onDown = (e: MouseEvent) => !inside(e.target) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    // メニューの中のスクロールでは閉じない
    const onScroll = (e: Event) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={trigger ? undefined : label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger ?? <MoreVertical size={16} />}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={style}
            className="fixed z-50 min-w-44 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </div>
  );
}
