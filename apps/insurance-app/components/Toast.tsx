'use client';

import { useEffect, useRef } from 'react';
import { CheckCircle, AlertTriangle, XCircle, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  text: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const iconMap = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
};

function ToastItem({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  // 親が再描画されても残り時間を数え直さない
  const onDismissRef = useRef(onDismiss);
  useEffect(() => { onDismissRef.current = onDismiss; });
  useEffect(() => {
    const t = setTimeout(() => onDismissRef.current(), toast.type === 'success' ? 3000 : 6000);
    return () => clearTimeout(t);
  }, [toast.type]);

  const Icon = iconMap[toast.type];

  return (
    <div className={`toast-item toast-${toast.type}`} role={toast.type === 'success' ? 'status' : 'alert'}>
      <Icon size={16} />
      <span>{toast.text}</span>
      <button type="button" className="toast-close" aria-label="通知を閉じる" onClick={onDismiss}><X size={14} /></button>
    </div>
  );
}

export default function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container">
      {toasts.map(t => (
        <ToastItem key={t.id} toast={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  );
}
