import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { migrateOfficeSchema } from './officeSchema.js';

const DB_PATH = process.env.DATABASE_PATH ?? path.resolve('data', 'power-of-attorney.sqlite');

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  try {
    initSchema(db);
    migrateOfficeSchema(db);
    db.exec(`
      CREATE TABLE IF NOT EXISTS financial_procedure_example_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        procedure_id INTEGER NOT NULL REFERENCES financial_procedures(id),
        url TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1,
        UNIQUE(procedure_id, url)
      );
    `);
    db.transaction(() => {
      const linkColumns = db!.pragma('table_info(financial_procedure_example_links)') as { name: string }[];
      if (!linkColumns.some(({ name }) => name === 'display_name')) {
        db!.exec("ALTER TABLE financial_procedure_example_links ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
      }
      if (!linkColumns.some(({ name }) => name === 'version')) {
        db!.exec('ALTER TABLE financial_procedure_example_links ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
      }
      db!.exec(`
        CREATE TABLE IF NOT EXISTS financial_procedure_document_links (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          procedure_id INTEGER NOT NULL REFERENCES financial_procedures(id),
          url TEXT NOT NULL,
          display_name TEXT NOT NULL DEFAULT '',
          version INTEGER NOT NULL DEFAULT 1,
          UNIQUE(procedure_id, url)
        );
        INSERT OR IGNORE INTO financial_procedure_document_links (procedure_id, url)
          SELECT id, trim(form_url) FROM financial_procedures WHERE trim(form_url) <> '';
        UPDATE financial_procedures SET form_url = '' WHERE form_url <> '';
      `);
      const columns = db!.pragma('table_info(financial_procedure_pdfs)') as { name: string }[];
      if (!columns.some(({ name }) => name === 'category')) {
        db!.exec("ALTER TABLE financial_procedure_pdfs ADD COLUMN category TEXT NOT NULL DEFAULT 'document' CHECK (category IN ('document', 'example'))");
        db!.exec("ALTER TABLE financial_procedure_pdfs ADD COLUMN mime_type TEXT NOT NULL DEFAULT 'application/pdf'");
      }
      if (!columns.some(({ name }) => name === 'display_name')) {
        db!.exec("ALTER TABLE financial_procedure_pdfs ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
      }
      if (!columns.some(({ name }) => name === 'version')) {
        db!.exec('ALTER TABLE financial_procedure_pdfs ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
      }
      for (const table of ['financial_procedure_pdfs', 'financial_procedure_document_links', 'financial_procedure_example_links']) {
        const fields = db!.pragma(`table_info(${table})`) as { name: string }[];
        if (!fields.some(({ name }) => name === 'sort_order')) {
          db!.exec(`ALTER TABLE ${table} ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0`);
        }
      }
    }).immediate();
  } catch (error) {
    db.close();
    db = null;
    throw error;
  }
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

// health 用: DB を開いて読めることに加え、DB ファイルとそのフォルダに書けるかを見る
// （DB には何も書かない）。SELECT 1 だけでは「ファイルだけ書けない」状態を
// 見落とす ── 開くのも読むのも書き込みロックも通り、実際に書いたときに初めて
// SQLITE_READONLY になる（実測）。リストアで所有者がずれた 2026-10-14 の件では
// フォルダごと書けず、healthcheck は通ったまま DB だけ開けなかった。
// 戻り値: 問題が無ければ null、あればエラーコード。
export function checkDbHealth(): string | null {
  try {
    getDb().prepare('SELECT 1').get();
    fs.accessSync(DB_PATH, fs.constants.W_OK);
    fs.accessSync(path.dirname(DB_PATH), fs.constants.W_OK);
    return null;
  } catch (err) {
    return (err as { code?: string }).code ?? 'error';
  }
}

export function initSchema(d: Database.Database): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS financial_institutions (
      id           INTEGER PRIMARY KEY,
      name_key     TEXT NOT NULL UNIQUE,
      version      INTEGER NOT NULL DEFAULT 1,
      details_json TEXT NOT NULL,
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS financial_procedure_pdfs (
      id             INTEGER PRIMARY KEY,
      institution_id INTEGER NOT NULL REFERENCES financial_institutions(id),
      procedure_type TEXT NOT NULL,
      filename       TEXT NOT NULL,
      content        BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS improvement_requests (
      id          INTEGER PRIMARY KEY,
      app         TEXT NOT NULL,
      title       TEXT NOT NULL,
      description TEXT NOT NULL,
      reporter    TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT '未対応',
      response    TEXT NOT NULL DEFAULT '',
      version     INTEGER NOT NULL DEFAULT 1,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS improvement_images (
      id           INTEGER PRIMARY KEY,
      request_id   INTEGER NOT NULL REFERENCES improvement_requests(id),
      mime_type    TEXT NOT NULL,
      content      BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_improvement_images_request ON improvement_images(request_id);
    CREATE TABLE IF NOT EXISTS improvement_links (
      request_id INTEGER NOT NULL REFERENCES improvement_requests(id),
      position INTEGER NOT NULL,
      url TEXT NOT NULL,
      PRIMARY KEY (request_id, position),
      UNIQUE (request_id, url)
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      target_type  TEXT NOT NULL,
      target_id    TEXT NOT NULL,
      target_name  TEXT NOT NULL,
      action       TEXT NOT NULL,
      actor        TEXT NOT NULL DEFAULT 'ローカル利用者',
      before_json  TEXT,
      after_json   TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, target_id, id DESC);
    -- 委任状の委任事項マスタ。全社共通の1行だけ（id = 1）。version は楽観ロック用
    CREATE TABLE IF NOT EXISTS poa_matter_master (
      id           INTEGER PRIMARY KEY CHECK (id = 1),
      payload_json TEXT NOT NULL,
      version      INTEGER NOT NULL DEFAULT 1,
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- 委任状の委任者。相続税案件管理とは同期しない（あちらの厳格な運用に委任状の作成を縛らせない）。
    -- birth_date は和暦に直した文字列（空なら手書き欄）。deleted_at はゴミ箱
    CREATE TABLE IF NOT EXISTS poa_principals (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      kind           TEXT NOT NULL DEFAULT 'individual' CHECK (kind IN ('individual', 'corporate')),
      name           TEXT NOT NULL,
      name_kana      TEXT NOT NULL DEFAULT '',
      address        TEXT NOT NULL DEFAULT '',
      birth_date     TEXT NOT NULL DEFAULT '',
      representative TEXT NOT NULL DEFAULT '',
      memo           TEXT NOT NULL DEFAULT '',
      version        INTEGER NOT NULL DEFAULT 1,
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at     TEXT
    );
    -- 委任状の被相続人。相続人（委任者）とは多対多 ── 二次相続では同じ子が父と母の両方の相続人になり、
    -- 相続人がのちに本人の手続きの委任者にもなるため、委任者の側に被相続人を1つだけ持たせない。
    -- birth_date は和暦に直した文字列（空なら手書き欄）。deleted_at はゴミ箱
    CREATE TABLE IF NOT EXISTS poa_deceased (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      name_kana  TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      memo       TEXT NOT NULL DEFAULT '',
      version    INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    -- 被相続人と相続人（委任者）のつながり。どちらかをゴミ箱へ移しても行は残す（戻せばつながりも戻る）
    CREATE TABLE IF NOT EXISTS poa_deceased_heirs (
      deceased_id  INTEGER NOT NULL REFERENCES poa_deceased(id),
      principal_id INTEGER NOT NULL REFERENCES poa_principals(id),
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (deceased_id, principal_id)
    );
    CREATE INDEX IF NOT EXISTS idx_poa_deceased_heirs_principal ON poa_deceased_heirs(principal_id);
    -- 1回だけ流すデータの手直しの印（masterMigrations.ts）
    CREATE TABLE IF NOT EXISTS app_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export type PoaMatterMasterRow = {
  id: number;
  payload_json: string;
  version: number;
  updated_at: string;
};

/** 委任事項マスタが無いときだけ初期値を入れる（画面で直した内容は起動し直しても上書きしない） */
export function seedPoaMatterMasterIfEmpty(seed: unknown): void {
  getDb().prepare('INSERT OR IGNORE INTO poa_matter_master (id, payload_json) VALUES (1, ?)').run(JSON.stringify(seed));
}


export type PoaPrincipalRow = {
  id: number;
  kind: 'individual' | 'corporate';
  name: string;
  name_kana: string;
  address: string;
  birth_date: string;
  representative: string;
  memo: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type PoaDeceasedRow = {
  id: number;
  name: string;
  name_kana: string;
  birth_date: string;
  memo: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type AuditTargetType = 'poa_matter' | 'poa_principal' | 'poa_deceased' | 'financial_institution';
export type AuditAction = 'create' | 'update' | 'delete' | 'reorder' | 'publish' | 'restore';

export function writeAuditLog(entry: {
  targetType: AuditTargetType;
  targetId: string | number;
  targetName: string;
  action: AuditAction;
  actor?: string;
  before?: unknown;
  after?: unknown;
}): void {
  getDb().prepare(`
    INSERT INTO audit_logs
      (target_type, target_id, target_name, action, actor, before_json, after_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.targetType,
    String(entry.targetId),
    entry.targetName,
    entry.action,
    entry.actor?.trim() || 'ローカル利用者',
    entry.before === undefined ? null : JSON.stringify(entry.before),
    entry.after === undefined ? null : JSON.stringify(entry.after),
  );
}
