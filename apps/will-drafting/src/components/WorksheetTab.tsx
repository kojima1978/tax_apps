'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { dispositionOfAsset, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_TYPES, assetTitle } from '@/src/lib/asset-types';
import { newShare, setAssetMode, toggleAssetShare, setWholeMode, toggleShare, updateDisposition, type AssetMode } from '@/src/lib/edit';
import { exportFileName } from '@/src/lib/export-filename';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import type { Disposition } from '@/src/lib/schema';
import { receivers, shareYen, worksheet, WORKSHEET_TITLE, worksheetTotals } from '@/src/lib/worksheet';
import { useCase } from './case-context';
import { FractionField, Section } from './fields';
import { ObligationEditor } from './ObligationEditor';
import { SumWarning } from './PortionEditor';
import { printAs } from './print-as';
import { WorksheetPrint } from './prints/WorksheetPrint';
import { useWholeMode } from './whole-mode';
import { WordButton } from './WordButton';

const CONDITIONS = { compensation: '＋代わりにお金を払ってもらう', burden: '＋お願いごとを付ける' };
const WAYS: { value: '' | 'all' | 'ratio'; label: string }[] = [{ value: '', label: '財産ごとに決める' }, { value: 'ratio', label: '全部を割合で分ける' }, { value: 'all', label: '全部を1人に渡す' }];

function Choice({ checked, disabled, onClick, children }: { checked: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={checked} disabled={disabled} onClick={onClick}
      className={`min-h-10 rounded-md border px-3 py-1 text-left disabled:opacity-50 ${checked ? 'border-teal-700 bg-teal-50 font-bold text-teal-900' : 'border-slate-300 bg-white hover:bg-slate-50'}`}>{children}</button>
  );
}

/** お客様と相談しながら、財産ごとに「だれに・どれだけ・どのように」を決める。決めたことは「③ 分け方」と同じ場所に入る */
export function WorksheetTab() {
  const { id, body, reserve, today, edit } = useCase();
  const { whole, locked, change, confirmation } = useWholeMode();
  const [filled, setFilled] = useState(false);
  const [error, setError] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const persons = receivers(body);
  const totals = worksheetTotals(body, reserve);
  const undecided = undecidedAssets(body).length;
  const names = (withContents: boolean) => [body.testator.name, WORKSHEET_TITLE, withContents ? '' : '書き込み用'].filter(Boolean);
  const print = (withContents: boolean) => {
    flushSync(() => setFilled(withContents));
    printAs(exportFileName(names(withContents), 'pdf'));
  };

  const who = (item: Disposition | undefined, value: number | null, onToggle: (personId: string) => void) => {
    const setShare = (personId: string, next: { n: number; d: number }) => item && edit((current) => updateDisposition(current, item.id, { shares: item.shares.map((share) => share.personId === personId ? { ...share, ...next } : share) }));
    return (
      <>
        <div className="flex flex-wrap gap-2">
          {persons.map((person) => {
            const share = item?.shares.find((entry) => entry.personId === person.id);
            return (
              <Choice key={person.id} checked={share !== undefined} onClick={() => onToggle(person.id)}>
                {person.name || '氏名未入力'}{share && <span className="ml-2 font-normal tabular-nums">{share.n === share.d ? '全部' : `${share.n}/${share.d}`}{value !== null && `　${shareYen(value, share)}`}</span>}
              </Choice>
            );
          })}
        </div>
        {item && item.shares.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            {item.shares.map((share) => {
              const name = persons.find((person) => person.id === share.personId)?.name || '氏名未入力';
              return <span key={share.personId} className="flex items-center gap-2">{name}<FractionField label={`${name}の割合`} n={share.n} d={share.d} onChange={(next) => setShare(share.personId, next)} /></span>;
            })}
          </div>
        )}
        {item && item.shares.length > 0 && <SumWarning portions={item.shares} />}
      </>
    );
  };
  const conditions = (item: Disposition | undefined) => item && item.shares.length > 0 && <div className="mt-2"><ObligationEditor item={item} persons={persons} labels={CONDITIONS} /></div>;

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
            <div className="overflow-x-auto">
              <table className="grid-table worksheet-table w-full">
                <thead><tr><th className="w-[24%]">財産</th><th>だれに・どれだけ</th><th className="w-[34%]">どのように</th></tr></thead>
                <tbody>
                  {body.assets.map((asset, index) => {
                    const item = dispositionOfAsset(body, asset.id);
                    return (
                      <tr key={asset.id}>
                        <td className="min-w-[170px]"><span className="hint">{index + 1}　{ASSET_TYPES[asset.type].label}</span><div className="font-medium">{assetTitle(asset)}</div><div className="tabular-nums">{asset.value === null ? '未評価' : yenText(asset.value)}</div>
                          {!locked && undecidedAssets(body).includes(asset) && <span className="badge badge-warn">まだ決めていない</span>}</td>
                        {locked ? <td colSpan={2} className="text-slate-600">下の「財産すべて」のとおり</td> : <>
                          <td className="min-w-[260px]">{who(item, asset.value, (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())))}</td>
                          <td className="min-w-[240px]">
                            <div className="flex flex-wrap gap-2">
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
                  {body.assets.length === 0 && <tr><td colSpan={3} className="text-slate-600">財産がまだありません。<Link className="btn btn-small ml-2" href={`/cases/${id}/assets`}>② 財産を開く</Link></td></tr>}
                  <tr className="border-t-2">
                    <td><div className="font-medium">{locked ? '財産すべて' : '上で決めていない財産すべて'}</div>{!locked && <div className="hint">後から見つかった財産も含みます</div>}</td>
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
          </Section>
          <Section title="お一人ごとの合計" action={<span className="tabular-nums">財産の合計 {yenText(totals.total)}{undecided > 0 && <span className="badge badge-warn ml-3">まだ決めていない財産 {undecided}件</span>}</span>}>
            <div className="flex flex-wrap gap-3" aria-live="polite">
              {totals.rows.map(({ person, amount, percent, shortage }) => (
                <div key={person.id} className="min-w-[180px] rounded-md border px-3 py-2">
                  <div>{person.name || '氏名未入力'}<span className="hint ml-2">{person.relationLabel}</span></div>
                  <div className="text-lg font-bold tabular-nums">{yenText(amount)}<span className="ml-2 text-sm font-normal">{percent}</span></div>
                  {shortage > 0 && <div className="text-sm text-amber-900">遺留分に {yenText(shortage)} 足りません</div>}
                </div>
              ))}
              {totals.open > 0 && <div className="min-w-[180px] rounded-md border border-dashed px-3 py-2"><div>まだ決まっていない分</div><div className="text-lg font-bold tabular-nums">{yenText(totals.open)}<span className="ml-2 text-sm font-normal">{totals.openPercent}</span></div></div>}
            </div>
            <p className="hint mt-2">いまの評価額をもとにした目安です。{reserve.blockers.length > 0 ? `${reserve.blockers.join('、')}、遺留分はまだ計算できません。` : '遺留分は、決まっていない分を法定相続分で分けるものとして計算しています。'}</p>
          </Section>
        </div>
      </div>
      <div className="hidden print:block"><WorksheetPrint sheet={worksheet(body, reserve, filled)} /></div>
    </>
  );
}
