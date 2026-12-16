import { useOverlayDismiss } from '@/hooks/useOverlayDismiss';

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
      <div className={`bg-white dark:bg-slate-800 rounded-xl shadow-2xl p-6 ${maxWidth} mx-4`}>
        {children}
      </div>
    </div>
  );
};
