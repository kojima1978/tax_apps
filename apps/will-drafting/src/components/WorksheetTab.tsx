'use client';

import { Check, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { dispositionOfAsset, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_TYPES, assetTitle, filledGroups, groupNote, type AssetSection } from '@/src/lib/asset-types';
import { newShare, setAssetMode, toggleAssetShare, setWholeMode, toggleShare, updateDisposition, type AssetMode } from '@/src/lib/edit';
import { exportFileName } from '@/src/lib/export-filename';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import type { Disposition } from '@/src/lib/schema';
import { receivers, shareYen, worksheet, WORKSHEET_TITLE, worksheetTotals } from '@/src/lib/worksheet';
import { useCase } from './case-context';
import { FractionField, Section } from './fields';
import { MessageEditor } from './MessageEditor';
import { ObligationEditor } from './ObligationEditor';
import { SumWarning } from './PortionEditor';
import { printAs } from './print-as';
import { WorksheetPrint } from './prints/WorksheetPrint';
import { useView } from './view-switch';
import { useWholeMode } from './whole-mode';
import { WordButton } from './WordButton';

const CONDITIONS = { compensation: '＋代わりにお金を払ってもらう', burden: '＋お願いごとを付ける' };
/** 財産がこの件数より多いときは、最初の種類だけを出して始める */
const MANY_ASSETS = 6;
const VIEWS = [{ value: 'assets' as const, label: '財産をだれに渡すか' }, { value: 'message' as const, label: 'ご家族へ伝えたいこと' }];
const WAYS: { value: '' | 'all' | 'ratio'; label: string }[] = [{ value: '', label: '財産ごとに決める' }, { value: 'ratio', label: '全部を割合で分ける' }, { value: 'all', label: '全部を1人に渡す' }];

type AssetFilter = AssetSection | 'all' | 'open';

function Choice({ checked, disabled, onClick, children }: { checked: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={checked} disabled={disabled} onClick={onClick}
      className={`min-h-10 rounded-md border px-3 py-1 text-left disabled:opacity-50 ${checked ? 'border-teal-700 bg-teal-50 font-bold text-teal-900' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>{children}</button>
  );
}

/** 1人分の合計。割合は棒でも見せる */
function TotalCard({ label, note, amount, percent, open, children }: { label: string; note?: string; amount: number; percent: string; open?: boolean; children?: ReactNode }) {
  return (
    <div className={`rounded-md border px-3 py-2 ${open ? 'border-dashed border-slate-400' : ''}`}>
      <div>{label}{note && <span className="hint ml-2">{note}</span>}</div>
      <div className="flex items-baseline justify-between gap-2 tabular-nums"><span className="text-lg font-bold">{yenText(amount)}</span><span>{percent}</span></div>
      <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${open ? 'bg-amber-400' : 'bg-teal-700'}`} style={{ width: percent.endsWith('%') ? percent : 0 }} /></div>
      {children}
    </div>
  );
}

/** お客様と相談しながら、財産ごとに「だれに・どれだけ・どのように」を決める。決めたことは「③ 分け方」と同じ場所に入る */
export function WorksheetTab() {
  const { id, body, reserve, today, edit } = useCase();
  const { whole, locked, change, confirmation } = useWholeMode();
  const [filled, setFilled] = useState(false);
  const [error, setError] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const { view, switcher } = useView('worksheet', VIEWS, (anchor) => anchor === 'message' ? 'message' : 'assets');
  const persons = receivers(body);
  const totals = worksheetTotals(body, reserve);
  const open = undecidedAssets(body);
  const undecided = open.length;
  const names = (withContents: boolean) => [body.testator.name, WORKSHEET_TITLE, withContents ? '' : '書き込み用'].filter(Boolean);
  const print = (withContents: boolean) => {
    flushSync(() => setFilled(withContents));
    printAs(exportFileName(names(withContents), 'pdf'));
  };

  const who = (item: Disposition | undefined, value: number | null, onToggle: (personId: string) => void) => {
    const setShare = (personId: string, next: { n: number; d: number }) => item && edit((current) => updateDisposition(current, item.id, { shares: item.shares.map((share) => share.personId === personId ? { ...share, ...next } : share) }));
    const chosen = item?.shares ?? [];
    const rest = persons.filter((person) => !chosen.some((share) => share.personId === person.id));
    return (
      <>
        {chosen.length > 0 && (
          <ul className="mb-2 grid gap-1.5">
            {chosen.map((share) => {
              const name = persons.find((person) => person.id === share.personId)?.name || '氏名未入力';
              return (
                <li key={share.personId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-teal-700 bg-teal-50 px-3 py-1.5">
                  <span className="flex items-center gap-1.5 font-bold text-teal-900"><Check aria-hidden className="size-4" />{name}</span>
                  {chosen.length > 1 ? <FractionField label={`${name}の割合`} n={share.n} d={share.d} onChange={(next) => setShare(share.personId, next)} /> : <span>{share.n === share.d ? '全部' : `${share.n}/${share.d}`}</span>}
                  <span className="ml-auto font-bold tabular-nums">{shareYen(value, share)}</span>
                  <button type="button" aria-label={`${name}を外す`} title="外す" className="grid size-8 place-items-center rounded-md text-slate-600 hover:bg-white" onClick={() => onToggle(share.personId)}><X aria-hidden className="size-4" /></button>
                </li>
              );
            })}
          </ul>
        )}
        {chosen.length > 0 && <SumWarning portions={chosen} />}
        <div className="grid gap-1.5" role="group" aria-label={chosen.length > 0 ? 'ほかの人も加える' : '渡す人を選ぶ'}>
          {rest.map((person) => (
            <button key={person.id} type="button" onClick={() => onToggle(person.id)} className={`btn !justify-start ${chosen.length > 0 ? '!border-dashed !font-normal text-slate-600' : ''}`}>
              <Plus aria-hidden className="size-3.5" />{person.name || '氏名未入力'}
            </button>
          ))}
        </div>
      </>
    );
  };
  const conditions = (item: Disposition | undefined) => item && item.shares.length > 0 && <div className="mt-2"><ObligationEditor item={item} persons={persons} labels={CONDITIONS} stacked /></div>;

  const groups = filledGroups(body.assets);
  const ordered = groups.flatMap((group) => group.assets);
  // 「まだ決めていない財産」は、押したときの顔ぶれのまま出す（決めた瞬間に行が消えると、続けて直せない）
  const [filter, setFilter] = useState<AssetFilter>(() => body.assets.length > MANY_ASSETS && groups.length > 1 ? groups[0].section : 'all');
  const [openIds, setOpenIds] = useState<string[]>([]);
  const filters: { value: AssetFilter; label: string }[] = [
    { value: 'all', label: `すべて ${body.assets.length}件` },
    ...groups.map((group) => ({ value: group.section, label: `${group.label} ${group.assets.length}件` })),
    ...(undecided > 0 || filter === 'open' ? [{ value: 'open' as const, label: `まだ決めていない財産 ${undecided}件` }] : []),
  ];
  const shown = groups.map((group) => ({ ...group, visible: group.assets.filter((asset) => filter === 'all' || filter === group.section || (filter === 'open' && openIds.includes(asset.id))) })).filter((group) => group.visible.length > 0);

  if (persons.length === 0) return <p className="notice">先に「① 家族関係」で、財産を渡す相手を入れてください。</p>;
  return (
    <>
      <style>{'@page { size: A4 landscape; margin: 12mm 12mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; } }'}</style>
      <div className="no-print">
        <div ref={stage} className="worksheet-stage">
          <Section title={WORKSHEET_TITLE} action={<div className="flex flex-wrap gap-2">
            <button type="button" className="btn only-full" onClick={() => document.exitFullscreen()}>元の画面に戻る</button>
            <button type="button" className="btn btn-main not-full" onClick={() => { setError(''); stage.current?.requestFullscreen().catch(() => setError('この画面では、画面いっぱいに広げられません。')); }}>画面いっぱいに見せる</button>
            <button type="button" className="btn not-full" onClick={() => print(false)}>書き込み用を印刷</button>
            <button type="button" className="btn not-full" onClick={() => print(true)}>決めた内容を印刷</button>
            <span className="not-full"><WordButton names={names(true)} onError={setError} build={async () => (await import('@/src/lib/word')).worksheetWord(body, worksheet(body, reserve, true), today)} /></span>
          </div>}>
            {error && <p className="error mb-3">{error}</p>}
            <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="決め方">
              <span className="mr-1 font-bold">決め方</span>
              {WAYS.map((way) => {
                const checked = locked ? whole?.mode === way.value : way.value === '';
                return <Choice key={way.value} checked={checked} onClick={() => { if (!checked) change(way.value); }}>{way.label}</Choice>;
              })}
            </div>
            {confirmation}
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3">
              <h3 className="font-bold">お一人ごとの合計</h3>
              <span className="tabular-nums">財産の合計 {yenText(totals.total)}</span>
              {body.assets.length > 0 && <span className={`badge ml-auto ${undecided > 0 ? 'badge-warn' : ''}`}>{undecided > 0 ? `財産 ${body.assets.length}件のうち、あと${undecided}件` : '財産はすべて決まりました'}</span>}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] gap-2" aria-live="polite">
              {totals.rows.map(({ person, amount, percent, shortage }) => (
                <TotalCard key={person.id} label={person.name || '氏名未入力'} note={person.relationLabel} amount={amount} percent={percent}>
                  {shortage > 0 && <div className="mt-1 text-sm text-amber-900">遺留分に {yenText(shortage)} 足りません</div>}
                </TotalCard>
              ))}
              {totals.open > 0 && <TotalCard label="まだ決まっていない分" amount={totals.open} percent={totals.openPercent} open />}
            </div>
            <p className="hint mt-2">いまの評価額をもとにした目安です。{reserve.blockers.length > 0 ? `${reserve.blockers.join('、')}、遺留分はまだ計算できません。` : '遺留分は、決まっていない分を法定相続分で分けるものとして計算しています。'}</p>
          </Section>
          {switcher}
          <div hidden={view !== 'assets'}><Section title="財産をだれに渡すか">
            {(groups.length > 1 || undecided > 0) && <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="表に出す財産">
              <span className="mr-1 font-bold">表に出す財産</span>
              {filters.map(({ value, label }) => <Choice key={value} checked={filter === value} onClick={() => { if (value === 'open') setOpenIds(open.map((asset) => asset.id)); setFilter(value); }}>{label}</Choice>)}
            </div>}
            <div className="overflow-x-auto">
              <table className="grid-table worksheet-table w-full">
                <thead><tr><th>財産</th><th className="w-[130px] !text-right">評価額</th><th className="w-[25%]">だれに・どれだけ</th><th className="w-[23%]">どのように</th></tr></thead>
                <tbody>
                  {shown.map((group) => <Fragment key={group.section}>
                  <tr className="group-row"><th scope="rowgroup" colSpan={4}>{group.label}<span className="ml-3 font-normal tabular-nums">{groupNote(group)}</span></th></tr>
                  {group.visible.map((asset) => {
                    const item = dispositionOfAsset(body, asset.id);
                    const waiting = !locked && open.includes(asset);
                    return (
                      <tr key={asset.id}>
                        <td className={`min-w-[200px] !border-l-4 ${waiting ? '!border-l-amber-400' : '!border-l-teal-700'}`}><span className="hint">{ordered.indexOf(asset) + 1}　{ASSET_TYPES[asset.type].label}</span><div className="font-bold">{assetTitle(asset)}</div>
                          {waiting && <span className="badge badge-warn mt-1">まだ決めていない</span>}</td>
                        <td className="num">{asset.value === null ? '未評価' : yenText(asset.value)}</td>
                        {locked ? <td colSpan={2} className="text-slate-600">下の「財産すべて」のとおり</td> : <>
                          <td className="min-w-[190px]">{who(item, asset.value, (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())))}</td>
                          <td className="min-w-[205px]">
                            <div className="grid gap-1.5">
                              {([['individual', 'そのまま渡す'], ['liquidate', '売って分ける']] as [AssetMode, string][]).map(([mode, label]) => (
                                <Choice key={mode} checked={item?.mode === mode} onClick={() => edit((current) => setAssetMode(current, asset.id, mode, newId()))}>{label}</Choice>
                              ))}
                            </div>
                            {conditions(item)}
                          </td>
                        </>}
                      </tr>
                    );
                  })}
                  </Fragment>)}
                  {body.assets.length === 0 && <tr><td colSpan={4} className="text-slate-600">財産がまだありません。<Link className="btn btn-small ml-2" href={`/cases/${id}/assets`}>② 財産を開く</Link></td></tr>}
                  <tr className="border-t-2 bg-slate-50">
                    <td><div className="font-medium">{locked ? '財産すべて' : '上で決めていない財産すべて'}</div>{!locked && <div className="hint">後から見つかった財産も含みます</div>}</td>
                    <td className="num">{locked ? yenText(totals.total) : ''}</td>
                    <td>{who(whole, locked ? totals.total : null, (personId) => edit((current) => {
                      if (whole) return updateDisposition(current, whole.id, { shares: toggleShare(whole.shares, personId, newShare, whole.mode === 'all') });
                      const wholeId = newId();
                      return updateDisposition(setWholeMode(current, 'residue', wholeId), wholeId, { shares: toggleShare([], personId, newShare, false) });
                    }))}</td>
                    <td>{conditions(whole)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Section></div>
          <div hidden={view !== 'message'}><Section id="message" title="ご家族へ伝えたいこと（付言事項）"><MessageEditor /></Section></div>
        </div>
      </div>
      <div className="hidden print:block"><WorksheetPrint sheet={worksheet(body, reserve, filled)} /></div>
    </>
  );
}
