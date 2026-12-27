import { toWareki } from '@/src/lib/dates';
import { NOT_A_WILL } from '@/src/lib/print-content';
import type { ProposalTable, ProposalTableRow } from '@/src/lib/proposals';
import { useCase } from '../case-context';
import { ProposalAssetTable } from '../ProposalAssetTable';

export const PROPOSAL_TITLE = '遺言による分け方のご提案';

export function ComparisonTable({ titles, rows, financial = false, printing = false }: { titles: string[]; rows: ProposalTableRow[]; financial?: boolean; printing?: boolean }) {
  return (
    <table className={printing ? "proposal-comparison-table" : "grid-table proposal-comparison-table"}>
      <colgroup><col style={{ width: financial ? '49mm' : '34mm' }} />{titles.map((title) => <col key={title} />)}</colgroup>
      <thead><tr><th aria-label="項目" />{titles.map((title) => <th key={title} scope="col" className="proposal-title">{title}</th>)}</tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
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
  );
}

/** お客様に見せる比較表。A4横で、文字の大きさを保って印刷する */
export function ProposalPrint({ table }: { table: ProposalTable }) {
  const { body, today } = useCase();
  const split = table.rows.findIndex((row) => row.label === '金額の前提');
  const overview = split < 0 ? table.rows : table.rows.slice(0, split);
  const amounts = split < 0 ? [] : table.rows.slice(split);
  return (
    <div className="sheet proposal-sheet">
      <p className="flex justify-between text-[9pt]"><span>作成日 {toWareki(today)}</span><span>{NOT_A_WILL}</span></p>
      <h1>{PROPOSAL_TITLE}</h1>
      <p className="mb-2 text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      {table.assets.groups.length > 0 && <section className="proposal-asset-print">
        <h2>財産ごとの受取人・割合の比較</h2>
        <ProposalAssetTable titles={table.titles} assets={table.assets} printing />
      </section>}
      <section className={table.assets.groups.length > 0 ? 'proposal-next-page' : ''}>
        <h2>各案の特徴</h2>
        <ComparisonTable titles={table.titles} rows={overview} printing />
      </section>
      <ul className="mt-2 ml-[1.2em] list-disc text-[9.5pt]">{table.notes.map((note) => <li key={note}>{note}</li>)}</ul>
      {amounts.length > 0 && <section className={amounts.filter((row) => row.kind === 'amount').length >= 5 && table.titles.length >= 3 ? 'proposal-financial proposal-next-page' : 'proposal-financial'}>
        <h2>お一人ごとの金額・遺留分の比較</h2>
        <ComparisonTable titles={table.titles} rows={amounts} financial printing />
      </section>}
    </div>
  );
}
