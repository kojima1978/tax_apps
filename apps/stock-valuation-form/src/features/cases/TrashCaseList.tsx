import { useState } from 'react';
import type { CaseSummary } from './api';
import { caseDisplayName, formatSavedAt } from './caseLabels';
import { sortedTrash } from './caseTrash';
import { useBusyAction } from './useBusyAction';
import type { CaseStore } from './useCases';

export function TrashCaseList({ items, store, emptyMessage = 'ゴミ箱に案件はありません。' }: { items: readonly CaseSummary[]; store: CaseStore; emptyMessage?: string }) {
  const { busy, act } = useBusyAction();
  const [notice, setNotice] = useState('');
  const restore = async (item: CaseSummary) => {
    setNotice('');
    if (await act(() => store.restore(item.id)) !== null) setNotice(`${caseDisplayName(item)}を復元しました。一覧から開けます。`);
  };
  const purge = async (item: CaseSummary) => {
    const title = `${caseDisplayName(item)} ／ 課税時期 ${item.taxPeriod || '未入力'} ／ 案件 #${item.id}`;
    if (!window.confirm(`${title}\n\nこの案件を完全に削除します。この操作は取り消せません。よろしいですか？`)) return;
    setNotice('');
    if (await act(() => store.purge(item.id)) !== null) setNotice('選択した案件を完全に削除しました。');
  };
  return <div className="case-trash-content">
    <p className="case-view-description">削除した案件を1件ずつ表示しています。「復元」で一覧に戻せます。</p>
    {notice && <p className="case-action-notice" role="status">{notice}</p>}
    {items.length === 0 ? <p className="case-empty">{emptyMessage}</p> : <ul className="case-list">
      {sortedTrash(items).map(item => <li className="case-trash-row" key={item.id}>
        <div className="case-trash-info">
          <div className="case-trash-heading"><span className="case-trash-badge">ゴミ箱</span><strong>{item.companyName.trim() || '（会社名未入力）'}</strong></div>
          <span className="case-trash-period">課税時期 {item.taxPeriod || '未入力'}</span>
          <span className="case-trash-date">削除日時 {formatSavedAt(item.archivedAt!)} ／ 案件 #{item.id}</span>
          <span className="case-trash-date">作成 {formatSavedAt(item.createdAt)}</span>
        </div>
        <div className="case-row-actions">
          <button type="button" className="app-tool-btn case-restore-button" aria-label={`${caseDisplayName(item)}（案件 #${item.id}）を復元`} disabled={busy} onClick={() => void restore(item)}>復元</button>
          <button type="button" className="case-row-quiet is-danger" aria-label={`${caseDisplayName(item)}（案件 #${item.id}）を完全に削除`} disabled={busy} onClick={() => void purge(item)}>完全に削除</button>
        </div>
      </li>)}
    </ul>}
  </div>;
}
