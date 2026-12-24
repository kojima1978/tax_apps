import type { Composition } from '@/src/lib/compose';
import { ClauseText } from './ClauseText';
import { PrintStatus, SignatureLines } from './PrintStatus';

const RULES = [
  '財産目録を除き、全文・日付・氏名を、遺言をする本人が手書きします。代筆やパソコンでは無効になります。',
  '日付は「令和○年○月○日」と書きます。「吉日」では無効になります。',
  '氏名の後に押印します。',
  '書き間違えたときは、新しい用紙に書き直すことをお勧めします（訂正には決まった方式があります）。',
  '夫婦であっても、2人以上が同じ書面で遺言をすることはできません。',
  '財産目録を印刷して添えるときは、目録のすべてのページに本人が署名し、押印します。',
];

/** 自筆証書の下書き。書き写すためのお手本 */
export function HolographPrint({ composition }: { composition: Composition }) {
  return (
    <div className="sheet">
      <PrintStatus composition={composition} />
      <div className="draft-note">
        <p className="mb-1 text-[13pt] font-bold">下書き ── この紙に署名・押印しても、遺言書にはなりません</p>
        <ul className="ml-5 list-disc">{RULES.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      </div>
      <h1>遺言書</h1>
      <ClauseText clauses={composition.clauses} />
      <SignatureLines rows={[['日付', '令和　　年　　月　　日'], ['住所', ''], ['氏名', '']]} />
    </div>
  );
}
