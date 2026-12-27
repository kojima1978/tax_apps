import type { Composition } from '@/src/lib/compose';
import { toWareki } from '@/src/lib/dates';
import { requiredDocuments } from '@/src/lib/documents';
import { DOCUMENTS_NOTE, notarialPeople, signatureRows, WITNESS_NOTE } from '@/src/lib/print-content';
import { useCase } from '../case-context';
import { ClauseText } from './ClauseText';
import { PrintStatus, SignatureLines } from './PrintStatus';

/** 公正証書の文案・関係者一覧・必要書類 */
export function NotarialPrint({ composition }: { composition: Composition }) {
  const { body, heirs } = useCase();
  const people = notarialPeople(body, heirs);
  return (
    <div className="sheet">
      <div id="notarial-document" className="notarial-text">
        <PrintStatus composition={composition} />
        <h1>遺言公正証書（文案）</h1>
        <ClauseText clauses={composition.clauses.slice(0, -1)} />
        <div className="notarial-ending">
          <ClauseText clauses={composition.clauses.slice(-1)} />
          <SignatureLines rows={signatureRows(body, 'notarial')} />
        </div>
      </div>

      <h2 id="notarial-people" className="break-before-page">関係者一覧</h2>
      <table>
        <colgroup>{['34mm', '38mm', '32mm', undefined, '24mm'].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
        <thead><tr>{['区分', '氏名', '生年月日', '住所', '職業'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{people.map((person) => <tr key={person.key}><td>{person.roles}</td><td>{person.name}</td><td>{toWareki(person.birthDate)}</td><td>{person.address}</td><td>{person.occupation}</td></tr>)}</tbody>
      </table>

      <h2 id="notarial-documents">必要書類</h2>
      <p className="mb-1 text-[9.5pt]">{DOCUMENTS_NOTE}</p>
      <table>
        <colgroup><col style={{ width: '14mm' }} /><col /></colgroup>
        <thead><tr><th>確認</th><th>書類</th></tr></thead>
        <tbody>{requiredDocuments(body, heirs).map((label) => <tr key={label}><td style={{ textAlign: 'center' }}>□</td><td>{label}</td></tr>)}</tbody>
      </table>
      <div className="clause-lead">
        <h2>証人になれない人</h2>
        <p className="text-[9.5pt]">{WITNESS_NOTE}</p>
      </div>
    </div>
  );
}
