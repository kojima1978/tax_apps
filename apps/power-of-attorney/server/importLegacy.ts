import Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeDb, getDb } from './db.js';
import { runMasterMigrations } from './masterMigrations.js';
import { OFFICE_SCHEMA_MIGRATION } from './officeSchema.js';

const TABLES = ['poa_matter_master', 'poa_principals', 'poa_deceased', 'poa_deceased_heirs', 'audit_logs', 'app_migrations'] as const;
type Table = typeof TABLES[number];
const AUDIT_FILTER = " WHERE target_type IN ('poa_matter', 'poa_principal', 'poa_deceased')";
const MIGRATION_FILTER = " WHERE name GLOB '*-poa-*' OR name GLOB 'poa-*'";
const IMPORT_MARK = 'import-power-of-attorney-from-resources';
const DESTINATION_MIGRATIONS = ' WHERE name <> ?';

const identifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';
const columns = (db: Database.Database, table: Table) =>
  (db.prepare(`PRAGMA table_info(${identifier(table)})`).all() as { name: string }[]).map(({ name }) => name);

/**
 * Input must be a consistent SQLite backup, not a copy of a running WAL database.
 * The old file is read-only; the new database accepts a single, atomic import before first start.
 */
export function importLegacy(sourcePath: string): Record<Table, number> {
  const targetPath = process.env.DATABASE_PATH ?? resolve('data', 'power-of-attorney.sqlite');
  const sourceFile = statSync(sourcePath);
  try {
    const targetFile = statSync(targetPath);
    if (targetFile.dev === sourceFile.dev && targetFile.ino === sourceFile.ino) {
      throw new Error('移行元と移行先に同じファイルは指定できません。');
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
  try {
    return source.transaction(() => {
      if (source.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('移行元のSQLiteに整合性エラーがあります。');
      for (const table of ['poa_matter_master', 'poa_principals', 'audit_logs', 'app_migrations'] as const) {
        if (!columns(source, table).length) throw new Error(`旧アプリのバックアップに ${table} がありません。`);
      }
      if (!source.prepare('SELECT 1 FROM poa_matter_master WHERE id = 1').get()) {
        throw new Error('委任事項マスタが見つかりません。旧アプリの正しいバックアップを指定してください。');
      }
      const oldPrincipalColumns = columns(source, 'poa_principals');
      const legacyName = oldPrincipalColumns.includes('deceased_name');
      const hasDeceased = columns(source, 'poa_deceased').length > 0;
      const hasLinks = columns(source, 'poa_deceased_heirs').length > 0;
      if (hasDeceased !== hasLinks || (!hasDeceased && !legacyName)) {
        throw new Error('被相続人と相続人の旧データ構造を確認できません。旧アプリのバックアップを確認してください。');
      }

      const dest = getDb();
      return dest.transaction(() => {
        const existingData = TABLES.some((table) => table === 'app_migrations'
          ? dest.prepare(`SELECT 1 FROM app_migrations${DESTINATION_MIGRATIONS} LIMIT 1`).get(OFFICE_SCHEMA_MIGRATION)
          : dest.prepare(`SELECT 1 FROM ${identifier(table)} LIMIT 1`).get());
        if (existingData) {
          throw new Error('移行先にデータがあります。重複や上書きを避けるため中止しました。');
        }
        if (legacyName) dest.exec("ALTER TABLE poa_principals ADD COLUMN deceased_name TEXT NOT NULL DEFAULT ''");
        const counts = {} as Record<Table, number>;
        for (const table of TABLES) {
          const colNames = columns(source, table);
          if (!colNames.length) { counts[table] = 0; continue; }
          const expected = columns(dest, table);
          if (colNames.length !== expected.length || colNames.some((column) => !expected.includes(column))) {
            throw new Error(`移行する列が一致しません: ${table}`);
          }
          const colList = expected.map(identifier).join(', ');
          const filter = table === 'audit_logs' ? AUDIT_FILTER : table === 'app_migrations' ? MIGRATION_FILTER : '';
          const insert = dest.prepare(`INSERT INTO ${identifier(table)} (${colList}) VALUES (${expected.map(() => '?').join(', ')})`);
          const rows = source.prepare(`SELECT ${colList} FROM ${identifier(table)}${filter}`).raw(true).safeIntegers(true);
          let count = 0;
          for (const row of rows.iterate() as Iterable<unknown[]>) { insert.run(...row); count++; }
          const actual = table === 'app_migrations'
            ? dest.prepare(`SELECT COUNT(*) FROM app_migrations${DESTINATION_MIGRATIONS}`).pluck().get(OFFICE_SCHEMA_MIGRATION)
            : dest.prepare(`SELECT COUNT(*) FROM ${identifier(table)}`).pluck().get();
          if (actual !== count) throw new Error(`移行件数の不一致: ${table}`);
          counts[table] = count;
        }

        // 削除済みの最大IDも再使用しない。操作履歴が旧IDを指し続けるため。
        for (const table of ['poa_principals', 'poa_deceased', 'audit_logs'] as const) {
          const seq = source.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').pluck().safeIntegers(true).get(table);
          if (typeof seq !== 'bigint') continue;
          if (!dest.prepare('UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = ?').run(seq, table).changes) {
            dest.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, seq);
          }
        }
        runMasterMigrations();
        if ((dest.pragma('foreign_key_check') as unknown[]).length ||
            dest.pragma('integrity_check', { simple: true }) !== 'ok') {
          throw new Error('移行後のSQLiteに整合性エラーがあります。');
        }
        dest.prepare('INSERT INTO app_migrations (name) VALUES (?)').run(IMPORT_MARK);
        return counts;
      }).immediate();
    })();
  } finally {
    source.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const source = process.argv[2];
    if (!source || process.argv.length !== 3) throw new Error('使い方: node dist-server/server/importLegacy.js /import/resources.sqlite');
    const counts = importLegacy(source);
    console.log(JSON.stringify({ copiedRows: counts, integrity: 'ok' }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : '移行に失敗しました。');
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}
