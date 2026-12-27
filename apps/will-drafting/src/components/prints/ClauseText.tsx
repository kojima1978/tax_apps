import type { ComposedClause } from '@/src/lib/compose';

type Printed = Pick<ComposedClause, 'number' | 'text' | 'items'>;

/** 条の並び。画面の見本・印刷・控えの閲覧で同じものを使う */
export function ClauseText({ clauses }: { clauses: Printed[] }) {
  return clauses.map((clause, index) => (
    <div key={index} className="printed-clause mb-3">
      <div className={clause.items.length > 0 ? "clause-lead clause-lead-with-items" : "clause-lead"}>
        {clause.number !== null && <p>第{clause.number}条</p>}
        <p className="whitespace-pre-wrap">{clause.text}</p>
      </div>
      {clause.items.map((lines, position) => (
        <div key={position} className="clause-lead ml-[2em] mt-1">
          {lines.map((line, row) => <p key={row} className="whitespace-pre-wrap">{row === 0 && clause.items.length > 1 ? `${position + 1}　` : clause.items.length > 1 ? '　　' : ''}{line}</p>)}
        </div>
      ))}
    </div>
  ));
}
