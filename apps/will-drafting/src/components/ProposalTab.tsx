'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { exportFileName } from '@/src/lib/export-filename';
import { newId } from '@/src/lib/new-id';
import { applyProposal, buildProposal, COMPENSATION_BASES, PROPOSAL_KEYS, PROPOSALS, proposalCandidates, proposalTable, unavailableReason, type CompensationBasis, type Proposal, type ProposalKey } from '@/src/lib/proposals';
import type { CaseBody } from '@/src/lib/schema';
import { useCase } from './case-context';
import { optionsOf, Section, SelectField } from './fields';
import { ProposalAssetTable } from './ProposalAssetTable';
import { ComparisonTable, PROPOSAL_TITLE, ProposalPrint } from './prints/ProposalPrint';
import { printAs } from './print-as';
import { WordButton } from './WordButton';

interface Choice { keys: ProposalKey[]; personId: string | null; basis: CompensationBasis }
const FIRST: Choice = { keys: ['none', 'current', 'ratio', 'all'], personId: null, basis: 'legal' };
/** 見やすさのための上限。5つ以上並べると字が小さくなりすぎる */
const MAX = 4;

/** 選び方は、この画面を開いている間だけ覚える（案件には保存しない） */
function useChoice(id: string) {
  const storageKey = `will-drafting:proposal:${id}`;
  const [choice, setChoice] = useState<Choice>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Choice | null;
      return saved ? { ...FIRST, ...saved, keys: saved.keys.filter((key) => key in PROPOSALS) } : FIRST;
    } catch { return FIRST; }
  });
  useEffect(() => { sessionStorage.setItem(storageKey, JSON.stringify(choice)); }, [storageKey, choice]);
  return [choice, (part: Partial<Choice>) => setChoice((current) => ({ ...current, ...part }))] as const;
}

