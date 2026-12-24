'use client';

import { Fragment, useState } from 'react';
import { dispositionOfAsset, isWhole, wholeDisposition } from '@/src/lib/allocation';
import { ASSET_TYPES, assetTitle } from '@/src/lib/asset-types';
import { droppedByWhole, newShare, replaceById, setAssetMode, setWholeMode, toggleAssetShare, toggleShare, updateDisposition, type AssetMode, type WholeMode } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import type { Disposition, Obligation, Person, Share } from '@/src/lib/schema';
import { useCase } from './case-context';
import { FractionField, NumberField, Section, SelectField, TextField } from './fields';
import { PortionEditor, SumWarning } from './PortionEditor';
import { Provisions } from './Provisions';
import { ReserveTable } from './ReserveTable';
import { newId } from '@/src/lib/new-id';

const ASSET_MODES = [{ value: 'individual', label: 'そのまま渡す' }, { value: 'liquidate', label: '売って分ける' }];
const WHOLE_MODES = [{ value: 'residue', label: '残り全部を渡す' }, { value: 'all', label: '全財産を1人に渡す' }, { value: 'ratio', label: '全財産を割合で渡す' }];
const FALLBACKS = [{ value: 'none', label: '決めない' }, { value: 'persons', label: '人を選ぶ' }, { value: 'children', label: 'その人の子に等分' }];

export function AllocationTab() {
  const { body, edit } = useCase();
  const [opened, setOpened] = useState<string | null>(null);
  const [pending, setPending] = useState<WholeMode | null>(null);
  const whole = wholeDisposition(body);
  const used = new Set(body.dispositions.flatMap((item) => item.shares.map((share) => share.personId)));
  const persons = body.persons.filter((person) => !person.deceased || used.has(person.id));
  // 全財産・割合で渡すときは、財産ごとには決められない
  const locked = whole !== undefined && whole.mode !== 'residue';
  const changeWhole = (value: string) => {
    const mode = (value || null) as WholeMode | null;
    if (droppedByWhole(body, mode) > 0) setPending(mode);
    else edit((current) => setWholeMode(current, mode, newId()));
  };
  const cells = (item: Disposition | undefined, title: string, onToggle: (personId: string) => void, disabled = false) => persons.map((person) => {
    const share = item?.shares.find((entry) => entry.personId === person.id);
    return (
      <td key={person.id} className="!p-1 text-center">
        <button type="button" disabled={disabled} aria-pressed={share !== undefined} aria-label={`${title}を${person.name || '氏名未入力'}に渡す`} onClick={() => onToggle(person.id)}
          className={`h-9 w-full min-w-[84px] rounded border ${share ? 'border-teal-600 bg-teal-50 font-medium text-teal-900' : 'border-dashed border-slate-300 text-slate-400 hover:bg-slate-50'}`}>
          {!share ? '－' : share.n === share.d ? '全部' : `${share.n}/${share.d}`}
        </button>
      </td>
    );
  });
  const detailRow = (item: Disposition | undefined, key: string) => opened === key && item && (
    <tr><td colSpan={persons.length + 3} className="!bg-slate-50 !p-4"><DispositionDetail item={item} persons={persons} /></td></tr>
  );
  const detailButton = (item: Disposition | undefined, key: string) => {
    const extra = item ? item.obligations.length + item.shares.filter((share) => share.fallback.kind !== 'none').length : 0;
    return <button type="button" className="btn btn-small" disabled={!item} aria-expanded={opened === key} onClick={() => setOpened(opened === key ? null : key)}>{opened === key ? '閉じる' : `詳しく${extra > 0 ? `（${extra}）` : ''}`}</button>;
  };

  if (persons.length === 0) return <p className="notice">先に「① 家族関係」で、財産を渡す相手を入れてください。</p>;
  return (
    <>
      <Section title="だれに何を渡すか">
        <p className="hint mb-3">枠を押すと「全部」、もう一度押すと外れます。2人以上を押すと等分になります。割合・予備の受取人・代償金・負担は「詳しく」で決めます。</p>
        <div className="overflow-x-auto">
          <table className="grid-table w-full">
            <thead><tr><th className="sticky left-0 z-10">財産</th><th>渡し方</th>{persons.map((person) => <th key={person.id} className="!text-center">{person.name || '氏名未入力'}<div className="font-normal">{person.relationLabel}</div></th>)}<th aria-label="詳しく" /></tr></thead>
            <tbody>
              {body.assets.map((asset) => {
                const item = dispositionOfAsset(body, asset.id);
                return (
                  <Fragment key={asset.id}>
                    <tr id={`row-${asset.id}`}>
                      <td className="sticky left-0 z-10 min-w-[180px] max-w-[280px] bg-white"><span className="hint">{ASSET_TYPES[asset.type].label}</span><div>{assetTitle(asset)}</div><div className="hint">{asset.value === null ? '未評価' : yenText(asset.value)}</div></td>
                      <td><SelectField hideLabel label={`${assetTitle(asset)}の渡し方`} className="disabled:opacity-50" value={(item?.mode ?? 'individual') as AssetMode} options={ASSET_MODES} onChange={(mode) => { if (!locked) edit((current) => setAssetMode(current, asset.id, mode, newId())); }} /></td>
                      {cells(item, assetTitle(asset), (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())), locked)}
                      <td>{detailButton(item, asset.id)}</td>
                    </tr>
                    {detailRow(item, asset.id)}
                  </Fragment>
                );
              })}
              {body.assets.length === 0 && <tr><td colSpan={persons.length + 3} className="text-slate-500">財産がまだありません。「② 財産」で入れてください。</td></tr>}
              <tr id="whole" className="border-t-2">
                <td className="sticky left-0 z-10 bg-white">まとめて渡す<div className="hint">上で決めていない財産も含めて</div></td>
                <td><SelectField hideLabel label="まとめて渡す方法" value={whole?.mode ?? ''} empty="使わない" options={WHOLE_MODES} onChange={changeWhole} /></td>
                {cells(whole, 'まとめて渡す財産', (personId) => whole && edit((current) => updateDisposition(current, whole.id, { shares: toggleShare(whole.shares, personId, newShare, whole.mode === 'all') })), !whole)}
                <td>{detailButton(whole, 'whole')}</td>
              </tr>
              {detailRow(whole, 'whole')}
            </tbody>
          </table>
        </div>
        {pending && (
          <div className="notice mt-3 flex flex-wrap items-center gap-2" role="alert">
            <span>「{WHOLE_MODES.find((entry) => entry.value === pending)?.label}」にすると、財産ごとに決めた渡し方（{droppedByWhole(body, pending)}件）は消えます。</span>
            <button type="button" className="btn btn-small" onClick={() => { edit((current) => setWholeMode(current, pending, newId())); setPending(null); setOpened(null); }}>消して切り替える</button>
            <button type="button" className="btn btn-small" onClick={() => setPending(null)}>やめる</button>
          </div>
        )}
        {locked && <p className="hint mt-2">まとめて渡すため、財産ごとの指定は使えません。</p>}
      </Section>
      <Section title="人ごとの合計と遺留分"><ReserveTable /></Section>
      <Provisions persons={persons} />
    </>
  );
}

