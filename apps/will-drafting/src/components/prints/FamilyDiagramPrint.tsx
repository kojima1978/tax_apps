import { toWareki } from '@/src/lib/dates';
import type { FamilyDiagramPanel } from '@/src/lib/family-tree';
import { FamilyDiagram, familyDiagramLegend } from '../FamilyDiagram';
import { useCase } from '../case-context';

/** 家族関係から直接印刷する、A4横の相続関係図。 */
export function FamilyDiagramPrint({ panels }: { panels: FamilyDiagramPanel[] }) {
  const { body, heirs, today } = useCase();
  const longNames = [body.testator.name, ...body.persons.filter((person) => person.kind === 'relative').map((person) => person.name)].filter((name) => name.length > 20);
  return <div className="sheet family-diagram-sheet">
    {panels.map(({ tree }, index) => <section key={index} className="family-diagram-print-page">
      <p className="flex justify-between text-[9pt]"><span>作成日 {toWareki(today)}</span><span>検討資料</span></p>
      <h1>相続関係図{panels.length > 1 ? `（${index + 1}/${panels.length}）` : ''}</h1>
      <p className="mb-2">{body.testator.name || '氏名未入力'} 様</p>
      {panels.length > 1 && <p className="mb-1 text-[9pt]">枝ごとに分割して表示しています。夫婦や親など、同じ人が別のページにも登場します。</p>}
      <div className="flex justify-center"><FamilyDiagram body={body} heirs={heirs} tree={tree} label={`相続関係図 ${index + 1}/${panels.length}`} /></div>
      <p className="mt-2 text-[9pt]">{familyDiagramLegend(body, heirs)}</p>
    </section>)}
    {longNames.length > 0 && <section className="family-long-names"><h2>図で省略した氏名</h2><ul className="ml-5 list-disc">{longNames.map((name, index) => <li key={index}>{name}</li>)}</ul></section>}
  </div>;
}
