import { useEffect, useState } from 'react';

/**
 * 入力の途中で閉じると黙って消えるのを防ぐ。変えていなければ確認せずに閉じる。
 * markSaved は、読み直しなどで元の内容が差し替わったときに呼ぶ。
 */
export function useDiscardGuard<T extends object>(draft: T, onClose: () => void) {
  const [initial, setInitial] = useState(draft);
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const close = () => {
    if (!dirty || window.confirm('入力した内容を保存せずに閉じますか？')) onClose();
  };
  return { close, markSaved: setInitial };
}
