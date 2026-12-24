'use client';

import { Fragment, useEffect, useState } from 'react';
import { dispositionOfAsset, isWhole, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_TYPES, assetTitle, filledGroups, groupNote } from '@/src/lib/asset-types';
import { newShare, setAssetMode, toggleAssetShare, toggleShare, updateDisposition, type AssetMode } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import type { Disposition, Person, Share } from '@/src/lib/schema';
import { receivers } from '@/src/lib/worksheet';
import { useCase } from './case-context';
import { FractionField, Section, SelectField } from './fields';
import { ObligationEditor } from './ObligationEditor';
import { PortionEditor, SumWarning } from './PortionEditor';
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
  // 「欄へ移る」で来たときは、その行の「詳しく」を開く
  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (target === 'whole' || target.startsWith('row-')) setOpened(target.replace(/^row-/, ''));
  }, []);
  const { whole, locked, change: changeWhole, confirmation } = useWholeMode(() => setOpened(null));
  const total = body.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
  const undecided = undecidedAssets(body).length;
  const persons = receivers(body);
  const cells = (item: Disposition | undefined, title: string, onToggle: (personId: string) => void, disabled = false) => persons.map((person) => {
    const share = item?.shares.find((entry) => entry.personId === person.id);
    return (
      <td key={person.id} className="!p-1 text-center">
        <button type="button" disabled={disabled} aria-pressed={share !== undefined} aria-label={`${title}を${person.name || '氏名未入力'}に渡す`} onClick={() => onToggle(person.id)}
          className={`h-9 w-full min-w-[84px] rounded border ${share ? 'border-teal-600 bg-teal-50 font-medium text-teal-900' : 'border-dashed border-slate-300 text-slate-500 hover:bg-slate-50'}`}>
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
      {switcher}
      <div hidden={view !== 'assets'}><Section title="だれに何を渡すか" action={body.assets.length > 0 && <span className="tabular-nums">財産の合計 {yenText(total)}<span className={`ml-3 ${undecided > 0 ? 'badge badge-warn' : 'text-slate-600'}`}>{undecided > 0 ? `まだ決めていない財産 ${undecided}件` : 'すべて決まっています'}</span></span>}>
        <p className="hint mb-3">枠を押すと「全部」、もう一度押すと外れます。2人以上を押すと等分になります。割合・予備の受取人・代償金・負担は「詳しく」で決めます。</p>
        <div className="overflow-x-auto">
          <table className="grid-table w-full">
            <thead><tr><th className="sticky left-0 z-10">財産</th><th>渡し方</th>{persons.map((person) => <th key={person.id} className="!text-center">{person.name || '氏名未入力'}<div className="font-normal">{person.relationLabel}</div></th>)}<th className="w-px" aria-label="詳しく" /></tr></thead>
            <tbody>
              {filledGroups(body.assets).map((group) => <Fragment key={group.section}>
              <tr className="group-row"><th scope="rowgroup" colSpan={persons.length + 3}><span className="sticky left-[10px]">{group.label}<span className="ml-3 font-normal tabular-nums">{groupNote(group)}</span></span></th></tr>
              {group.assets.map((asset) => {
                const item = dispositionOfAsset(body, asset.id);
                return (
                  <Fragment key={asset.id}>
                    <tr id={`row-${asset.id}`}>
                      <td className="sticky left-0 z-10 min-w-[180px] max-w-[280px] bg-white"><span className="hint">{ASSET_TYPES[asset.type].label}</span><div className="font-medium">{assetTitle(asset)}</div><div className="hint">{asset.value === null ? '未評価' : yenText(asset.value)}</div></td>
                      <td><SelectField hideLabel label={`${assetTitle(asset)}の渡し方`} className="disabled:opacity-50" value={(item?.mode ?? 'individual') as AssetMode} options={ASSET_MODES} onChange={(mode) => { if (!locked) edit((current) => setAssetMode(current, asset.id, mode, newId())); }} /></td>
                      {cells(item, assetTitle(asset), (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())), locked)}
                      <td>{detailButton(item, asset.id)}</td>
                    </tr>
                    {detailRow(item, asset.id)}
                  </Fragment>
                );
              })}
              </Fragment>)}
              {body.assets.length === 0 && <tr><td colSpan={persons.length + 3} className="text-slate-500">財産がまだありません。「② 財産」で入れてください。</td></tr>}
              <tr id="whole" className="border-t-2">
                <td className="sticky left-0 z-10 bg-white"><span className="font-medium">まとめて渡す</span><div className="hint">上で決めていない財産も含めて</div></td>
                <td><SelectField hideLabel label="まとめて渡す方法" value={whole?.mode ?? ''} empty="使わない" options={WHOLE_MODES} onChange={changeWhole} /></td>
                {cells(whole, 'まとめて渡す財産', (personId) => whole && edit((current) => updateDisposition(current, whole.id, { shares: toggleShare(whole.shares, personId, newShare, whole.mode === 'all') })), !whole)}
                <td>{detailButton(whole, 'whole')}</td>
              </tr>
              {detailRow(whole, 'whole')}
            </tbody>
          </table>
        </div>
        {confirmation}
        {locked && <p className="hint mt-2">まとめて渡すため、財産ごとの指定は使えません。</p>}
      </Section></div>
      <div hidden={view !== 'totals'}><Section title="人ごとの合計と遺留分"><ReserveTable /></Section></div>
      <div hidden={view !== 'provisions'}><Provisions persons={persons} /></div>
    </>
  );
}

function DispositionDetail({ item, persons }: { item: Disposition; persons: Person[] }) {
  const { body, edit } = useCase();
  const set = (patch: Partial<Disposition>) => edit((current) => updateDisposition(current, item.id, patch));
  const setShare = (personId: string, patch: Partial<Share>) => set({ shares: item.shares.map((share) => share.personId === personId ? { ...share, ...patch } : share) });
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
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
        <ObligationEditor item={item} persons={persons} />
      </div>
    </div>
  );
}
