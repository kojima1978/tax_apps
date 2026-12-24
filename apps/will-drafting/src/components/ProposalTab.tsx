'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { exportFileName } from '@/src/lib/export-filename';
import { newId } from '@/src/lib/new-id';
import { applyProposal, buildProposal, COMPENSATION_BASES, PROPOSAL_KEYS, PROPOSALS, proposalCandidates, proposalTable, unavailableReason, type CompensationBasis, type Proposal, type ProposalKey } from '@/src/lib/proposals';
import type { CaseBody } from '@/src/lib/schema';
import { useCase } from './case-context';
import { optionsOf, Section, SelectField } from './fields';
import { PROPOSAL_TITLE, ProposalPrint } from './prints/ProposalPrint';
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
  const [overflow, setOverflow] = useState(false);
  const [error, setError] = useState('');
  const [before, setBefore] = useState<{ title: string; body: Pick<CaseBody, 'dispositions' | 'provisions'> } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const candidates = proposalCandidates(body, heirs);
  const { personId, basis } = choice;
  const reasons = useMemo(() => Object.fromEntries(PROPOSAL_KEYS.map((key) => [key, unavailableReason(key, body, heirs)])) as Record<ProposalKey, string>, [body, heirs]);
  const shown = useMemo(() => PROPOSAL_KEYS.filter((key) => choice.keys.includes(key) && !reasons[key]), [choice.keys, reasons]);
  const proposals = useMemo(() => shown.map((key) => buildProposal(key, body, heirs, today, { personId, basis }, newId)), [shown, body, heirs, today, personId, basis]);
  const table = useMemo(() => proposalTable(body, proposals), [body, proposals]);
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
  // 画面いっぱいに見せる間は、紙面を画面の大きさに合わせて広げる
  useEffect(() => {
    const fit = () => {
      const element = stage.current;
      const frame = element?.firstElementChild as HTMLElement | null;
      if (!element || !frame) return;
      frame.style.zoom = '';
      if (document.fullscreenElement === element) frame.style.zoom = String(Math.min(window.innerWidth / frame.offsetWidth, window.innerHeight / frame.offsetHeight));
    };
    document.addEventListener('fullscreenchange', fit);
    window.addEventListener('resize', fit);
    return () => { document.removeEventListener('fullscreenchange', fit); window.removeEventListener('resize', fit); };
  }, []);

  return (
    <>
      <style>{'@page { size: A4 landscape; margin: 12mm; }'}</style>
      <div className="no-print mx-auto max-w-[297mm]">
        <Section title="お見せする分け方" action={<div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-main" disabled={proposals.length === 0} onClick={present}>画面いっぱいに見せる</button>
          <button type="button" className="btn" disabled={proposals.length === 0} onClick={() => printAs(exportFileName([body.testator.name, PROPOSAL_TITLE], 'pdf'))}>印刷する</button>
          <WordButton names={[body.testator.name, PROPOSAL_TITLE]} disabled={proposals.length === 0} onError={setError} build={async () => (await import('@/src/lib/word')).proposalWord(PROPOSAL_TITLE, body, table, today)} />
        </div>}>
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
          <p className="hint mt-2">{MAX}つまで並べられます。</p>
          {receives && (
            <div className="mt-3 flex flex-wrap gap-4">
              <SelectField label="1人で受け取る人" value={candidates.some((person) => person.id === personId) ? personId! : candidates[0]?.id ?? ''} options={candidates.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(value) => choose({ personId: value })} />
              {shown.includes('compensation') && <SelectField label="払うお金（代償金）の額" value={basis} options={optionsOf(COMPENSATION_BASES)} onChange={(value) => choose({ basis: value as CompensationBasis })} />}
            </div>
          )}
          {blockers.length > 0 && <div className="notice mt-3">次の理由で、お一人ごとの金額はまだ出せません。<ul className="ml-4 list-disc">{blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}
          {overflow && <p className="notice mt-3">1枚に収まりません。並べる分け方を減らしてください。</p>}
          {error && <p className="error mt-3">{error}</p>}
          {proposals.some((proposal) => proposal.key !== 'none' && proposal.key !== 'current') && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
              <span>お客様が選んだ分け方を「③ 分け方」へ移す:</span>
              {proposals.filter((proposal) => proposal.key !== 'none' && proposal.key !== 'current').map((proposal) => (
                <button key={proposal.key} type="button" className="btn btn-small" disabled={proposal.key === 'compensation' && proposal.blockers.length > 0} onClick={() => adopt(proposal)}>{PROPOSALS[proposal.key].title}</button>
              ))}
            </div>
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
      {proposals.length === 0 ? <p className="card mx-auto max-w-[297mm]">お見せする分け方を選んでください。</p> : (
        <div className="sheet-scroll min-w-0 overflow-x-auto">
          <div ref={stage} className="proposal-stage"><div className="sheet-frame proposal-frame"><ProposalPrint table={table} onOverflow={setOverflow} /></div></div>
        </div>
      )}
    </>
  );
}
