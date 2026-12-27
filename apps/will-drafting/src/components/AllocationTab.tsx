'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { dispositionOfAsset, isWhole, shareLabel, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_CATEGORIES, assetCategoryOf, assetTitle } from '@/src/lib/asset-types';
import { newShare, setAssetMode, toggleAssetShare, toggleShare, updateDisposition, type AssetMode } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import type { Disposition, Person, Share } from '@/src/lib/schema';
import { receivers } from '@/src/lib/worksheet';
import { useCase } from './case-context';
import { Section, SelectField } from './fields';
import { AllocationLine } from './AllocationLine';
import { BulkAllocationModal } from './BulkAllocationModal';
import { RecipientPicker } from './RecipientPicker';
import { ObligationEditor } from './ObligationEditor';
import { PortionEditor, ShareField, ShareWarning } from './PortionEditor';
import { Provisions } from './Provisions';
import { ReserveTable } from './ReserveTable';
import { useView } from './view-switch';
import { useWholeMode, WHOLE_MODES } from './whole-mode';
import { newId } from '@/src/lib/new-id';

const ASSET_MODES = [{ value: 'individual', label: 'そのまま渡す' }, { value: 'liquidate', label: '売って分ける' }];
const FALLBACKS = [{ value: 'none', label: '決めない' }, { value: 'persons', label: '人を選ぶ' }, { value: 'children', label: 'その人の子に等分' }];

const VIEWS = [{ value: 'assets' as const, label: 'だれに何を渡すか' }, { value: 'totals' as const, label: '人ごとの合計と遺留分' }, { value: 'provisions' as const, label: 'その他の定め' }];

