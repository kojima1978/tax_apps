import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { buildChecks } from '@/src/lib/checks';
import { composeWill } from '@/src/lib/compose';
import { floorYen, formatFraction } from '@/src/lib/fraction';
import { determineHeirs } from '@/src/lib/heirs';
import { PRINT_KINDS, PRINTS, type PrintKind, type PrintRecord, type PrintRecordSummary, type PrintSnapshot } from '@/src/lib/prints';
import { computeReserve } from '@/src/lib/reserve';
import { jstToday } from '@/src/shared/staff-retirement/retirement';
import { readCase } from './cases';
import { currentTemplates } from './clauses';
import { HttpError } from './http';

const inputSchema = z.object({ kind: z.enum(PRINT_KINDS as [PrintKind, ...PrintKind[]]), output: z.enum(['print', 'word']).default('print'), expectedUpdatedAt: z.string() });

/** 控えは、保存済みの案件からサーバーで作り直す（画面から送られた計算結果は信じない） */
export const addPrintRecord = (db: Database.Database, caseId: string, input: unknown, operatorName: string): PrintRecordSummary => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, '入力の形が正しくありません');
  const { kind, output, expectedUpdatedAt } = parsed.data;
  return db.transaction((): PrintRecordSummary => {
    const record = readCase(db, caseId);
    if (record.updatedAt !== expectedUpdatedAt) throw new HttpError(409, 'ほかの画面で保存されています', 'conflict');
    const { body } = record;
    const templates = currentTemplates(db);
    const today = jstToday();
    const heirs = determineHeirs(body);
    const reserve = computeReserve(body, heirs, today);
    const composition = composeWill(body, templates, PRINTS[kind].style);
    const name = (id: string) => body.persons.find((person) => person.id === id)?.name ?? '';
    const snapshot: PrintSnapshot = {
      output,
      caseUpdatedAt: record.updatedAt,
      clauses: composition.clauses.map(({ number, section, text, items, overridden }) => ({ number, section, text, items, overridden })),
      templates: composition.usedTemplates,
      checks: buildChecks({ body, heirs, reserve, templates, today }).map(({ level, title, detail }) => ({ level, title, detail })),
      heirs: heirs.heirs.map((heir) => ({ name: name(heir.personId), share: formatFraction(heir.share), reserve: formatFraction(heir.reserve) })),
      reserve: {
        blockers: reserve.blockers,
        rows: reserve.rows.map((row) => ({ name: name(row.personId), reserveAmount: floorYen(row.reserveAmount), received: floorYen(row.received), shortage: floorYen(row.shortage) })),
      },
      body,
    };
    const summary: PrintRecordSummary = { id: randomUUID(), kind, output, printedAt: new Date().toISOString(), operatorName };
    insertPrintRecord(db, { ...summary, caseId, snapshot });
    return summary;
  }).immediate();
};

export const insertPrintRecord = (db: Database.Database, record: PrintRecord & { caseId: string }): void => {
  db.prepare('INSERT INTO PrintRecord (id, caseId, kind, printedAt, operatorName, snapshot) VALUES (?, ?, ?, ?, ?, ?)')
    .run(record.id, record.caseId, record.kind, record.printedAt, record.operatorName, JSON.stringify(record.snapshot));
};

export const listPrintRecords = (db: Database.Database, caseId: string): PrintRecordSummary[] =>
  db.prepare("SELECT id, kind, COALESCE(json_extract(snapshot, '$.output'), 'print') AS output, printedAt, operatorName FROM PrintRecord WHERE caseId = ? ORDER BY printedAt DESC").all(caseId) as PrintRecordSummary[];

export function readPrintRecord(db: Database.Database, caseId: string, id: string): PrintRecord {
  const row = db.prepare('SELECT id, kind, printedAt, operatorName, snapshot FROM PrintRecord WHERE caseId = ? AND id = ?').get(caseId, id) as (Omit<PrintRecordSummary, 'output'> & { snapshot: string }) | undefined;
  if (!row) throw new HttpError(404, '印刷の控えが見つかりません');
  const snapshot = JSON.parse(row.snapshot) as PrintSnapshot;
  return { ...row, output: snapshot.output ?? 'print', snapshot };
}
