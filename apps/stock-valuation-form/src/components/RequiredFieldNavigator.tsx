import { useEffect, useRef } from 'react';
import { findField } from '@/lib/focusField';
import type { TableId } from '@/types/form';
import { nextMissingField, type RequiredField } from './requiredFields';

interface RequiredFieldNavigatorProps {
  /** 記載対象の表すべての必須入力欄 */
  fields: readonly RequiredField[];
  activeTab: TableId;
  onGo: (tab: TableId, fieldName: string) => void;
}

/**
 * 必須入力欄の未入力件数（記載対象の表すべての合計）を出し、押すたびに次の未入力欄へ移動する。
 * 表示中の表に残りが無ければ、残りのある次の表へ移る。
 */
export function RequiredFieldNavigator({ fields, activeTab, onGo }: RequiredFieldNavigatorProps) {
  // ボタンを押すとフォーカスはボタンへ移るので、直前にいた欄を覚えておく
  const lastField = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('.app-main')) lastField.current = event.target;
    };
    document.addEventListener('focusin', remember);
    return () => document.removeEventListener('focusin', remember);
  }, []);

  if (fields.length === 0) return null;

  const missing = fields.filter((field) => field.empty);
  if (missing.length === 0) return <span className="app-required-done">必須入力 完了</span>;

  const goNext = () => {
    const last = lastField.current;
    const next = nextMissingField(missing, activeTab, (name) => {
      // 表を切り替えたあとは、覚えていた欄が画面から消えているので先頭から探す
      if (!last?.isConnected) return true;
      const el = findField(name);
      return el !== null && (last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    if (next) onGo(next.tab, next.name);
  };

  return (
    <button
      type="button"
      className="app-tool-btn app-tool-btn-required"
      onClick={goNext}
      title="記載対象の表すべてで、計算に必須の入力欄（薄い水色）のうちまだ空欄のものへ移動します"
    >
      必須未入力 {missing.length}件 ▸次へ
    </button>
  );
}
