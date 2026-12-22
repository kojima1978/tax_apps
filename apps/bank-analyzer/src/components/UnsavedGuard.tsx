// 入力や取込の途中で別の画面へ移ると消える内容を守る。
// 途中の画面が useUnsavedGuard(dirty) を呼ぶと、アプリ内のリンクを押したときに確認を出し、
// タブを閉じる・再読み込み・ポータルへ戻るときはブラウザーの確認が出る。

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { inAppPath } from '../lib/inAppPath';
import { ConfirmDialog } from './Dialog';

type Guard = { setDirty: (dirty: boolean) => void; go: (to: string) => void };
const GuardContext = createContext<Guard | null>(null);

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const dirty = useRef(false);
  const [target, setTarget] = useState<string | null>(null);

  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const go = useCallback((to: string) => (dirty.current ? setTarget(to) : navigate(to)), [navigate]);
  const value = useMemo(() => ({ setDirty, go }), [setDirty, go]);

  const onLinkClick = (e: MouseEvent) => {
    if (!dirty.current || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest('a');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    const to = inAppPath(link.href, window.location.origin, import.meta.env.BASE_URL);
    if (to === null || to.split(/[?#]/)[0] === pathname) return;
    e.preventDefault();
    e.stopPropagation();
    setTarget(to);
  };

  return (
    <GuardContext.Provider value={value}>
      <div onClickCapture={onLinkClick}>{children}</div>
      <ConfirmDialog
        open={target !== null}
        title="入力を中止しますか？"
        danger
        confirmLabel="破棄して移動"
        onClose={() => setTarget(null)}
        onConfirm={() => {
          if (target === null) return;
          setTarget(null);
          navigate(target);
        }}
      >
        まだ登録していない内容は保存されません。
      </ConfirmDialog>
    </GuardContext.Provider>
  );
}

function useGuard() {
  const guard = useContext(GuardContext);
  if (!guard) throw new Error('UnsavedGuardProvider の外で使われています');
  return guard;
}

// 確認つきの画面移動（ボタンやプルダウンから移るとき）
export const useGuardedNavigate = () => useGuard().go;

export function useUnsavedGuard(dirty: boolean) {
  const { setDirty } = useGuard();
  useEffect(() => {
    if (!dirty) return;
    setDirty(true);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      setDirty(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, setDirty]);
}
