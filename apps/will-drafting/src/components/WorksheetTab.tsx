'use client';

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { flushSync } from 'react-dom';
import { dispositionOfAsset, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_CATEGORIES, assetCategoryOf, assetTitle } from '@/src/lib/asset-types';
import { newShare, setAssetMode, toggleAssetShare, setWholeMode, toggleShare, updateDisposition, type AssetMode } from '@/src/lib/edit';
import { exportFileName } from '@/src/lib/export-filename';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import type { Disposition } from '@/src/lib/schema';
import { receivers, shareYen, worksheet, WORKSHEET_TITLE, worksheetTotals } from '@/src/lib/worksheet';
import { useCase } from './case-context';
import { Section } from './fields';
import { MessageEditor } from './MessageEditor';
import { AllocationLine } from './AllocationLine';
import { BulkAllocationModal, type AllocationFilter } from './BulkAllocationModal';
import { RecipientPicker } from './RecipientPicker';
import { ObligationEditor } from './ObligationEditor';
import { ShareField, ShareWarning } from './PortionEditor';
import { printAs } from './print-as';
import { WorksheetPrint } from './prints/WorksheetPrint';
import { useView } from './view-switch';
import { useWholeMode } from './whole-mode';
import { WordButton } from './WordButton';

const CONDITIONS = { compensation: '＋代わりにお金を払ってもらう', burden: '＋お願いごとを付ける' };

