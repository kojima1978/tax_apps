import Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initSchema } from './db.js';
import { migrateOfficeSchema } from './officeSchema.js';

const MIGRATION = 'office-data-from-inheritance-tax-docs-v1';
const SEED = 'financial-institution-candidates-v1';
const TABLES = {
  financial_institutions: ['id', 'name_key', 'version', 'details_json', 'updated_at'],
  financial_procedure_pdfs: ['id', 'institution_id', 'procedure_type', 'filename', 'content'],
  improvement_requests: ['id', 'app', 'title', 'description', 'reporter', 'status', 'response', 'version', 'created_at', 'updated_at'],
  improvement_images: ['id', 'request_id', 'mime_type', 'content'],
} as const;
const AUDIT_COLUMNS = 'target_type, target_id, target_name, action, actor, before_json, after_json, created_at';

/** Run after the legacy screens are disabled and before the new app starts seeding. */
export function importOfficeData(source: Database.Database, target: Database.Database) {
  const hasMigration = target.prepare('SELECT 1 FROM app_migrations WHERE name = ?');
  return source.transaction(() => target.transaction(() => {
    if (hasMigration.get(MIGRATION)) return { alreadyImported: true };
    const counts: Record<string, number> = {};
    for (const [table, columns] of Object.entries(TABLES)) {
      if (target.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()) {
        throw new Error(`移行先の ${table} に既存のデータがあります。`);
      }
      const names = columns.join(', ');
      const insert = target.prepare(`INSERT INTO ${table} (${names}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`);
      const read = target.prepare(`SELECT ${names} FROM ${table} WHERE id = ?`);
      let count = 0;
      for (const row of source.prepare(`SELECT ${names} FROM ${table} ORDER BY id`).iterate() as Iterable<{ id: number }>) {
        insert.run(row);
        if (!isDeepStrictEqual(read.get(row.id), row)) throw new Error(`${table} の照合に失敗しました。`);
        count++;
      }
      counts[table] = count;
    }
    const insertAudit = target.prepare(`INSERT INTO audit_logs (${AUDIT_COLUMNS}) VALUES
      (@target_type, @target_id, @target_name, @action, @actor, @before_json, @after_json, @created_at)`);
    let auditCount = 0;
    for (const row of source.prepare(`SELECT ${AUDIT_COLUMNS} FROM audit_logs WHERE target_type = 'financial_institution' ORDER BY id`).iterate() as Iterable<object>) {
      insertAudit.run(row);
      auditCount++;
    }
    counts.financialInstitutionAudits = auditCount;
    const mark = target.prepare('INSERT OR IGNORE INTO app_migrations (name) VALUES (?)');
    if (source.prepare('SELECT 1 FROM app_migrations WHERE name = ?').get(SEED)) mark.run(SEED);
    mark.run(MIGRATION);
    return counts;
  }).immediate())();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sourcePath = process.argv[2];
  if (!sourcePath || !process.env.DATABASE_PATH) throw new Error('移行元DBと DATABASE_PATH を指定してください。');
  if (resolve(sourcePath) === resolve(process.env.DATABASE_PATH)) throw new Error('移行元と移行先が同じです。');
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
  const target = new Database(process.env.DATABASE_PATH);
  try {
    target.pragma('foreign_keys = ON');
    target.pragma('busy_timeout = 5000');
    initSchema(target);
    const counts = importOfficeData(source, target);
    migrateOfficeSchema(target);
    console.log(JSON.stringify(counts));
  } finally { source.close(); target.close(); }
}
