import { activeShares } from '@/src/lib/allocation';
import { resolveActor, type Composition } from '@/src/lib/compose';
import { toWareki } from '@/src/lib/dates';
import { requiredDocuments } from '@/src/lib/documents';
import { useCase } from '../case-context';
import { ClauseText } from './ClauseText';
import { PrintStatus, SignatureLines } from './PrintStatus';

/** 公正証書の文案・関係者一覧・必要書類 */
export function NotarialPrint({ composition }: { composition: Composition }) {
  const { body, heirs } = useCase();
  const { testator, provisions } = body;
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const receivers = new Set(body.dispositions.flatMap((item) => activeShares(item).map((share) => share.personId)));
  if (provisions.residence.enabled && provisions.residence.personId) receivers.add(provisions.residence.personId);
  const reserves = new Set(body.dispositions.flatMap((item) => activeShares(item).flatMap((share) => share.fallback.kind === 'persons' ? share.fallback.persons.map((entry) => entry.personId) : [])));
  const executorIds = [provisions.executor.primary?.personId, provisions.executor.next?.personId];
  const people = [
    { key: 'testator', roles: '遺言者', name: testator.name, birthDate: testator.birthDate, address: testator.address, occupation: testator.occupation },
    ...body.persons.flatMap((person) => {
      const roles = [
        heirIds.has(person.id) && '推定相続人', receivers.has(person.id) && '受け取る人', reserves.has(person.id) && '予備の受取人',
        executorIds[0] === person.id && '遺言執行者', executorIds[1] === person.id && '予備の遺言執行者', provisions.rites.personId === person.id && '祭祀の主宰者',
      ].filter(Boolean);
      return roles.length === 0 ? [] : [{ ...person, key: person.id, roles: roles.join('・'), name: `${person.name || '氏名未入力'}（${person.relationLabel}）` }];
    }),
    ...([['遺言執行者', provisions.executor.primary], ['予備の遺言執行者', provisions.executor.next]] as const).flatMap(([roles, actor]) =>
      actor && !actor.personId ? [{ ...resolveActor(body, actor), key: roles, roles }] : []),
  ];
  return (
    <div className="sheet">
      <PrintStatus composition={composition} />
      <h1>遺言公正証書（文案）</h1>
      <ClauseText clauses={composition.clauses} />
      <SignatureLines rows={[['日付', '令和　　年　　月　　日'], ['住所', testator.address], ['氏名', testator.name]]} />

      <h2 className="break-before-page">関係者一覧</h2>
      <table>
        <colgroup>{['34mm', '38mm', '32mm', undefined, '24mm'].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
        <thead><tr>{['区分', '氏名', '生年月日', '住所', '職業'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{people.map((person) => <tr key={person.key}><td>{person.roles}</td><td>{person.name}</td><td>{toWareki(person.birthDate)}</td><td>{person.address}</td><td>{person.occupation}</td></tr>)}</tbody>
      </table>

      <h2>必要書類</h2>
      <p className="mb-1 text-[9.5pt]">必要書類は公証役場によって違うことがあります。事前に公証役場へ確認してください。</p>
      <table>
        <colgroup><col style={{ width: '14mm' }} /><col /></colgroup>
        <thead><tr><th>確認</th><th>書類</th></tr></thead>
        <tbody>{requiredDocuments(body, heirs).map((label) => <tr key={label}><td style={{ textAlign: 'center' }}>□</td><td>{label}</td></tr>)}</tbody>
      </table>
      <div className="clause-lead">
        <h2>証人になれない人</h2>
        <p className="text-[9.5pt]">未成年者、推定相続人・受遺者とその配偶者・直系血族、公証人の配偶者・四親等内の親族・書記・使用人は、証人になれません（民法974条）。</p>
      </div>
    </div>
  );
}
