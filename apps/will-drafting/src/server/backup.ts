import type Database from 'better-sqlite3';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { CLAUSE_IDS, templateProblem, type ClauseId } from '@/src/lib/clause-templates';
import { PRINT_KINDS, type PrintKind, type PrintRecord } from '@/src/lib/prints';
import { insertCase, listCases, parseCaseBody, readCase } from './cases';
import { allVersions, insertVersion } from './clauses';
import { HttpError } from './http';
import { insertPrintRecord } from './print-records';

/** 全件の JSON の控えと復元。 */

const FORMAT = 'will-drafting-backup';
const KEEP_BEFORE_RESTORE = 10;

const text = z.string();
const backupSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(1),
  exportedAt: text,
  cases: z.array(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), createdAt: text, updatedAt: text, deletedAt: text.nullable(), body: z.unknown() })),
  clauses: z.array(z.object({ id: z.enum(CLAUSE_IDS as [ClauseId, ...ClauseId[]]), version: z.number().int().positive(), text, bookPage: text, confirmedBy: text, confirmedTitle: text, confirmedOn: text, createdAt: text })),
  printRecords: z.array(z.object({ id: text, caseId: text, kind: z.enum(PRINT_KINDS as [PrintKind, ...PrintKind[]]), printedAt: text, operatorName: text, snapshot: z.object({ clauses: z.array(z.unknown()) }).passthrough() })),
});

export const createBackup = (db: Database.Database) => db.transaction(() => ({
  format: FORMAT,
  version: 1,
  exportedAt: new Date().toISOString(),
  cases: [...listCases(db, false), ...listCases(db, true)].map((entry) => readCase(db, entry.id)),
  clauses: allVersions(db).map(({ condition: _condition, ...row }) => row),
  printRecords: (db.prepare('SELECT * FROM PrintRecord ORDER BY printedAt').all() as { snapshot: string }[]).map((row) => ({ ...row, snapshot: JSON.parse(row.snapshot) })),
}))();

/** 復元の前に、いまの DB を丸ごとファイルへ写す。新しい順に10個だけ残す */
function saveBeforeRestore(db: Database.Database): string {
  const folder = join(dirname(db.name), 'before-restore');
  mkdirSync(folder, { recursive: true });
  const name = `will-drafting-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`;
  db.prepare('VACUUM INTO ?').run(join(folder, name));
  const saved = readdirSync(folder).filter((file) => /^will-drafting-.+\.sqlite$/.test(file)).sort().reverse();
  saved.slice(KEEP_BEFORE_RESTORE).forEach((file) => rmSync(join(folder, file)));
  return name;
}

export function restoreBackup(db: Database.Database, input: unknown): { cases: number; savedAs: string } {
  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, 'このアプリの控えの形ではありません');
  const { clauses, printRecords } = parsed.data;
  // 1件でも壊れていたら、何も変えずに止める
  const cases = parsed.data.cases.map((record) => ({ ...record, body: parseCaseBody(record.body) }));
  if (clauses.some((row) => templateProblem(row.id, row.text) !== null)) throw new HttpError(400, '定型文の差し込みが正しくありません');
  if (CLAUSE_IDS.some((id) => !clauses.some((row) => row.id === id))) throw new HttpError(400, '定型文が足りません');
  const ids = new Set(cases.map((record) => record.id));
  if (ids.size !== cases.length || printRecords.some((record) => !ids.has(record.caseId))) throw new HttpError(400, '案件と印刷の控えのつながりが正しくありません');

  const savedAs = saveBeforeRestore(db);
  db.transaction(() => {
    db.exec('DELETE FROM PrintRecord; DELETE FROM WillCase; DELETE FROM ClauseTemplate;');
    cases.forEach((record) => insertCase(db, record));
    clauses.forEach((row) => insertVersion(db, row));
    printRecords.forEach((record) => insertPrintRecord(db, record as unknown as PrintRecord & { caseId: string }));
  }).immediate();
  return { cases: cases.length, savedAs };
}