export function AllocationTab() {
  const { view, switcher } = useView('allocation', VIEWS, (anchor) => anchor === 'whole' || anchor.startsWith('row-') ? 'assets' : 'provisions');
  const { body, edit } = useCase();
  const [opened, setOpened] = useState<string | null>(null);
  const [recipientOpen, setRecipientOpen] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [reviewIssue, setReviewIssue] = useState('');
  const [wholeOpen, setWholeOpen] = useState(false);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState<(typeof ASSET_CATEGORIES)[number]['id'] | 'open'>(() => ASSET_CATEGORIES.find((category) => body.assets.some((asset) => assetCategoryOf(asset.type).id === category.id))?.id ?? ASSET_CATEGORIES[0].id);
  // 確認一覧から指定された財産・まとめて渡す設定を表示する。
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    const issue = new URLSearchParams(window.location.search).get('issue') ?? '';
    setReviewIssue(issue);
    if (target === 'whole') { setWholeOpen(true); setOpened('whole'); }
    if (target.startsWith('row-')) {
      const asset = body.assets.find((entry) => entry.id === target.slice(4));
      if (asset) {
        setCategoryId(assetCategoryOf(asset.type).id);
        if (issue.startsWith('nobody-') || issue.startsWith('dead-') || !issue) setRecipientOpen(asset.id);
        if (!issue.startsWith('nobody-') && !issue.startsWith('dead-')) setOpened(asset.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { whole, locked, change: changeWhole, confirmation } = useWholeMode(() => setOpened(null));
  const total = body.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
  const unassigned = undecidedAssets(body);
  const persons = receivers(body);
  const recipientButtons = (item: Disposition | undefined, title: string, onToggle: (personId: string) => void, disabled = false, initialOpen = false) => (
    <RecipientPicker persons={persons} item={item} title={title} onToggle={onToggle} disabled={disabled} valueLabel={shareLabel} initialOpen={initialOpen} />
  );
  const detailButton = (item: Disposition | undefined, key: string) => {
    const extra = item ? item.obligations.length + item.shares.filter((share) => share.fallback.kind !== 'none').length : 0;
    return <button type="button" className="allocation-detail-button" aria-expanded={opened === key} onClick={() => setOpened(opened === key ? null : key)}><SlidersHorizontal size={16} aria-hidden />{opened === key ? '詳細設定を閉じる' : `詳細設定${extra > 0 ? `（${extra}件）` : ''}`}</button>;
  };
  const wholeSummary = whole ? `${WHOLE_MODES.find((entry) => entry.value === whole.mode)?.label ?? ''} · ${whole.shares.length > 0 ? whole.shares.map((share) => body.persons.find((person) => person.id === share.personId)?.name || '氏名未入力').join('、') : '相手未選択'}` : '未設定';

  if (persons.length === 0) return <p className="notice">先に「① 家族関係」で、財産を渡す相手を入れてください。</p>;
  return (
    <div className="simple-workspace">
      {switcher}
      <div hidden={view !== 'assets'}>
        <div className="asset-overview"><div><h1>財産の分け方を決める</h1><p>財産ごとに、渡したい相手を選んでください。複数人を選ぶと等分になります。</p></div><div className="asset-total"><span>財産の評価額合計</span><strong>{yenText(total)}</strong><span>{unassigned.length > 0 ? `未決定 ${unassigned.length}件` : '未決定 0件'}</span></div></div>
        <div id="whole" className="card mb-4">
          <button type="button" className="whole-toggle" aria-expanded={wholeOpen} onClick={() => setWholeOpen(!wholeOpen)}><span><strong>財産をまとめて渡す</strong><span className="hint block">{wholeSummary}</span></span><ChevronDown className={wholeOpen ? 'rotate-180' : ''} size={20} aria-hidden /></button>
          {wholeOpen && <div className="mt-3 border-t pt-3">
            <SelectField label="まとめて渡す方法" value={whole?.mode ?? ''} empty="使わない" options={WHOLE_MODES} onChange={changeWhole} />
            {confirmation}
            {whole && <div className="mt-3">{recipientButtons(whole, 'まとめて渡す財産', (personId) => edit((current) => updateDisposition(current, whole.id, { shares: toggleShare(whole.shares, personId, newShare, whole.mode === 'all') })) )}
              <ShareWarning item={whole} />
              {detailButton(whole, 'whole')}
              {opened === 'whole' && <div className="allocation-detail"><DispositionDetail item={whole} persons={persons} openFallback={reviewIssue.startsWith('fallback-')} /></div>}
            </div>}
          </div>}
        </div>
        {locked && <p className="notice mb-4">まとめて渡す設定が選択されています。財産ごとの指定を使うには、上の設定を変更してください。</p>}
        <div className="allocation-categories" role="group" aria-label="財産の科目">
          {ASSET_CATEGORIES.map((category) => {
            const assets = body.assets.filter((asset) => assetCategoryOf(asset.type).id === category.id);
            const pending = unassigned.filter((asset) => assetCategoryOf(asset.type).id === category.id).length;
            return <button key={category.id} type="button" aria-pressed={categoryId === category.id} className="allocation-category" onClick={() => { setCategoryId(category.id); setOpened(null); setRecipientOpen(null); }}><strong>{category.label}</strong><span>{assets.length}件{pending > 0 && ` · 未決定 ${pending}件`}</span></button>;
          })}
          <button type="button" aria-pressed={categoryId === 'open'} className="allocation-category" onClick={() => { setOpenIds(unassigned.map((asset) => asset.id)); setCategoryId('open'); setOpened(null); setRecipientOpen(null); }}><strong>未決定</strong><span>{unassigned.length}件</span></button>
        </div>
        {!locked && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="hint">財産ごとに選ぶか、複数件をまとめて設定できます。</span><button type="button" className="btn btn-main" disabled={body.assets.length === 0} onClick={() => setBulkOpen(true)}>まとめて入力・修正</button></div>}
        {bulkOpen && !locked && <BulkAllocationModal filter={categoryId} persons={persons} onClose={() => setBulkOpen(false)} />}
        {categoryId === 'open' && openIds.length === 0 && <p className="asset-empty">未決定の財産はありません。</p>}
        {ASSET_CATEGORIES.map((category) => {
          const assets = body.assets.filter((asset) => assetCategoryOf(asset.type).id === category.id && (categoryId !== 'open' || openIds.includes(asset.id)));
          return <div key={category.id} hidden={categoryId !== category.id && (categoryId !== 'open' || assets.length === 0)}><Section title={category.label} action={<span className="hint">{assets.length}件</span>}>
            {assets.length === 0 && <p className="asset-empty">この科目の財産は登録されていません。</p>}
            {assets.map((asset) => {
              const item = dispositionOfAsset(body, asset.id);
              const title = assetTitle(asset);
              const pending = unassigned.some((entry) => entry.id === asset.id);
              return <article key={asset.id} id={`row-${asset.id}`} className="allocation-item compact-allocation-item">
                <AllocationLine asset={asset} item={item} persons={body.persons} pending={pending} locked={locked}
                  recipientOpen={recipientOpen === asset.id} toggleRecipient={() => setRecipientOpen(recipientOpen === asset.id ? null : asset.id)}
                  detailAction={detailButton(item, asset.id)} />
                {!locked && <>
                  {recipientOpen === asset.id && <div className="allocation-detail">{recipientButtons(item, title, (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())), false, true)}</div>}
                  {item && <ShareWarning item={item} />}
                  {opened === asset.id && <div className="allocation-detail"><SelectField label="渡し方" value={(item?.mode ?? 'individual') as AssetMode} options={ASSET_MODES} onChange={(mode) => edit((current) => setAssetMode(current, asset.id, mode, newId()))} />
                    {item && <div className="mt-4"><DispositionDetail item={item} persons={persons} openFallback={reviewIssue.startsWith('fallback-')} /></div>}
                    {!item && <p className="hint mt-2">相手を選ぶと、割合や条件を設定できます。</p>}
                  </div>}
                </>}
              </article>;
            })}
          </Section></div>;
        })}
      </div>
      <div hidden={view !== 'totals'}><Section title="人ごとの合計と遺留分"><ReserveTable /></Section></div>
      <div hidden={view !== 'provisions'}><Provisions persons={persons} /></div>
    </div>
  );
}

function DispositionDetail({ item, persons, openFallback = false }: { item: Disposition; persons: Person[]; openFallback?: boolean }) {
  const { body, edit } = useCase();
  const set = (patch: Partial<Disposition>) => edit((current) => updateDisposition(current, item.id, patch));
  const setShare = (personId: string, patch: Partial<Share>) => set({ shares: item.shares.map((share) => share.personId === personId ? { ...share, ...patch } : share) });
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  if (item.shares.length === 0) return <p className="hint">先に、渡す相手の枠を押してください。</p>;
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 font-bold">渡す割合・金額{isWhole(item) && item.mode === 'residue' ? '（残り全部）' : ''}</h3>
        {item.shares.map((share) => (
          <div key={share.personId} className="mb-2 flex flex-wrap items-start gap-3 rounded border bg-white p-2">
            <span className="min-w-[7em] pt-1.5 font-medium">{nameOf(share.personId)}</span>
            {item.mode !== 'all' && <ShareField item={item} share={share} name={nameOf(share.personId)} />}
            <details className="optional-details w-full" open={openFallback || share.fallback.kind !== 'none'}><summary>先に亡くなっていたときの受取人{share.fallback.kind !== 'none' && '（設定あり）'}</summary><div className="flex flex-wrap items-center gap-2">
              <SelectField hideLabel label={`${nameOf(share.personId)}の予備の受取人`} value={share.fallback.kind} options={FALLBACKS} onChange={(kind) => setShare(share.personId, { fallback: { kind, persons: kind === 'persons' ? share.fallback.persons : [] } })} />
            </div>
            {share.fallback.kind === 'persons' && <PortionEditor label="予備の受取人" persons={persons.filter((person) => person.id !== share.personId)} value={share.fallback.persons} onChange={(next) => setShare(share.personId, { fallback: { kind: 'persons', persons: next } })} />}</details>
          </div>
        ))}
        <ShareWarning item={item} />
      </div>
      <details className="optional-details" open={item.obligations.length > 0}>
        <summary>渡す条件・代償金{item.obligations.length > 0 && `（${item.obligations.length}件）`}</summary>
        <ObligationEditor item={item} persons={persons} />
      </details>
    </div>
  );
}
