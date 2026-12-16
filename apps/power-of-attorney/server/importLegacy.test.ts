import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let dir: string;
let sourcePath: string;
let db: typeof import('./db.js');
let importLegacy: typeof import('./importLegacy.js').importLegacy;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'poa-import-test-'));
  sourcePath = join(dir, 'resources.sqlite');
  vi.stubEnv('DATABASE_PATH', join(dir, 'power-of-attorney.sqlite'));
  vi.resetModules();
  db = await import('./db.js');
  ({ importLegacy } = await import('./importLegacy.js'));
});

afterEach(() => {
  db.closeDb();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

function fixture(edit?: (source: Database.Database) => void) {
  const source = new Database(sourcePath);
  try {
    db.initSchema(source);
    const payload = JSON.stringify({ matters: { inheritance: [{ id: 'custom', text: '架空の定型文' }], living: [] } });
    source.prepare('INSERT INTO poa_matter_master (id, payload_json, version) VALUES (1, ?, 8)').run(payload);
    source.exec(`
      CREATE TABLE resources (id INTEGER PRIMARY KEY, title TEXT);
      INSERT INTO resources VALUES (1, '元アプリだけの資料');
      INSERT INTO poa_principals (id, name, address, version) VALUES (12, '架空 相続人', '架空住所', 4);
      INSERT INTO poa_principals (id, name, deleted_at) VALUES (15, '架空 ゴミ箱', '2026-12-15 12:00:00');
      INSERT INTO poa_deceased (id, name) VALUES (32, '架空 親A'), (33, '架空 親B');
      INSERT INTO poa_deceased_heirs (deceased_id, principal_id) VALUES (32, 12), (33, 12), (33, 15);
      INSERT INTO audit_logs (id, target_type, target_id, target_name, action, actor) VALUES
        (4, 'resource', '1', '元アプリの資料', 'create', '架空 操作者'),
        (5, 'poa_principal', '12', '架空 相続人', 'update', '架空 操作者');
      INSERT INTO app_migrations (name) VALUES
        ('add-power-of-attorney-document'), ('update-poa-bank-procedures-default'),
        ('update-poa-care-facility-default'), ('add-poa-bank-additional-matters'),
        ('move-poa-bank-incidental-matter-to-end'), ('revise-inheritance-poa-default-wording'), ('clarify-poa-bank-statement-types');
      UPDATE sqlite_sequence SET seq = 500 WHERE name = 'poa_principals';
    `);
    edit?.(source);
    return payload;
  } finally { source.close(); }
}

describe('委任状専用 SQLite への切替', () => {
  it('旧DBはそのまま。委任状データ・履歴・ゴミ箱・多対多・採番を保ち、書類データは写さない', () => {
    const payload = fixture();
    const before = readFileSync(sourcePath);
    expect(importLegacy(sourcePath)).toEqual({ poa_matter_master: 1, poa_principals: 2, poa_deceased: 2, poa_deceased_heirs: 3, audit_logs: 1, app_migrations: 6 });
    const dest = db.getDb();
    expect(readFileSync(sourcePath)).toEqual(before);
    expect(dest.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'resources'").get()).toBeUndefined();
    expect(dest.prepare('SELECT payload_json, version FROM poa_matter_master').get()).toEqual({ payload_json: payload, version: 8 });
    expect(dest.prepare('SELECT address, version FROM poa_principals WHERE id = 12').get()).toEqual({ address: '架空住所', version: 4 });
    expect(dest.prepare('SELECT deleted_at FROM poa_principals WHERE id = 15').pluck().get()).toBe('2026-12-15 12:00:00');
    expect(dest.prepare('SELECT deceased_id FROM poa_deceased_heirs WHERE principal_id = 12 ORDER BY deceased_id').pluck().all()).toEqual([32, 33]);
    expect(dest.prepare('SELECT id, actor FROM audit_logs').all()).toEqual([{ id: 5, actor: '架空 操作者' }]);
    expect(dest.prepare("SELECT name FROM app_migrations WHERE name = 'add-power-of-attorney-document'").get()).toBeUndefined();
    expect(dest.prepare("INSERT INTO poa_principals (name) VALUES ('架空 新規')").run().lastInsertRowid).toBe(501);
    expect(() => importLegacy(sourcePath)).toThrow('移行先にデータがあります');
  });

  it('リンク切れを検出したら、途中まで写した行も保存しない', () => {
    fixture((source) => {
      source.pragma('foreign_keys = OFF');
      source.exec('INSERT INTO poa_deceased_heirs (deceased_id, principal_id) VALUES (32, 999)');
    });
    expect(() => importLegacy(sourcePath)).toThrow();
    const dest = db.getDb();
    expect(dest.prepare('SELECT COUNT(*) FROM poa_matter_master').pluck().get()).toBe(0);
    expect(dest.prepare('SELECT COUNT(*) FROM poa_principals').pluck().get()).toBe(0);
    expect(dest.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get()).toBe(0);
  });

  it('被相続人を手入力していた旧形式からも移行し、元の列は変更しない', () => {
    fixture((source) => {
      source.exec("ALTER TABLE poa_principals ADD COLUMN deceased_name TEXT NOT NULL DEFAULT ''; UPDATE poa_principals SET deceased_name = '架空 旧形式' WHERE id = 12");
    });
    const before = readFileSync(sourcePath);
    importLegacy(sourcePath);
    expect(db.getDb().prepare("SELECT h.principal_id FROM poa_deceased_heirs h JOIN poa_deceased d ON d.id = h.deceased_id WHERE d.name = '架空 旧形式'").pluck().all()).toEqual([12]);
    expect(readFileSync(sourcePath)).toEqual(before);
  });
});
