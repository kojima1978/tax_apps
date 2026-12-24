'use client';

import type { Composition } from '@/src/lib/compose';
import { summaryContent } from '@/src/lib/print-content';
import { useCase } from '../case-context';
import { FamilyDiagram } from '../FamilyDiagram';
import { ReserveTable } from '../ReserveTable';
import { PrintStatus } from './PrintStatus';
import { useFitToPage } from './use-fit-to-page';

/** 説明資料。中身に合わせて縮め、A4 1枚に収める */
export function SummaryPrint({ composition, onOverflow }: { composition: Composition; onOverflow: (overflow: boolean) => void }) {
  const { body, heirs, checks } = useCase();
  const { ref, style } = useFitToPage({ width: 178, height: 264, onOverflow, deps: [body, composition, checks] });
  const { rows, others, topics } = summaryContent(body, checks);
  return (
    <div ref={ref} className="sheet" style={style}>
      <PrintStatus composition={composition} />
      <h1>遺言内容の説明資料</h1>
      <p className="text-[12pt]">{body.testator.name || '氏名未入力'} 様</p>
      <h2>ご家族</h2>
      <div className="flex justify-center"><FamilyDiagram body={body} heirs={heirs} /></div>
      <p className="mt-1 text-[9pt]">太い枠は相続人、分数は法定相続分です。</p>
      <h2>誰に何を渡すか</h2>
      <table>
        <colgroup><col /><col style={{ width: '52mm' }} /><col style={{ width: '46mm' }} /></colgroup>
        <thead><tr><th>財産</th><th>受け取る人</th><th>先に亡くなっていたとき</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.key}><td>{row.what}</td><td>{row.who}</td><td>{row.next}</td></tr>)}
          {rows.length === 0 && <tr><td colSpan={3}>まだ決めていません</td></tr>}
        </tbody>
      </table>
      {others && <p className="mt-1">{others}</p>}
      <h2>遺留分（最低限の取り分）との関係</h2>
      <ReserveTable />
      {topics.length > 0 && <><h2>ご相談したいこと・専門家に確かめること</h2><ul className="ml-5 list-disc">{topics.map((title) => <li key={title}>{title}</li>)}</ul></>}
    </div>
  );
}
