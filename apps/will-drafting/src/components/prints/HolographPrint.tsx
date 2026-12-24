import type { Composition } from '@/src/lib/compose';
import { HOLOGRAPH_RULES, HOLOGRAPH_WARNING, signatureRows } from '@/src/lib/print-content';
import { useCase } from '../case-context';
import { ClauseText } from './ClauseText';
import { PrintStatus, SignatureLines } from './PrintStatus';

/** 自筆証書の下書き。書き写すためのお手本 */
export function HolographPrint({ composition }: { composition: Composition }) {
  const { body } = useCase();
  return (
    <div className="sheet">
      <PrintStatus composition={composition} />
      <div className="draft-note">
        <p className="mb-1 text-[13pt] font-bold">{HOLOGRAPH_WARNING}</p>
        <ul className="ml-5 list-disc">{HOLOGRAPH_RULES.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </div>
      <h1>遺言書</h1>
      <ClauseText clauses={composition.clauses} />
      <SignatureLines rows={signatureRows(body, 'holograph')} />
    </div>
  );
}