const VIEWS = [{ value: 'assets' as const, label: '財産をだれに渡すか' }, { value: 'message' as const, label: 'ご家族へ伝えたいこと' }];
const WAYS: { value: '' | 'all' | 'ratio'; label: string }[] = [{ value: '', label: '財産ごとに決める' }, { value: 'ratio', label: '全部を割合で分ける' }, { value: 'all', label: '全部を1人に渡す' }];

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
  const [recipientOpen, setRecipientOpen] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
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

  const who = (item: Disposition | undefined, value: number | null, title: string, onToggle: (personId: string) => void, initialOpen = false) => (
    <>
      <RecipientPicker persons={persons} item={item} title={title} onToggle={onToggle} valueLabel={(chosen, share) => shareYen(value, chosen, share.personId)} initialOpen={initialOpen} />
      {item && item.shares.length > 0 && <ShareWarning item={item} />}
    </>
  );
  const details = (item: Disposition | undefined) => item && item.shares.length > 0 && <>
    <div className="mt-3 grid gap-2">
      {item.shares.map((share) => {
        const name = persons.find((person) => person.id === share.personId)?.name || '氏名未入力';
        return <div key={share.personId} className="flex flex-wrap items-center gap-3 rounded border p-3"><strong>{name}</strong>{item.mode !== 'all' && <ShareField item={item} share={share} name={name} />}</div>;
      })}
    </div>
    <details className="optional-details mt-3" open={item.obligations.length > 0}><summary>渡す条件・代償金{item.obligations.length > 0 && `（${item.obligations.length}件）`}</summary><ObligationEditor item={item} persons={persons} labels={CONDITIONS} stacked /></details>
  </>;

  const groups = ASSET_CATEGORIES.map((category) => ({ ...category, assets: body.assets.filter((asset) => assetCategoryOf(asset.type).id === category.id) }));
  // 未決定を表示中は、決めても行がその場で消えないようにする。
  const [filter, setFilter] = useState<AllocationFilter>(() => groups.find((group) => group.assets.length > 0)?.id ?? 'deposit');
  const [openIds, setOpenIds] = useState<string[]>([]);
  const filters: { value: AllocationFilter; label: string; count: number }[] = [
    ...groups.map((group) => ({ value: group.id, label: group.label, count: group.assets.length })),
    { value: 'all', label: 'すべて', count: body.assets.length },
    { value: 'open', label: '未決定', count: undecided },
  ];
  const shown = groups.map((group) => ({ ...group, visible: group.assets.filter((asset) => filter === 'all' || filter === group.id || (filter === 'open' && openIds.includes(asset.id))) })).filter((group) => filter === group.id || group.visible.length > 0);

  if (persons.length === 0) return <p className="notice">先に「① 家族関係」で、財産を渡す相手を入れてください。</p>;
  return (
    <>
      <style>{'@page { size: A4 landscape; margin: 12mm 12mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; } }'}</style>
      <div className="no-print simple-workspace">
        <div ref={stage} className="worksheet-stage">
          <div className="asset-overview"><div><h1>相談シート</h1><p>お客様と一緒に、財産を渡す相手やご希望を決めます。</p></div><div className="asset-total"><span>財産の合計</span><strong>{yenText(totals.total)}</strong><span>未決定 {undecided}件</span></div></div>
          <Section title="お客様との相談" action={<div className="flex flex-wrap gap-2">
            <button type="button" className="btn only-full" onClick={() => document.exitFullscreen()}>元の画面に戻る</button>
            <button type="button" className="btn btn-main not-full" onClick={() => { setError(''); stage.current?.requestFullscreen().catch(() => setError('この画面では、画面いっぱいに広げられません。')); }}>画面いっぱいに見せる</button>
          </div>}>
            {error && <p className="error mb-3">{error}</p>}
            <details className="optional-details mb-3 not-full"><summary>相談シートの印刷・Word</summary><div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => print(false)}>書き込み用を印刷</button>
              <button type="button" className="btn" onClick={() => print(true)}>決めた内容を印刷</button>
              <WordButton label="書き込み用をWordで書き出す" names={names(false)} onError={setError} build={async () => (await import('@/src/lib/word')).worksheetWord(body, worksheet(body, reserve, false), today)} />
              <WordButton label="決めた内容をWordで書き出す" names={names(true)} onError={setError} build={async () => (await import('@/src/lib/word')).worksheetWord(body, worksheet(body, reserve, true), today)} />
            </div></details>
            {reserve.blockers.length > 0 && <p className="notice mb-3">{reserve.blockers.join('、')}、遺留分はまだ計算できません。</p>}
            <details className="optional-details"><summary>お一人ごとの受取額・合計を見る</summary>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] gap-2" aria-live="polite">
                {totals.rows.map(({ person, amount, percent, shortage }) => <TotalCard key={person.id} label={person.name || '氏名未入力'} note={person.relationLabel} amount={amount} percent={percent}>{shortage > 0 && <div className="mt-1 text-sm text-amber-900">遺留分に {yenText(shortage)} 足りません</div>}</TotalCard>)}
                {totals.open > 0 && <TotalCard label="まだ決まっていない分" amount={totals.open} percent={totals.openPercent} open />}
              </div>
              <p className="hint mt-2">いまの評価額をもとにした目安です。{reserve.blockers.length > 0 ? `${reserve.blockers.join('、')}、遺留分はまだ計算できません。` : '遺留分は、決まっていない分を法定相続分で分けるものとして計算しています。'}</p>
            </details>
          </Section>
          {switcher}
          <div hidden={view !== 'assets'}>
            <details className="optional-details bg-white mb-4" open={locked}>
              <summary>財産をまとめて渡す・残りの財産{whole ? `（${whole.shares.length}人に指定）` : '（未設定）'}</summary>
              <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="決め方">
                {WAYS.map((way) => { const checked = locked ? whole?.mode === way.value : way.value === ''; return <Choice key={way.value} checked={checked} onClick={() => { if (!checked) change(way.value); }}>{way.label}</Choice>; })}
              </div>
              {confirmation}
              <p className="hint mb-2">{locked ? '財産すべて' : '個別に決めていない財産（後から見つかった財産も含みます）'}を渡す相手</p>
              {who(whole, locked ? totals.total : null, 'まとめて渡す財産', (personId) => edit((current) => {
                if (whole) return updateDisposition(current, whole.id, { shares: toggleShare(whole.shares, personId, newShare, whole.mode === 'all') });
                const wholeId = newId();
                return updateDisposition(setWholeMode(current, 'residue', wholeId), wholeId, { shares: toggleShare([], personId, newShare, false) });
              }))}
              {whole && <details className="optional-details mt-3"><summary>詳しい分け方・条件</summary>{details(whole)}</details>}
            </details>
            {locked && <p className="notice mb-4">財産をまとめて渡す設定が選択されています。</p>}
            <div className="worksheet-categories" role="group" aria-label="財産の科目">
              {filters.map(({ value, label, count }) => <button key={value} type="button" aria-pressed={filter === value} className="allocation-category" onClick={() => { if (value === 'open') setOpenIds(open.map((asset) => asset.id)); setFilter(value); setRecipientOpen(null); setDetailOpen(null); }}><strong>{label}</strong><span>{count}件</span></button>)}
            </div>
            {!locked && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="hint">財産ごとに選ぶか、複数件をまとめて設定できます。</span>
              <button type="button" className="btn btn-main" disabled={body.assets.length === 0} onClick={() => setBulkOpen(true)}>まとめて入力・修正</button>
            </div>}
            {bulkOpen && !locked && <BulkAllocationModal filter={filter} persons={persons} onClose={() => setBulkOpen(false)} />}
            {shown.map((group) => <Section key={group.id} title={group.label} action={<span className="hint">{group.visible.length}件</span>}>
              {group.visible.length === 0 && <p className="asset-empty">この科目の財産は登録されていません。</p>}
              {group.visible.map((asset) => {
                const item = dispositionOfAsset(body, asset.id);
                const title = assetTitle(asset);
                const waiting = !locked && open.includes(asset);
                return <article key={asset.id} id={`row-${asset.id}`} className="allocation-item compact-allocation-item">
                  <AllocationLine asset={asset} item={item} persons={body.persons} pending={waiting} locked={locked}
                    recipientOpen={recipientOpen === asset.id} toggleRecipient={() => setRecipientOpen(recipientOpen === asset.id ? null : asset.id)}
                    detailAction={<button type="button" className="allocation-detail-button" aria-expanded={detailOpen === asset.id} onClick={() => setDetailOpen(detailOpen === asset.id ? null : asset.id)}><SlidersHorizontal size={16} aria-hidden />{detailOpen === asset.id ? '詳細設定を閉じる' : `詳細設定${item && item.obligations.length > 0 ? `（${item.obligations.length}件）` : ''}`}</button>} />
                  {!locked && <>
                    {recipientOpen === asset.id && <div className="allocation-detail">{who(item, asset.value, title, (personId) => edit((current) => toggleAssetShare(current, asset.id, personId, newId())), true)}</div>}
                    {recipientOpen !== asset.id && item && <ShareWarning item={item} />}
                    {detailOpen === asset.id && <div className="allocation-detail">
                      <div className="flex flex-wrap gap-2">{([['individual', 'そのまま渡す'], ['liquidate', '売って分ける']] as [AssetMode, string][]).map(([mode, label]) => <Choice key={mode} checked={(item?.mode ?? 'individual') === mode} onClick={() => edit((current) => setAssetMode(current, asset.id, mode, newId()))}>{label}</Choice>)}</div>
                      {details(item)}
                    </div>}
                  </>}
                </article>;
              })}
            </Section>)}
            {shown.length === 0 && <p className="asset-empty">{filter === 'open' ? '未決定の財産はありません。' : '財産がまだありません。'}{body.assets.length === 0 && <Link className="btn ml-2" href={`/cases/${id}/assets`}>財産を登録する</Link>}</p>}
            {body.assets.length === 0 && shown.length > 0 && <Link className="btn" href={`/cases/${id}/assets`}>財産を登録する</Link>}
          </div>
          <div hidden={view !== 'message'}><Section id="message" title="ご家族へ伝えたいこと（付言事項）"><MessageEditor /></Section></div>
        </div>
      </div>
      <div className="hidden print:block"><WorksheetPrint sheet={worksheet(body, reserve, filled)} /></div>
    </>
  );
}