export function ProposalTab() {
  const { id, body, heirs, today, edit } = useCase();
  const [choice, choose] = useChoice(id);
  const [category, setCategory] = useState('all');
  const [error, setError] = useState('');
  const [before, setBefore] = useState<{ title: string; body: Pick<CaseBody, 'dispositions' | 'provisions'> } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const candidates = proposalCandidates(body, heirs);
  const { personId, basis } = choice;
  const reasons = useMemo(() => Object.fromEntries(PROPOSAL_KEYS.map((key) => [key, unavailableReason(key, body, heirs)])) as Record<ProposalKey, string>, [body, heirs]);
  const shown = useMemo(() => PROPOSAL_KEYS.filter((key) => choice.keys.includes(key) && !reasons[key]), [choice.keys, reasons]);
  const [optionsOpen, setOptionsOpen] = useState(shown.length === 0);
  const proposals = useMemo(() => shown.map((key) => buildProposal(key, body, heirs, today, { personId, basis }, newId)), [shown, body, heirs, today, personId, basis]);
  const table = useMemo(() => proposalTable(body, proposals), [body, proposals]);
  const split = table.rows.findIndex((row) => row.label === '金額の前提');
  const overview = split < 0 ? table.rows : table.rows.slice(0, split);
  const amounts = split < 0 ? [] : table.rows.slice(split);
  const visibleAssets = { ...table.assets, groups: category === 'all' ? table.assets.groups : table.assets.groups.filter((group) => group.id === category) };
  const blockers = [...new Set(proposals.flatMap((proposal) => proposal.blockers))];
  const receives = shown.some((key) => key === 'all' || key === 'compensation');

  const adopt = (proposal: Proposal) => {
    const { title } = PROPOSALS[proposal.key];
    if (!window.confirm(`「${title}」を「③ 分け方」へ移します。いま入っている分け方・債務の分担・配偶者居住権は置き換わります。`)) return;
    setBefore({ title, body: { dispositions: body.dispositions, provisions: body.provisions } });
    edit((current) => applyProposal(current, proposal));
  };
  const present = () => {
    setError('');
    stage.current?.requestFullscreen().catch(() => setError('この画面では、画面いっぱいに広げられません。'));
  };
  return (
    <>
      <style>{'@page { size: A4 landscape; margin: 12mm 12mm 16mm; @bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; } }'}</style>
      <div className="no-print simple-workspace">
        <div className="asset-overview"><div><h1>分け方のご提案</h1><p>お客様と分け方を見比べて、希望に合う案を選びます。</p></div><div className="asset-total"><span>比較する分け方</span><strong>{proposals.length}案</strong></div></div>
        <Section title="比較する案" action={<div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-main" disabled={proposals.length === 0} onClick={present}>画面いっぱいに見せる</button>
          <button type="button" className="btn" disabled={proposals.length === 0} onClick={() => printAs(exportFileName([body.testator.name, PROPOSAL_TITLE], 'pdf'))}>印刷する</button>
          <WordButton names={[body.testator.name, PROPOSAL_TITLE]} disabled={proposals.length === 0} onError={setError} build={async () => (await import('@/src/lib/word')).proposalWord(PROPOSAL_TITLE, body, table, today)} />
        </div>}>
          <div className="flex flex-wrap gap-2">{shown.map((key) => <span key={key} className="proposal-selected">{PROPOSALS[key].title}</span>)}</div>
          <details className="optional-details mt-3" open={optionsOpen} onToggle={(event) => setOptionsOpen(event.currentTarget.open)}>
            <summary>比較する案・試算条件を変更（最大{MAX}案）</summary>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {PROPOSAL_KEYS.map((key) => {
              const checked = shown.includes(key);
              const full = !checked && shown.length >= MAX;
              return (
                <label key={key} className={`flex gap-2 rounded-md border p-2 ${checked ? 'border-teal-700 bg-teal-50' : ''} ${reasons[key] || full ? 'text-slate-500' : 'cursor-pointer'}`}>
                  <input type="checkbox" className="mt-1 size-4 accent-teal-700" checked={checked} disabled={reasons[key] !== '' || full} onChange={() => choose({ keys: checked ? choice.keys.filter((entry) => entry !== key) : [...shown, key] })} />
                  <span><span className="font-bold">{PROPOSALS[key].title}</span><span className="hint block">{reasons[key] || PROPOSALS[key].how}</span></span>
                </label>
              );
            })}
          </div>

          {receives && (
            <div className="mt-3 flex flex-wrap gap-4">
              <SelectField label="1人で受け取る人" value={candidates.some((person) => person.id === personId) ? personId! : candidates[0]?.id ?? ''} options={candidates.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(value) => choose({ personId: value })} />
              {shown.includes('compensation') && <SelectField label="払うお金（代償金）の額" value={basis} options={optionsOf(COMPENSATION_BASES)} onChange={(value) => choose({ basis: value as CompensationBasis })} />}
            </div>
          )}
          </details>
          {blockers.length > 0 && <div className="notice mt-3">次の理由で、お一人ごとの金額はまだ出せません。<ul className="ml-4 list-disc">{blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}
          {error && <p className="error mt-3">{error}</p>}
          {proposals.some((proposal) => proposal.key !== 'none' && proposal.key !== 'current') && (
            <details className="optional-details mt-3">
              <summary>お客様が選んだ案を分け方に反映する</summary>
              <div className="flex flex-wrap items-center gap-2">
              {proposals.filter((proposal) => proposal.key !== 'none' && proposal.key !== 'current').map((proposal) => (
                <button key={proposal.key} type="button" className="btn btn-small" disabled={proposal.key === 'compensation' && proposal.blockers.length > 0} onClick={() => adopt(proposal)}>{PROPOSALS[proposal.key].title}</button>
              ))}
              </div>
            </details>
          )}
          {before && (
            <p className="notice mt-3 flex flex-wrap items-center gap-3" role="status">
              「{before.title}」を「③ 分け方」へ移しました。
              <Link className="btn btn-small" href={`/cases/${id}/allocation`}>③ 分け方を開く</Link>
              <button type="button" className="btn btn-small" onClick={() => { edit((current) => ({ ...current, ...before.body })); setBefore(null); }}>元に戻す</button>
            </p>
          )}
        </Section>
      </div>
      {proposals.length === 0 ? <p className="card mx-auto max-w-[297mm]">お見せする分け方を選んでください。</p> : <>
        <div ref={stage} className="proposal-stage no-print simple-workspace">
          <Section title="財産ごとの受取人・割合の比較" action={<button type="button" className="btn only-full" onClick={() => document.exitFullscreen()}>元の画面に戻る</button>}>
            {table.assets.groups.length === 0 ? <p className="asset-empty">財産がまだ登録されていません。</p> : <>
              <div className="bulk-type-switch mb-3" role="group" aria-label="財産の科目">
                <button type="button" className="btn" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>すべて {table.assets.groups.reduce((count, group) => count + group.rows.length, 0)}件</button>
                {table.assets.groups.map((group) => <button key={group.id} type="button" className="btn" aria-pressed={category === group.id} onClick={() => setCategory(group.id)}>{group.label} {group.rows.length}件</button>)}
              </div>
              <div className="proposal-table-scroll" role="region" aria-label="財産ごとの比較表" tabIndex={0}><ProposalAssetTable titles={table.titles} assets={visibleAssets} /></div>
              <p className="hint mt-2">印刷にはすべての科目が入ります。代償金・遺留分は下の金額比較で確認できます。</p>
            </>}
          </Section>
          {amounts.length > 0 && <Section title="お一人ごとの金額・遺留分の比較">
            <div className="proposal-table-scroll" role="region" aria-label="金額の比較表" tabIndex={0}><ComparisonTable titles={table.titles} rows={amounts} financial /></div>
            <ul className="hint mt-2 ml-4 list-disc">{table.notes.map((note) => <li key={note}>{note}</li>)}</ul>
          </Section>}
          <details className="optional-details bg-white"><summary>各案の特徴・注意点を見る</summary>
            <div className="proposal-table-scroll" role="region" aria-label="各案の特徴の比較表" tabIndex={0}><ComparisonTable titles={table.titles} rows={overview} /></div>
            {amounts.length === 0 && <ul className="hint mt-2 ml-4 list-disc">{table.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
          </details>
        </div>
        <div className="hidden print:block"><ProposalPrint table={table} /></div>
      </>}
    </>
  );
}
