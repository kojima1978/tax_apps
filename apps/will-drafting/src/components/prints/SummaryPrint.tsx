'use client';

import { useMemo } from 'react';
import type { Composition } from '@/src/lib/compose';
import { formatFraction } from '@/src/lib/fraction';
import { summaryContent } from '@/src/lib/print-content';
import { useCase } from '../case-context';
import { FAMILY_PRINT_LIMITS, familyDiagramPanels, familyStatus } from '@/src/lib/family-tree';
import { FamilyDiagram, familyDiagramLegend } from '../FamilyDiagram';
import { ReserveTable } from '../ReserveTable';
import { PrintStatus } from './PrintStatus';
import { useFitToPage } from './use-fit-to-page';

/** 説明資料。読みやすい文字サイズを保って印刷する */
export function SummaryPrint({ composition, onOverflow }: { composition: Composition; onOverflow: (overflow: boolean) => void }) {
  const { body, heirs, checks } = useCase();
  const { ref, style } = useFitToPage({ width: 178, height: 264, minZoom: 0.95, onOverflow, deps: [body, composition, checks] });
  const { rows, conditions, others, topics } = summaryContent(body, checks);
  const panels = useMemo(() => familyDiagramPanels({ persons: body.persons }, FAMILY_PRINT_LIMITS.portrait), [body.persons]);
  const showFamilyTable = body.persons.length > 6 || body.persons.some((person) => person.kind !== 'relative' || person.name.length > 20);
  const shareOf = new Map(heirs.heirs.map((heir) => [heir.personId, formatFraction(heir.share)]));
  return (
    <div ref={ref} className="sheet" style={style}>
      <PrintStatus composition={composition} />
      <h1>遺言内容の説明資料</h1>
      <p className="text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      <h2>ご家族</h2>
      {panels.length > 1 && <p className="mb-1 text-[9pt]">枝ごとに分割して表示しています。同じ人が複数の図に登場します。</p>}
      {panels.map(({ tree }, index) => <div key={index} className="family-summary-panel">
        {panels.length > 1 && <h3 className="mb-1 text-[10pt] font-bold">相続関係図（{index + 1}/{panels.length}）</h3>}
        <div className="flex justify-center"><FamilyDiagram body={body} heirs={heirs} tree={tree} label={panels.length > 1 ? `相続関係図 ${index + 1}/${panels.length}` : '相続関係図'} /></div>
        <p className="mt-1 text-[9pt]">{familyDiagramLegend(body, heirs)}</p>
      </div>)}
      {showFamilyTable && <section style={body.persons.length <= 12 ? { breakInside: 'avoid' } : undefined}><h2>ご家族・関係者一覧</h2><table><thead><tr><th>氏名</th><th>続柄</th><th>親にあたる人</th><th>法定相続分</th></tr></thead><tbody>
        {body.persons.map((person) => {
          const status = familyStatus(person, body.persons).join('・');
          return <tr key={person.id}><td>{person.name || '氏名未入力'}{status && `（${status}）`}</td><td>{person.relationLabel}{heirs.heirs.find((heir) => heir.personId === person.id)?.representing && (person.dualQualification ? '（代襲含む）' : '（代襲）')}</td><td>{body.persons.find((parent) => parent.id === person.parentPersonId)?.name ?? '—'}</td><td>{shareOf.get(person.id) ?? '－'}</td></tr>;
        })}
      </tbody></table></section>}
      <h2>誰に何を渡すか</h2>
      <table>
        <colgroup><col /><col style={{ width: '52mm' }} /><col style={{ width: '46mm' }} /></colgroup>
        <thead><tr><th>財産</th><th>受け取る人</th><th>先に亡くなっていたとき</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.key}><td>{row.what}</td><td>{row.who}</td><td>{row.next}</td></tr>)}
          {rows.length === 0 && <tr><td colSpan={3}>まだ決めていません</td></tr>}
        </tbody>
      </table>
      {conditions.length > 0 && <><h2>代償金・負担などの条件</h2><table><thead><tr><th>財産</th><th>条件</th></tr></thead><tbody>{conditions.map((entry) => <tr key={entry.key}><td>{entry.what}</td><td>{entry.text}</td></tr>)}</tbody></table></>}
      {others && <p className="mt-1">{others}</p>}
      <section className="summary-reserve">
        <h2>遺留分（最低限の取り分）との関係</h2>
        <ReserveTable />
      </section>
      {topics.length > 0 && <><h2>ご相談したいこと・専門家に確かめること</h2><ul className="ml-5 list-disc">{topics.map((title) => <li key={title}>{title}</li>)}</ul></>}
    </div>
  );
}
