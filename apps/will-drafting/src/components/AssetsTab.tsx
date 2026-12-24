'use client';

import { Fragment, useState } from 'react';
import { ASSET_TYPES, assetTitle, detailText } from '@/src/lib/asset-types';
import { dispositionOfAsset } from '@/src/lib/allocation';
import { moveRow, removeAsset, replaceById } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import { isGiftInBase } from '@/src/lib/reserve';
import { ASSET_TYPE_IDS, type Asset, type Debt, type Gift } from '@/src/lib/schema';
import { useCase } from './case-context';
import { CheckField, DateField, NumberField, Section, SelectField, TextField } from './fields';
import { newId } from '@/src/lib/new-id';

const INCLUDE = [{ value: 'auto', label: '自動で判定' }, { value: 'yes', label: '入れる' }, { value: 'no', label: '入れない' }];

export function AssetsTab() {
  const { body, heirs, today, edit } = useCase();
  const total = body.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
  const unvalued = body.assets.filter((asset) => asset.value === null).length;
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const setDebt = (id: string, patch: Partial<Debt>) => edit((current) => ({ ...current, debts: replaceById(current.debts, id, patch) }));
  const setGift = (id: string, patch: Partial<Gift>) => edit((current) => ({ ...current, gifts: replaceById(current.gifts, id, patch) }));
  const payers = body.provisions.debts.shares.map((share) => `${body.persons.find((person) => person.id === share.personId)?.name} ${share.n}/${share.d}`);

  return (
    <>
      <Section title="財産" action={<span className="tabular-nums">合計 {yenText(total)}{unvalued > 0 && <span className="ml-2 text-amber-800">（未評価 {unvalued}件を除く）</span>}</span>}>
        <p className="hint mb-3">評価額は遺留分の試算にだけ使い、文案には出しません。生命保険金と死亡退職金は、受取人が自分の権利として受け取るため、原則として遺言で分ける財産に入りません。ここには入れないでください。</p>
        {body.assets.map((asset) => <AssetCard key={asset.id} asset={asset} />)}
        <div className="flex flex-wrap items-center gap-2"><span className="hint">追加する</span>
          {ASSET_TYPE_IDS.map((type) => <button key={type} type="button" className="btn btn-small" onClick={() => edit((current) => ({
            ...current, assets: [...current.assets, { id: newId(), type, details: {}, value: null, valuedOn: '', valueBasis: '', memo: '', sourceId: '', lineageKey: '' }],
          }))}>＋{ASSET_TYPES[type].label}</button>)}
        </div>
      </Section>

      <Section title="債務" action={<button type="button" className="btn btn-small" onClick={() => edit((current) => ({ ...current, debts: [...current.debts, { id: newId(), name: '', creditor: '', balance: null }] }))}>＋債務</button>}>
        {body.debts.map((debt) => (
          <div key={debt.id} className="mb-2 flex flex-wrap items-end gap-3">
            <TextField label="名称" value={debt.name} onChange={(name) => setDebt(debt.id, { name })} chars={14} max={100} placeholder="住宅ローン" />
            <TextField label="債権者" value={debt.creditor} onChange={(creditor) => setDebt(debt.id, { creditor })} chars={16} max={100} />
            <NumberField label="残高" value={debt.balance} onChange={(balance) => setDebt(debt.id, { balance })} />
            <button type="button" className="btn btn-danger" onClick={() => edit((current) => ({ ...current, debts: current.debts.filter((entry) => entry.id !== debt.id) }))}>消す</button>
          </div>
        ))}
        <p className="hint">負担する人: {payers.length > 0 ? payers.join('、') : '未定'}（③ 分け方の「債務・葬儀費用を負担する人」で決めます）</p>
      </Section>

      <Section title="贈与" action={<button type="button" className="btn btn-small" onClick={() => edit((current) => ({ ...current, gifts: [...current.gifts, { id: newId(), personId: null, date: '', description: '', amount: null, includeInBase: 'auto', specialBenefit: false }] }))}>＋贈与</button>}>
        <p className="hint mb-3">遺留分の計算に入れる贈与です。自動の判定では、相続人への特別受益は10年以内、それ以外の人への贈与は1年以内を入れます。</p>
        {body.gifts.map((gift) => (
          <div key={gift.id} className="mb-3 rounded-md border p-3">
            <div className="flex flex-wrap items-end gap-3">
              <SelectField label="渡した相手" value={gift.personId ?? ''} empty="選んでください" options={body.persons.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(id) => setGift(gift.id, { personId: id || null })} />
              <DateField label="時期" value={gift.date} onChange={(date) => setGift(gift.id, { date })} />
              <TextField label="内容" value={gift.description} onChange={(description) => setGift(gift.id, { description })} chars={18} placeholder="住宅の資金" />
              <NumberField label="金額" value={gift.amount} onChange={(amount) => setGift(gift.id, { amount })} />
              <button type="button" className="btn btn-danger" onClick={() => edit((current) => ({ ...current, gifts: current.gifts.filter((entry) => entry.id !== gift.id) }))}>消す</button>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-4">
              <SelectField label="遺留分の計算" value={gift.includeInBase} options={INCLUDE} onChange={(includeInBase) => setGift(gift.id, { includeInBase })} />
              <CheckField label="結婚・養子縁組のため、又は生計の資本としての贈与（特別受益）" checked={gift.specialBenefit} onChange={(specialBenefit) => setGift(gift.id, { specialBenefit })} />
              <span className="hint pb-2">いまの扱い: {isGiftInBase(gift, gift.personId !== null && heirIds.has(gift.personId), today) ? '入れる' : '入れない'}</span>
            </div>
          </div>
        ))}
        {body.gifts.length === 0 && <p className="hint">贈与はありません。</p>}
      </Section>
    </>
  );
}

