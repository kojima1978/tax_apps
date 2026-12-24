import { Fragment } from 'react';
import { toWareki } from '@/src/lib/dates';
import { NOT_A_WILL } from '@/src/lib/print-content';
import { WORKSHEET_TITLE, WORKSHEET_WIDTHS, type Worksheet } from '@/src/lib/worksheet';
import { useCase } from '../case-context';

const Options = ({ items }: { items: string[] }) => <div className="flex flex-wrap gap-x-[5mm] gap-y-[1mm]">{items.map((item) => <span key={item} className="whitespace-pre-line">{item}</span>)}</div>;

/** 相談シート。A4 横。財産が多ければ、見出しを繰り返して次のページへ続く */
export function WorksheetPrint({ sheet }: { sheet: Worksheet }) {
  const { body, today } = useCase();
  return (
    <div className="sheet worksheet-sheet">
      <p className="flex justify-between text-[9pt]"><span>作成日 {toWareki(today)}</span><span>{NOT_A_WILL}</span></p>
      <h1>{WORKSHEET_TITLE}</h1>
      <p className="text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      <p className="mb-2 text-[9.5pt]">{sheet.guide}</p>
      <table>
        <colgroup>{WORKSHEET_WIDTHS.map((width, index) => <col key={index} style={{ width: `${width}mm` }} />)}</colgroup>
        <thead><tr><th>番号</th><th>財産</th><th>評価額</th><th>だれに・どれだけ</th><th>どのように</th></tr></thead>
        <tbody>{sheet.rows.map((row) => (
          <Fragment key={row.key}>
            {row.group && <tr className="break-after-avoid"><th scope="rowgroup" colSpan={5}>{row.group}</th></tr>}
            <tr><td>{row.number}</td><td className="whitespace-pre-line">{row.what}</td><td className="num">{row.value}</td><td>{row.who.map((line) => <div key={line}>{line}</div>)}</td><td>{row.how.map((line) => <div key={line}>{line}</div>)}</td></tr>
          </Fragment>
        ))}</tbody>
      </table>
      {sheet.totals.length > 0 && <div className="break-inside-avoid">
        <h2>お一人ごとの合計（目安）</h2>
        <table>
          <thead><tr><th>受け取る人</th><th>受け取る額</th><th>全体に占める割合</th><th>遺留分に足りない額</th></tr></thead>
          <tbody>{sheet.totals.map((row) => <tr key={row.label}><td>{row.label}</td><td className="num">{row.amount}</td><td className="num">{row.percent}</td><td className="num">{row.shortage}</td></tr>)}</tbody>
        </table>
        <ul className="mt-1 ml-[1.2em] list-disc text-[9pt]">{sheet.notes.map((note) => <li key={note}>{note}</li>)}</ul>
      </div>}
      <div className="break-inside-avoid">
        <h2>あわせて決めておくこと</h2>
        <table><tbody>{sheet.others.map((row) => <tr key={row.label}><th scope="row" className="whitespace-pre-line" style={{ width: '80mm' }}>{row.label}</th><td style={{ height: row.options.length === 0 ? '22mm' : '10mm' }}><Options items={row.options} /></td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
