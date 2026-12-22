import { createContext, useContext, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/** 保存していない入力があることを main.tsx へ伝える口。画面の切り替え・「戻る」・タブを閉じるときの確認はそこが持つ */
export const UnsavedInputContext = createContext<(dirty: boolean) => void>(() => {});

/**
 * 入力の途中で閉じると黙って消えるのを防ぐ。変えていなければ確認せずに閉じる。
 * markSaved は、読み直しなどで元の内容が差し替わったときに呼ぶ。
 * release は保存できた直後に呼ぶ。続けて URL を変えても「保存されていません」と聞かれないよう、その場で印を下ろす。
 */
export function useDiscardGuard<T extends object>(draft: T, onClose: () => void) {
  const [initial, setInitial] = useState(draft);
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);

  const report = useContext(UnsavedInputContext);
  useEffect(() => {
    report(dirty);
    return () => report(false);
  }, [dirty, report]);

  const close = () => {
    if (!dirty || window.confirm('入力した内容を保存せずに閉じますか？')) onClose();
  };
  const release = () => flushSync(() => report(false));
  return { close, markSaved: setInitial, release };
}
