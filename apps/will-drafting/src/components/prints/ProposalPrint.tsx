import { toWareki } from '@/src/lib/dates';
import { NOT_A_WILL } from '@/src/lib/print-content';
import type { ProposalTable } from '@/src/lib/proposals';
import { useCase } from '../case-context';
import { useFitToPage } from './use-fit-to-page';

export const PROPOSAL_TITLE = '遺言による分け方のご提案';

/** お客様に見せる比較表。A4 横1枚 */
export function ProposalPrint({ table, onOverflow }: { table: ProposalTable; onOverflow: (overflow: boolean) => void }) {
  const { body, today } = useCase();
  const { ref, style } = useFitToPage({ width: 273, height: 183, onOverflow, deps: [table] });
  return (
    <div ref={ref} className="sheet proposal-sheet" style={style}>
      <p className="flex justify-between text-[9pt]"><span>作成日 {toWareki(today)}</span><span>{NOT_A_WILL}</span></p>
      <h1>{PROPOSAL_TITLE}</h1>
      <p className="mb-2 text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      <table>
        <colgroup><col style={{ width: '34mm' }} />{table.titles.map((title) => <col key={title} />)}</colgroup>
        <thead><tr><th aria-label="項目" />{table.titles.map((title) => <th key={title} scope="col" className="proposal-title">{title}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{row.label}</th>
              {row.cells.map((lines, column) => (
                <td key={column} className={row.kind === 'amount' ? 'proposal-amount' : ''}>
                  {row.kind === 'bullet' ? <ul className="ml-[1.2em] list-disc">{lines.map((line) => <li key={line}>{line}</li>)}</ul> : lines.map((line) => <p key={line}>{line}</p>)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-2 ml-[1.2em] list-disc text-[9.5pt]">{table.notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </div>
  );
}
