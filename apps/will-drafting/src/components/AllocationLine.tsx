import type { ReactNode } from 'react';
import { shareLabel } from '@/src/lib/allocation';
import { ASSET_TYPES, assetTitle } from '@/src/lib/asset-types';
import { yenText } from '@/src/lib/format';
import type { Asset, Disposition, Person } from '@/src/lib/schema';

/** 分け方と相談シートで共通の財産・受取人の一覧行。 */
export function AllocationLine({ asset, item, persons, pending, locked, recipientOpen, toggleRecipient, detailAction }: {
  asset: Asset;
  item: Disposition | undefined;
  persons: Person[];
  pending: boolean;
  locked: boolean;
  recipientOpen: boolean;
  toggleRecipient: () => void;
  detailAction: ReactNode;
}) {
  const title = assetTitle(asset);
  return <div className="allocation-line">
    <div className="allocation-line-title">
      <span className="hint">{ASSET_TYPES[asset.type].label}</span>
      <strong title={title}>{title}</strong>
      {item?.mode === 'liquidate' && <span className="badge">売って分ける</span>}
      {(item?.assetIds.length ?? 0) > 1 && <span className="badge">同じ定め {item?.assetIds.length}件</span>}
    </div>
    <strong className="allocation-line-value">{asset.value === null ? '未評価' : yenText(asset.value)}</strong>
    <div className="allocation-line-recipients">
      {locked ? 'まとめて渡す' : item?.shares.length ? item.shares.map((share) => <span key={share.personId}>{persons.find((person) => person.id === share.personId)?.name || '氏名未入力'} <strong>{shareLabel(item, share)}</strong></span>) : pending ? <span className="badge badge-warn">未決定</span> : <span className="hint">残りの指定に従う</span>}
    </div>
    {!locked && <div className="allocation-line-actions">
      <button type="button" className="btn btn-small" aria-expanded={recipientOpen} onClick={toggleRecipient}>{recipientOpen ? '閉じる' : item?.shares.length ? '相手を変更' : '渡す相手を選ぶ'}</button>
      {detailAction}
    </div>}
  </div>;
}
