'use client';

import { Fragment, useEffect, useState } from 'react';
import { Landmark, ChartNoAxesCombined, House, Wallet, ChevronRight, Plus, Table2 } from 'lucide-react';
import { ASSET_TYPES, ASSET_CATEGORIES, assetCategoryOf, assetTitle, detailText, groupNote } from '@/src/lib/asset-types';
import { emptyAsset, MAX_ASSETS, MAX_ASSET_VALUE } from '@/src/lib/asset-entry';
import { dispositionOfAsset } from '@/src/lib/allocation';
import { moveRow, removeAsset, replaceById } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import { emptyDebt, emptyGift, INCLUDE_GIFT_OPTIONS, MAX_RELATED_ENTRIES } from '@/src/lib/related-entry';
import { isGiftInBase } from '@/src/lib/reserve';
import { type Asset, type Debt, type Gift } from '@/src/lib/schema';
import { useCase } from './case-context';
import { BulkDebtsModal, BulkGiftsModal } from './BulkRelatedModal';
import { BulkAssetsModal } from './BulkAssetsModal';
import { FoldCard } from './FoldCard';
import { useOpenCards, type OpenCards } from './open-cards';
import { CheckField, DateField, NumberField, Section, SelectField, TextField } from './fields';
import { useView } from './view-switch';
import { newId } from '@/src/lib/new-id';

const anchorOf = (asset: Asset) => `asset-${asset.id}`;

const CATEGORY_ICONS = { deposit: Landmark, securities: ChartNoAxesCombined, property: House, other: Wallet };

