import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { emptyProcedure, PROCEDURE_TYPES, type InstitutionInput } from '../src/constants/financialProcedures.js';

export const OFFICE_SCHEMA_MIGRATION = 'office-relations-and-uuids-v1';

export function migrateOfficeSchema(db: Database.Database): void {
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM app_migrations WHERE name = ?').get(OFFICE_SCHEMA_MIGRATION)) return;
    db.exec(`
      CREATE TABLE financial_institutions_next (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL UNIQUE,
        name_key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        aliases TEXT NOT NULL DEFAULT '',
        region TEXT NOT NULL,
        kind TEXT NOT NULL,
        website TEXT NOT NULL DEFAULT '',
        name_checked_on TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE financial_procedures (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL UNIQUE,
        institution_id INTEGER NOT NULL REFERENCES financial_institutions_next(id),
        procedure_type TEXT NOT NULL CHECK (procedure_type IN ('balance', 'transactions', 'transfer', 'closure')),
        documents TEXT NOT NULL DEFAULT '',
        submission TEXT NOT NULL DEFAULT '',
        fees TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        form_url TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL DEFAULT '',
        contact TEXT NOT NULL DEFAULT '',
        checked_on TEXT NOT NULL DEFAULT '',
        UNIQUE(institution_id, procedure_type)
      );
      CREATE TABLE financial_procedure_pdfs_next (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        procedure_id INTEGER NOT NULL REFERENCES financial_procedures(id),
        filename TEXT NOT NULL,
        content BLOB NOT NULL
      );
    `);
    type LegacyInstitution = { id: number; name_key: string; details_json: string; version: number; updated_at: string };
    const oldInstitutions = db.prepare('SELECT * FROM financial_institutions ORDER BY id').all() as LegacyInstitution[];
    const insertInstitution = db.prepare(`
      INSERT INTO financial_institutions_next (id, uuid, name_key, name, aliases, region, kind, website, name_checked_on, version, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertProcedure = db.prepare(`
      INSERT INTO financial_procedures (uuid, institution_id, procedure_type, documents, submission, fees, notes, form_url, source_url, contact, checked_on)
      VALUES (@uuid, @institutionId, @type, @documents, @submission, @fees, @notes, @formUrl, @sourceUrl, @contact, @checkedOn)
    `);
    for (const row of oldInstitutions) {
      const details = JSON.parse(row.details_json) as InstitutionInput;
      insertInstitution.run(row.id, randomUUID(), row.name_key, details.name, details.aliases, details.region, details.kind, details.website, details.nameCheckedOn, row.version, row.updated_at);
      for (const { id: type } of PROCEDURE_TYPES) {
        insertProcedure.run({ ...emptyProcedure(), ...details.procedures[type], uuid: randomUUID(), institutionId: row.id, type });
      }
    }
    const pdfCount = db.prepare('SELECT COUNT(*) FROM financial_procedure_pdfs').pluck().get();
    const copied = db.prepare(`
      INSERT INTO financial_procedure_pdfs_next (id, procedure_id, filename, content)
      SELECT pdf.id, procedure.id, pdf.filename, pdf.content
      FROM financial_procedure_pdfs AS pdf
      JOIN financial_procedures AS procedure
        ON procedure.institution_id = pdf.institution_id AND procedure.procedure_type = pdf.procedure_type
    `).run();
    if (copied.changes !== pdfCount) throw new Error('金融機関の旧PDFに紐づけ先がないため、移行を中止しました。');
    db.exec(`
      DROP TABLE financial_procedure_pdfs;
      DROP TABLE financial_institutions;
      ALTER TABLE financial_institutions_next RENAME TO financial_institutions;
      ALTER TABLE financial_procedure_pdfs_next RENAME TO financial_procedure_pdfs;
      CREATE INDEX idx_financial_pdfs_procedure ON financial_procedure_pdfs(procedure_id);
      ALTER TABLE improvement_requests ADD COLUMN uuid TEXT NOT NULL DEFAULT '';
      ALTER TABLE improvement_requests ADD COLUMN reporter_id INTEGER;
      ALTER TABLE improvement_images ADD COLUMN removed_at TEXT;
      CREATE TABLE improvement_request_history (
        id INTEGER PRIMARY KEY,
        request_id INTEGER NOT NULL REFERENCES improvement_requests(id),
        version INTEGER NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('baseline', 'create', 'update')),
        operator_id INTEGER,
        operator_name TEXT NOT NULL DEFAULT '',
        before_json TEXT,
        after_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(request_id, version)
      );
    `);
    type LegacyRequest = { id: number; version: number; title: string; description: string; status: string; response: string };
    const setUuid = db.prepare('UPDATE improvement_requests SET uuid = ? WHERE id = ?');
    const readImages = db.prepare('SELECT id FROM improvement_images WHERE request_id = ? ORDER BY id').pluck();
    const baseline = db.prepare("INSERT INTO improvement_request_history (request_id, version, action, after_json) VALUES (?, ?, 'baseline', ?)");
    for (const row of db.prepare('SELECT id, version, title, description, status, response FROM improvement_requests').all() as LegacyRequest[]) {
      setUuid.run(randomUUID(), row.id);
      const { id, version, ...snapshot } = row;
      baseline.run(id, version, JSON.stringify({ ...snapshot, images: readImages.all(id) }));
    }
    db.exec('CREATE UNIQUE INDEX idx_improvement_requests_uuid ON improvement_requests(uuid)');
    db.prepare('INSERT INTO app_migrations (name) VALUES (?)').run(OFFICE_SCHEMA_MIGRATION);
  }).immediate();
}
