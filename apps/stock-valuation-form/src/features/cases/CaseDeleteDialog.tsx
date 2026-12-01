import { useEffect, useRef, useState } from 'react';
import type { CaseSummary } from './api';
import { formatSavedAt } from './caseLabels';

export function CaseDeleteDialog({ companyName, items, busy, error, onCancel, onSubmit }: {
  companyName: string;
  items: readonly CaseSummary[];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (items: CaseSummary[]) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState(() => items.map(item => item.id));
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    cancelButton.current?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="case-delete-dialog" aria-labelledby="case-delete-title" onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <form onSubmit={event => { event.preventDefault(); if (!busy && selected.length > 0) onSubmit(items.filter(item => selected.includes(item.id))); }}>
      <h2 id="case-delete-title">削除する年分を選択</h2>
      <p className="case-delete-company">{companyName || '（会社名未入力）'}</p>
      <p className="case-view-description">選択した年分をゴミ箱へ移動します。ゴミ箱から復元できます。</p>
      {items.length > 1 && <div className="case-delete-select">
        <button type="button" className="case-row-quiet" disabled={busy} onClick={() => setSelected(items.map(item => item.id))}>すべて選択</button>
        <button type="button" className="case-row-quiet" disabled={busy} onClick={() => setSelected([])}>選択を解除</button>
      </div>}
      <ul className="case-delete-items">{items.map(item => <li key={item.id}>
        <label><input type="checkbox" disabled={busy} checked={selected.includes(item.id)} onChange={event => setSelected(prev => event.target.checked ? [...prev, item.id] : prev.filter(id => id !== item.id))} />
          <span><strong>課税時期 {item.taxPeriod || '未入力'}</strong><small>更新 {formatSavedAt(item.updatedAt)} ／ 作成 {formatSavedAt(item.createdAt)} ／ 案件 #{item.id}</small></span>
        </label>
      </li>)}</ul>
      {error && <p className="case-error" role="alert">{error}</p>}
      <div className="case-delete-footer"><span>{selected.length}件を選択</span>
        <button ref={cancelButton} type="button" className="app-tool-btn" disabled={busy} onClick={onCancel}>キャンセル</button>
        <button type="submit" className="app-tool-btn case-delete-button" disabled={busy || selected.length === 0}>{busy ? '移動中…' : 'ゴミ箱へ移動する'}</button>
      </div>
    </form>
  </dialog>;
}