export function AssetsTab() {
  const { body, heirs, today, checks, edit, remove } = useCase();
  const { view, switcher } = useView('assets', [
    { value: 'assets', label: `財産 ${body.assets.length}件` }, { value: 'debts', label: `債務 ${body.debts.length}件` }, { value: 'gifts', label: `贈与 ${body.gifts.length}件` },
  ], (anchor) => anchor.startsWith('debt-') ? 'debts' : anchor.startsWith('gift-') ? 'gifts' : 'assets');
  const [bulkCategory, setBulkCategory] = useState<(typeof ASSET_CATEGORIES)[number] | null>(null);
  const [relatedBulk, setRelatedBulk] = useState<'debts' | 'gifts' | null>(null);
  const cards = useOpenCards([...body.assets.map(anchorOf), ...body.debts.map((entry) => `debt-${entry.id}`), ...body.gifts.map((entry) => `gift-${entry.id}`)], () => false);
  const [categoryId, setCategoryId] = useState(() => ASSET_CATEGORIES.find((category) => body.assets.some((asset) => assetCategoryOf(asset.type).id === category.id))?.id ?? ASSET_CATEGORIES[0].id);
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    const asset = body.assets.find((entry) => anchorOf(entry) === target);
    if (asset) setCategoryId(assetCategoryOf(asset.type).id);
    // 開いたとき、確認一覧から指定された財産の科目を表示する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const total = body.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
  const unvalued = body.assets.filter((asset) => asset.value === null).length;
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const setDebt = (id: string, patch: Partial<Debt>) => edit((current) => ({ ...current, debts: replaceById(current.debts, id, patch) }));
  const setGift = (id: string, patch: Partial<Gift>) => edit((current) => ({ ...current, gifts: replaceById(current.gifts, id, patch) }));
  const addAsset = (type: Asset['type']) => {
    if (body.assets.length >= MAX_ASSETS) return;
    const asset = emptyAsset(newId(), type);
    edit((current) => ({ ...current, assets: [...current.assets, asset] }));
    cards.openNew(anchorOf(asset), true);
  };
  const addDebt = () => {
    if (body.debts.length >= MAX_RELATED_ENTRIES) return;
    const id = newId();
    edit((current) => ({ ...current, debts: [...current.debts, emptyDebt(id)] }));
    cards.openNew(`debt-${id}`, true);
  };
  const addGift = () => {
    if (body.gifts.length >= MAX_RELATED_ENTRIES) return;
    const id = newId();
    edit((current) => ({ ...current, gifts: [...current.gifts, emptyGift(id)] }));
    cards.openNew(`gift-${id}`, true);
  };
  const payers = body.provisions.debts.shares.map((share) => `${body.persons.find((person) => person.id === share.personId)?.name} ${share.n}/${share.d}`);

  return (
    <>
      {switcher}
      <div hidden={view !== 'assets'} className="asset-register">
        <div className="asset-overview">
          <div><h1>財産を登録する</h1><p>お持ちの財産を科目ごとに、わかるところから入力してください。</p></div>
          <div className="asset-total"><span>登録済み {body.assets.length}件 · 評価額合計</span><strong>{yenText(total)}</strong>{unvalued > 0 && <span>未評価 {unvalued}件を除く</span>}</div>
        </div>
        <div className="asset-categories" role="group" aria-label="財産の科目">
          {ASSET_CATEGORIES.map(({ id, label, description }) => {
            const Icon = CATEGORY_ICONS[id];
            const assets = body.assets.filter((asset) => assetCategoryOf(asset.type).id === id);
            const fixes = checks.filter((item) => item.level === 'fix' && assets.some((asset) => anchorOf(asset) === item.anchor)).length;
            const subtotal = assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
            const pending = assets.filter((asset) => asset.value === null).length;
            return <button key={id} type="button" className="asset-category" aria-pressed={categoryId === id} onClick={() => setCategoryId(id)}>
              <span className="asset-category-icon"><Icon size={24} aria-hidden /></span><span className="min-w-0 flex-1"><strong>{label}</strong><span className="asset-category-description">{description}</span><span className="asset-category-count">{assets.length}件{assets.length > 0 && ` · ${pending === assets.length ? '未評価' : yenText(subtotal)}`}{pending > 0 && pending < assets.length && `（未評価 ${pending}件）`}</span>{fixes > 0 && <span className="badge badge-warn mt-1">確認 {fixes}件</span>}</span><ChevronRight size={18} aria-hidden className="shrink-0" />
            </button>;
          })}
        </div>
        {ASSET_CATEGORIES.map((category) => {
          const { id, label, types } = category;
          const assets = body.assets.filter((asset) => assetCategoryOf(asset.type).id === id);
          const subtotal = assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
          const pending = assets.filter((asset) => asset.value === null).length;
          return <div key={id} hidden={categoryId !== id}><Section title={label} action={<span className="hint tabular-nums">{groupNote({ section: ASSET_TYPES[types[0]].section, label, assets, total: subtotal, unvalued: pending })}</span>}>
            <div className="asset-add-row">
              {types.map((type) => <button key={type} type="button" className="btn btn-main" disabled={body.assets.length >= MAX_ASSETS} onClick={() => addAsset(type)}><Plus size={17} aria-hidden />{ASSET_TYPES[type].label}を追加</button>)}
              <button type="button" className="btn" onClick={() => setBulkCategory(category)}><Table2 size={17} aria-hidden />まとめて入力</button>
            </div>
            {assets.length === 0 && <div className="asset-empty">まだ登録されていません。上のボタンから追加できます。</div>}
            {assets.map((asset, index) => <AssetCard key={asset.id} asset={asset} cards={cards} first={index === 0} last={index === assets.length - 1} />)}
          </Section></div>;
        })}
        {bulkCategory && <BulkAssetsModal types={bulkCategory.types} title={bulkCategory.label} onClose={() => setBulkCategory(null)} />}
        <details className="optional-details asset-guidance"><summary>財産を登録する際の注意点</summary><p className="hint mt-2">評価額は遺留分の試算にだけ使い、文案には出しません。生命保険金と死亡退職金は、受取人が自分の権利として受け取るため、原則として遺言で分ける財産に入りません。ここには入れないでください。</p></details>
      </div>

      <div hidden={view !== 'debts'} className="asset-register">
        <div className="asset-overview"><div><h1>債務を登録する</h1><p>借入金などの名称、債権者、残高を入力します。</p></div><div className="asset-total"><span>登録済み {body.debts.length}件 · 残高合計</span><strong>{yenText(body.debts.reduce((sum, debt) => sum + (debt.balance ?? 0), 0))}</strong>{body.debts.some((debt) => debt.balance === null) && <span>未入力 {body.debts.filter((debt) => debt.balance === null).length}件を除く</span>}</div></div>
        <Section title="債務一覧">
          <div className="asset-add-row"><button type="button" className="btn btn-main" onClick={addDebt} disabled={body.debts.length >= MAX_RELATED_ENTRIES}><Plus size={17} aria-hidden />債務を追加</button><button type="button" className="btn" onClick={() => setRelatedBulk('debts')}><Table2 size={17} aria-hidden />まとめて入力</button></div>
          {body.debts.length === 0 && <p className="asset-empty">債務はまだ登録されていません。</p>}
          {body.debts.map((debt, index) => {
            const title = debt.name || '名称未入力';
            return <FoldCard key={debt.id} anchor={`debt-${debt.id}`} cards={cards} kind="債務" title={title} facts={[debt.creditor]} amount={debt.balance === null ? '未入力' : yenText(debt.balance)} first={index === 0} last={index === body.debts.length - 1}
              onMove={(step) => edit((current) => ({ ...current, debts: moveRow(current.debts, debt.id, step) }))} onRemove={() => remove(title, (current) => ({ ...current, debts: current.debts.filter((entry) => entry.id !== debt.id) }))}>
              <div className="asset-inline-fields" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr)) minmax(0, 1fr)' }}>
                <TextField label="名称" value={debt.name} onChange={(name) => setDebt(debt.id, { name })} max={100} placeholder="住宅ローン" />
                <TextField label="債権者" value={debt.creditor} onChange={(creditor) => setDebt(debt.id, { creditor })} max={100} />
                <NumberField label="残高（円）" unit="" value={debt.balance} max={MAX_ASSET_VALUE} onChange={(balance) => setDebt(debt.id, { balance })} />
              </div>
            </FoldCard>;
          })}
          <p className="hint mt-3">負担する人 {payers.length > 0 ? payers.join('、') : '未定'}（「③ 分け方」で決めます）</p>
        </Section>
        {relatedBulk === 'debts' && <BulkDebtsModal onClose={() => setRelatedBulk(null)} />}
      </div>

      <div hidden={view !== 'gifts'} className="asset-register">
        <div className="asset-overview"><div><h1>贈与を登録する</h1><p>渡した相手、時期、内容、金額を入力します。</p></div><div className="asset-total"><span>登録済み {body.gifts.length}件 · 贈与合計</span><strong>{yenText(body.gifts.reduce((sum, gift) => sum + (gift.amount ?? 0), 0))}</strong><span>遺留分計算に入る額 {yenText(body.gifts.filter((gift) => isGiftInBase(gift, gift.personId !== null && heirIds.has(gift.personId), today)).reduce((sum, gift) => sum + (gift.amount ?? 0), 0))}</span>{body.gifts.some((gift) => gift.amount === null) && <span>金額未入力 {body.gifts.filter((gift) => gift.amount === null).length}件を除く</span>}</div></div>
        <Section title="贈与一覧">
          <div className="asset-add-row"><button type="button" className="btn btn-main" onClick={addGift} disabled={body.gifts.length >= MAX_RELATED_ENTRIES}><Plus size={17} aria-hidden />贈与を追加</button><button type="button" className="btn" onClick={() => setRelatedBulk('gifts')}><Table2 size={17} aria-hidden />まとめて入力</button></div>
          {body.gifts.length === 0 && <p className="asset-empty">贈与はまだ登録されていません。</p>}
          {body.gifts.map((gift, index) => {
            const name = body.persons.find((person) => person.id === gift.personId)?.name || '相手未入力';
            const included = isGiftInBase(gift, gift.personId !== null && heirIds.has(gift.personId), today);
            return <FoldCard key={gift.id} anchor={`gift-${gift.id}`} cards={cards} kind="贈与" title={name} facts={[gift.date, gift.description, included ? '計算に入る' : '計算に入らない']} amount={gift.amount === null ? '未入力' : yenText(gift.amount)} first={index === 0} last={index === body.gifts.length - 1}
              onMove={(step) => edit((current) => ({ ...current, gifts: moveRow(current.gifts, gift.id, step) }))} onRemove={() => remove(`${name}への贈与`, (current) => ({ ...current, gifts: current.gifts.filter((entry) => entry.id !== gift.id) }))}>
              <div className="asset-inline-fields" style={{ gridTemplateColumns: '1.2fr 1fr 1.3fr 1fr .9fr' }}>
                <SelectField label="渡した相手" value={gift.personId ?? ''} empty="選んでください" options={body.persons.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(personId) => setGift(gift.id, { personId: personId || null })} />
                <label className="min-w-0"><span className="label">時期</span><input type="date" aria-label="時期" className="input" value={gift.date} max="9999-12-31" onChange={(event) => setGift(gift.id, { date: event.target.value })} /></label>
                <TextField label="内容" value={gift.description} onChange={(description) => setGift(gift.id, { description })} max={200} placeholder="住宅の資金" />
                <NumberField label="金額（円）" unit="" value={gift.amount} max={MAX_ASSET_VALUE} onChange={(amount) => setGift(gift.id, { amount })} />
                <div><span className="label">特別受益</span><CheckField label="該当する" checked={gift.specialBenefit} onChange={(specialBenefit) => setGift(gift.id, { specialBenefit })} /></div>
              </div>
              <details className="optional-details mt-3"><summary>詳しい計算設定（{included ? '計算に入る' : '計算に入らない'}）</summary><SelectField label="遺留分の計算" value={gift.includeInBase} options={[...INCLUDE_GIFT_OPTIONS]} onChange={(includeInBase) => setGift(gift.id, { includeInBase })} /><p className="hint mt-2">特別受益は結婚・養子縁組のため、または生計の資本としての贈与です。</p></details>
            </FoldCard>;
          })}
        </Section>
        {relatedBulk === 'gifts' && <BulkGiftsModal onClose={() => setRelatedBulk(null)} />}
      </div>
    </>
  );
}

