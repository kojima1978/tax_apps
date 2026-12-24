import type Database from 'better-sqlite3';
import { z } from 'zod';
import { CLAUSE_DEFS, CLAUSE_IDS, templateProblem, type ClauseId, type ClauseTemplate } from '@/src/lib/clause-templates';
import { isRealDate } from '@/src/lib/dates';
import { HttpError } from './http';

/** 定型文。版は足すだけで、書き換えも削除もしない（確認の記録も新しい版にする）。 */

const versionSchema = z.object({
  text: z.string().max(2000),
  bookPage: z.string().max(100),
  confirmedBy: z.string().max(100),
  confirmedTitle: z.string().max(100),
  confirmedOn: z.string().refine((value) => value === '' || isRealDate(value)),
  expectedVersion: z.number().int(),
});
export type ClauseVersionInput = z.infer<typeof versionSchema>;

const withCondition = (row: Omit<ClauseTemplate, 'condition'>): ClauseTemplate => ({ ...row, condition: CLAUSE_DEFS.find((def) => def.id === row.id)?.condition ?? '' });

/** すべての版（新しい順） */
export const allVersions = (db: Database.Database): ClauseTemplate[] =>
  (db.prepare('SELECT * FROM ClauseTemplate ORDER BY id, version DESC').all() as ClauseTemplate[]).map(withCondition);

/** いま使う版だけ。並びは条の順 */
export function currentTemplates(db: Database.Database): ClauseTemplate[] {
  const versions = allVersions(db);
  return CLAUSE_IDS.flatMap((id) => versions.find((entry) => entry.id === id) ?? []);
}

export function addVersion(db: Database.Database, id: string, input: unknown): ClauseTemplate {
  if (!(CLAUSE_IDS as string[]).includes(id)) throw new HttpError(404, '定型文が見つかりません');
  const parsed = versionSchema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, '入力の形が正しくありません');
  const { expectedVersion, ...values } = parsed.data;
  const problem = templateProblem(id as ClauseId, values.text);
  if (problem) throw new HttpError(400, problem);
  const confirmation = [values.confirmedBy, values.confirmedTitle, values.confirmedOn].filter((value) => value.trim() !== '');
  if (confirmation.length !== 0 && confirmation.length !== 3) throw new HttpError(400, '確認した人・資格・確認日は、3つとも入れてください');
  return db.transaction((): ClauseTemplate => {
    const latest = (db.prepare('SELECT MAX(version) AS version FROM ClauseTemplate WHERE id = ?').get(id) as { version: number }).version;
    if (latest !== expectedVersion) throw new HttpError(409, 'ほかの画面で新しい版が作られています', 'conflict');
    const row = { id, version: latest + 1, ...values, createdAt: new Date().toISOString() };
    insertVersion(db, row);
    return withCondition(row);
  }).immediate();
}

export function insertVersion(db: Database.Database, row: Omit<ClauseTemplate, 'condition'>): void {
  db.prepare(`INSERT INTO ClauseTemplate (id, version, text, bookPage, confirmedBy, confirmedTitle, confirmedOn, createdAt)
    VALUES (@id, @version, @text, @bookPage, @confirmedBy, @confirmedTitle, @confirmedOn, @createdAt)`).run(row);
}