function AssetCard({ asset }: { asset: Asset }) {
  const { body, edit } = useCase();
  const def = ASSET_TYPES[asset.type];
  const [confirming, setConfirming] = useState(false);
  const set = (patch: Partial<Asset>) => edit((current) => ({ ...current, assets: replaceById(current.assets, asset.id, patch) }));
  const setDetail = (key: string, value: string | boolean) => edit((current) => {
    const latest = current.assets.find((entry) => entry.id === asset.id);
    return latest ? { ...current, assets: replaceById(current.assets, asset.id, { details: { ...latest.details, [key]: value } }) } : current;
  });
  const used = dispositionOfAsset(body, asset.id) !== undefined || [body.provisions.residence.buildingAssetId, body.provisions.residence.landAssetId].includes(asset.id);
  const remove = () => used && !confirming ? setConfirming(true) : edit((current) => removeAsset(current, asset.id));
  return (
    <div id={`asset-${asset.id}`} className="mb-3 rounded-md border p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">{def.label}</span>
        <span className="font-medium">{assetTitle(asset)}</span>
        {asset.value === null && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">未評価</span>}
        <div className="ml-auto flex gap-1">
          <button type="button" className="btn btn-small" onClick={() => edit((current) => ({ ...current, assets: moveRow(current.assets, asset.id, -1) }))}>上へ</button>
          <button type="button" className="btn btn-small" onClick={() => edit((current) => ({ ...current, assets: moveRow(current.assets, asset.id, 1) }))}>下へ</button>
          <button type="button" className="btn btn-small btn-danger" onClick={remove}>{confirming ? '分け方も消す' : '消す'}</button>
          {confirming && <button type="button" className="btn btn-small" onClick={() => setConfirming(false)}>やめる</button>}
        </div>
      </div>
      {confirming && <p className="notice mb-2" role="alert">この財産は「分け方」で使っています。消すと、その指定もいっしょに消えます。</p>}
      {def.note && <p className="hint mb-2">{def.note}</p>}
      <div className="flex flex-wrap items-end gap-3">
        {def.fields.map((field) => (
          <Fragment key={field.key}>
            {field.type === 'check'
              ? <CheckField label={field.label} checked={asset.details[field.key] === true} onChange={(checked) => setDetail(field.key, checked)} />
              : field.type === 'date'
                ? <DateField label={field.label} value={detailText(asset, field.key)} onChange={(value) => setDetail(field.key, value)} />
                : <TextField label={field.label} required={field.required} value={detailText(asset, field.key)} onChange={(value) => setDetail(field.key, value)} chars={field.chars} max={1000} placeholder={field.placeholder} rows={field.type === 'multiline' ? 3 : undefined} />}
          </Fragment>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
        <NumberField label="評価額" value={asset.value} onChange={(value) => set({ value })} />
        <DateField label="評価の時点" value={asset.valuedOn} onChange={(valuedOn) => set({ valuedOn })} />
        <TextField label="評価の根拠" value={asset.valueBasis} onChange={(valueBasis) => set({ valueBasis })} chars={14} max={100} list={['固定資産税評価額', '相続税評価額', '時価', '残高']} />
        <TextField label="メモ" value={asset.memo} onChange={(memo) => set({ memo })} chars={24} max={1000} />
      </div>
    </div>
  );
}