const sameCategory = (one: Asset, other: Asset) => assetCategoryOf(one.type).id === assetCategoryOf(other.type).id;

function AssetCard({ asset, cards, first, last }: { asset: Asset; cards: OpenCards; first: boolean; last: boolean }) {
  const { body, edit, remove } = useCase();
  const def = ASSET_TYPES[asset.type];
  const [confirming, setConfirming] = useState(false);
  const set = (patch: Partial<Asset>) => edit((current) => ({ ...current, assets: replaceById(current.assets, asset.id, patch) }));
  const setDetail = (key: string, value: string | boolean) => edit((current) => {
    const latest = current.assets.find((entry) => entry.id === asset.id);
    return latest ? { ...current, assets: replaceById(current.assets, asset.id, { details: { ...latest.details, [key]: value } }) } : current;
  });
  const used = dispositionOfAsset(body, asset.id) !== undefined || [body.provisions.residence.buildingAssetId, body.provisions.residence.landAssetId].includes(asset.id);
  const title = assetTitle(asset);
  const fields = def.fields.filter((field) => field.required || field.type === 'check');
  const inputValue = (key: string) => typeof asset.details[key] === 'string' ? asset.details[key] as string : '';
  const removeThis = () => remove(title, (current) => removeAsset(current, asset.id));
  return (
    <FoldCard anchor={anchorOf(asset)} cards={cards} kind={def.label} title={title} first={first} last={last}
      onMove={(step) => edit((current) => ({ ...current, assets: moveRow(current.assets, asset.id, step, sameCategory) }))} onRemove={() => used ? setConfirming(true) : removeThis()}
      facts={[asset.memo]} amount={asset.value === null ? '未評価' : yenText(asset.value)}
      notice={confirming && (
        <div className="notice flex flex-wrap items-center gap-2" role="alert">
          <span>この財産は「分け方」で使っています。消すと、その指定もいっしょに消えます。</span>
          <button type="button" className="btn btn-small btn-danger" onClick={removeThis}>分け方も消す</button>
          <button type="button" className="btn btn-small" onClick={() => setConfirming(false)}>やめる</button>
        </div>
      )}>
      <div className="asset-inline-fields" style={{ gridTemplateColumns: [...fields.map((field) => field.type === 'check' ? '.65fr' : field.chars && field.chars >= 24 ? '1.6fr' : '1fr'), '1.15fr'].join(' ') }}>
        {fields.map((field) => (
          <Fragment key={field.key}>
            {field.type === 'check'
              ? <CheckField label={field.label} checked={asset.details[field.key] === true} onChange={(checked) => setDetail(field.key, checked)} />
              : field.type === 'date'
                ? <label className="min-w-0"><span className="label">{field.label}</span><input type="date" className="input" aria-label={field.label} max="9999-12-31" value={detailText(asset, field.key)} onChange={(event) => setDetail(field.key, event.target.value)} /></label>
                : <div className="min-w-0 max-w-full"><TextField label={field.label} required={field.required} value={inputValue(field.key)} onChange={(value) => setDetail(field.key, value)} chars={field.chars} max={1000} placeholder={field.placeholder ?? field.choices?.[0]} rows={field.type === 'multiline' ? 2 : undefined} />
                </div>}
          </Fragment>
        ))}
        <NumberField label="評価額" unit="円" max={MAX_ASSET_VALUE} value={asset.value} onChange={(value) => set({ value })} />
      </div>
      <details className="optional-details mt-3">
        <summary>詳しい情報・評価の根拠・メモ</summary>
        {def.note && <p className="hint mt-2">{def.note}</p>}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {def.fields.filter((field) => !field.required && field.type !== 'check').map((field) => field.type === 'date'
            ? <DateField key={field.key} label={field.label} value={detailText(asset, field.key)} onChange={(value) => setDetail(field.key, value)} />
            : <TextField key={field.key} label={field.label} value={inputValue(field.key)} onChange={(value) => setDetail(field.key, value)} chars={field.chars} max={1000} placeholder={field.placeholder} />)}
          <DateField label="評価の時点" value={asset.valuedOn} onChange={(valuedOn) => set({ valuedOn })} />
          <TextField label="評価の根拠" value={asset.valueBasis} onChange={(valueBasis) => set({ valueBasis })} chars={14} max={100} list={['固定資産税評価額', '相続税評価額', '時価', '残高']} />
          <TextField label="メモ" value={asset.memo} onChange={(memo) => set({ memo })} chars={24} max={1000} />
        </div>
      </details>
    </FoldCard>
  );
}
