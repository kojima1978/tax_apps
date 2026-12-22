import { useOverlayDismiss } from '@/hooks/useOverlayDismiss';

// ─── ダイアログ下端のボタン（入力欄と同じ 40px にそろえる） ───

export const dialogCancelButtonClass =
  'min-h-10 px-4 text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg font-medium';
export const dialogPrimaryButtonClass =
  'min-h-10 px-5 text-sm bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 text-white rounded-lg font-bold';

// ─── 共通ダイアログオーバーレイ ───

type DialogOverlayProps = {
  labelledBy: string;
  onClose: () => void;
  role?: 'dialog' | 'alertdialog';
  maxWidth?: string;
  children: React.ReactNode;
};

export const DialogOverlay = ({ labelledBy, onClose, role = 'dialog', maxWidth = 'max-w-md', children }: DialogOverlayProps) => {
  const dismiss = useOverlayDismiss(onClose);
  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in"
      role={role}
      aria-modal="true"
      aria-labelledby={labelledBy}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      {...dismiss}
    >
      {/* 低い画面では枠の中だけスクロールさせる（下端の保存ボタンが画面の外へ逃げない） */}
      <div className={`bg-white dark:bg-slate-800 rounded-xl shadow-2xl p-6 w-full ${maxWidth} mx-4 max-h-[calc(100dvh-2rem)] overflow-y-auto`}>
        {children}
      </div>
    </div>
  );
};
