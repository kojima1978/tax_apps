import { CHECK_SHEET_GUIDE, CHECK_SHEET_TITLE, checkSheet, checkSheetTables } from '@/src/lib/check-sheet';
import { useCase } from '../case-context';

/** お客様と書類を見ながら確かめる紙。A4 縦 */
export function CheckSheetPrint() {
  const { body, heirs, checks } = useCase();
  return (
    <div className="sheet check-sheet">
      <h1>{CHECK_SHEET_TITLE}</h1>
      <p className="flex justify-between text-[12pt]"><span>{body.testator.name || '氏名未入力'} 様</span><span className="text-[10pt]">確認した日　　　　年　　月　　日</span></p>
      <p className="mt-1 text-[9.5pt]">{CHECK_SHEET_GUIDE}</p>
      {checkSheetTables(checkSheet(body, heirs, checks)).map((table) => (
        <section key={table.key}>
          <h2>{table.title}</h2>
          <table>
            <colgroup>{table.widths.map((width, index) => <col key={index} style={{ width: `${width}mm` }} />)}</colgroup>
            <thead><tr>{table.head.map((label) => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{table.rows.map((row, index) => row.length === 1
              ? <tr key={index} className="break-after-avoid"><th scope="rowgroup" colSpan={table.widths.length}>{row[0]}</th></tr>
              : <tr key={index}>{row.map((text, column) => <td key={column} className={`whitespace-pre-line ${column === table.amount ? 'num' : text === '□' ? 'text-center' : ''}`}>{text}</td>)}</tr>)}</tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