function DispositionDetail({ item, persons }: { item: Disposition; persons: Person[] }) {
  const { body, edit } = useCase();
  const set = (patch: Partial<Disposition>) => edit((current) => updateDisposition(current, item.id, patch));
  const setShare = (personId: string, patch: Partial<Share>) => set({ shares: item.shares.map((share) => share.personId === personId ? { ...share, ...patch } : share) });
  const setObligation = (id: string, patch: Partial<Obligation>) => set({ obligations: replaceById(item.obligations, id, patch) });
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const payers = item.shares.map((share) => ({ value: share.personId, label: nameOf(share.personId) }));
  const addObligation = (kind: Obligation['kind']) => set({ obligations: [...item.obligations, { id: newId(), kind, payerId: item.shares[0]?.personId ?? null, payeeId: null, amount: null, months: null, content: '' }] });
  if (item.shares.length === 0) return <p className="hint">先に、渡す相手の枠を押してください。</p>;
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 font-bold">割合と予備の受取人{isWhole(item) && item.mode === 'residue' ? '（残り全部）' : ''}</h3>
        {item.shares.map((share) => (
          <div key={share.personId} className="mb-2 flex flex-wrap items-start gap-3 rounded border bg-white p-2">
            <span className="min-w-[7em] pt-1.5 font-medium">{nameOf(share.personId)}</span>
            {item.mode !== 'all' && <FractionField label={`${nameOf(share.personId)}の割合`} n={share.n} d={share.d} onChange={(next) => setShare(share.personId, next)} />}
            <div className="flex flex-wrap items-center gap-2"><span>先に亡くなっていたとき</span>
              <SelectField hideLabel label={`${nameOf(share.personId)}の予備の受取人`} value={share.fallback.kind} options={FALLBACKS} onChange={(kind) => setShare(share.personId, { fallback: { kind, persons: kind === 'persons' ? share.fallback.persons : [] } })} />
            </div>
            {share.fallback.kind === 'persons' && <PortionEditor label="予備の受取人" persons={persons.filter((person) => person.id !== share.personId)} value={share.fallback.persons} onChange={(next) => setShare(share.personId, { fallback: { kind: 'persons', persons: next } })} />}
          </div>
        ))}
        <SumWarning portions={item.shares} />
      </div>
      <div>
        <h3 className="mb-2 font-bold">渡す条件</h3>
        {item.obligations.map((entry) => (
          <div key={entry.id} className="mb-2 flex flex-wrap items-end gap-3 rounded border bg-white p-2">
            <span className="pb-2 font-medium">{entry.kind === 'compensation' ? '代償金' : '負担'}</span>
            <SelectField label="もらう人" value={entry.payerId ?? ''} empty="選んでください" options={payers} onChange={(id) => setObligation(entry.id, { payerId: id || null })} />
            {entry.kind === 'compensation' ? <>
              <SelectField label="支払う相手" value={entry.payeeId ?? ''} empty="選んでください" options={persons.filter((person) => person.id !== entry.payerId).map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(id) => setObligation(entry.id, { payeeId: id || null })} />
              <NumberField label="金額" value={entry.amount} onChange={(amount) => setObligation(entry.id, { amount })} />
              <NumberField label="期限（相続開始から）" digits={3} unit="か月以内" min={1} max={600} value={entry.months} onChange={(months) => setObligation(entry.id, { months })} />
            </> : <TextField label="してもらうこと" value={entry.content} onChange={(content) => setObligation(entry.id, { content })} chars={32} max={500} rows={2} />}
            <button type="button" className="btn btn-danger" onClick={() => set({ obligations: item.obligations.filter((other) => other.id !== entry.id) })}>消す</button>
          </div>
        ))}
        <div className="flex gap-2">
          <button type="button" className="btn btn-small" onClick={() => addObligation('compensation')}>＋代償金</button>
          <button type="button" className="btn btn-small" onClick={() => addObligation('burden')}>＋負担</button>
        </div>
      </div>
    </div>
  );
}
