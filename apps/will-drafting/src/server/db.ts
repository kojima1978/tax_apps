import Database from 'better-sqlite3';
import { accessSync, constants, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { seedTemplates } from '@/src/lib/clause-templates';

/**
 * DB の口。表の形は PRAGMA user_version で版を管理し、開くときに古い版から順に移行する。
 * 移行に失敗したら例外のまま上げる（古い形の表へ書き込ませない）。
 */

const flag = (name: string) => `${name} INTEGER NOT NULL CHECK (${name} IN (0, 1))`;
const caseId = 'caseId TEXT NOT NULL REFERENCES WillCase(id) ON DELETE CASCADE';
/** 子の行の ID は案件の中だけで一意（複製した案件は同じ ID を使う） */
const personRef = (column: string) => `FOREIGN KEY (caseId, ${column}) REFERENCES Person(caseId, id) DEFERRABLE INITIALLY DEFERRED`;
const dispositionRef = 'FOREIGN KEY (caseId, dispositionId) REFERENCES Disposition(caseId, id) ON DELETE CASCADE';

const MIGRATIONS = [
  `
  CREATE TABLE WillCase (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, kana TEXT NOT NULL, birthDate TEXT NOT NULL, address TEXT NOT NULL, domicile TEXT NOT NULL, occupation TEXT NOT NULL,
    staffId TEXT NOT NULL, staffName TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('undecided', 'holograph', 'notarial')), plannedDate TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('consulting', 'reviewing', 'done', 'cancelled')),
    ${flag('dual')}, ${flag('fetus')}, ${flag('simultaneous')}, ${flag('capacityReviewed')},
    expertTopics TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, deletedAt TEXT
  ) STRICT;
  CREATE TABLE Person (
    ${caseId}, id TEXT NOT NULL, position INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('relative', 'other', 'corporation')),
    name TEXT NOT NULL, kana TEXT NOT NULL, relation TEXT, relationLabel TEXT NOT NULL, parentPersonId TEXT,
    birthDate TEXT NOT NULL, address TEXT NOT NULL, occupation TEXT NOT NULL,
    ${flag('deceased')}, deathDate TEXT NOT NULL, ${flag('adopted')}, adoptedOn TEXT NOT NULL, ${flag('halfBlood')}, ${flag('excluded')},
    manualShare TEXT NOT NULL, manualReserve TEXT NOT NULL, sourceId TEXT NOT NULL, lineageKey TEXT NOT NULL,
    PRIMARY KEY (caseId, id), ${personRef('parentPersonId')}
  ) STRICT;
  CREATE TABLE Asset (
    ${caseId}, id TEXT NOT NULL, position INTEGER NOT NULL, type TEXT NOT NULL, details TEXT NOT NULL, value INTEGER CHECK (value >= 0),
    valuedOn TEXT NOT NULL, valueBasis TEXT NOT NULL, memo TEXT NOT NULL, sourceId TEXT NOT NULL, lineageKey TEXT NOT NULL,
    PRIMARY KEY (caseId, id)
  ) STRICT;
  CREATE TABLE Debt (
    ${caseId}, id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL, creditor TEXT NOT NULL, balance INTEGER CHECK (balance >= 0),
    PRIMARY KEY (caseId, id)
  ) STRICT;
  CREATE TABLE Gift (
    ${caseId}, id TEXT NOT NULL, position INTEGER NOT NULL, personId TEXT, date TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER CHECK (amount >= 0),
    includeInBase TEXT NOT NULL CHECK (includeInBase IN ('auto', 'yes', 'no')), ${flag('specialBenefit')},
    PRIMARY KEY (caseId, id), ${personRef('personId')}
  ) STRICT;
  CREATE TABLE Disposition (
    ${caseId}, id TEXT NOT NULL, position INTEGER NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('individual', 'liquidate', 'residue', 'all', 'ratio')),
    PRIMARY KEY (caseId, id)
  ) STRICT;
  CREATE TABLE DispositionAsset (
    caseId TEXT NOT NULL, dispositionId TEXT NOT NULL, position INTEGER NOT NULL, assetId TEXT NOT NULL,
    PRIMARY KEY (caseId, assetId), ${dispositionRef},
    FOREIGN KEY (caseId, assetId) REFERENCES Asset(caseId, id) DEFERRABLE INITIALLY DEFERRED
  ) STRICT;
  CREATE TABLE DispositionShare (
    caseId TEXT NOT NULL, dispositionId TEXT NOT NULL, position INTEGER NOT NULL, personId TEXT NOT NULL,
    n INTEGER NOT NULL CHECK (n >= 0), d INTEGER NOT NULL CHECK (d > 0), fallback TEXT NOT NULL,
    PRIMARY KEY (caseId, dispositionId, personId), ${dispositionRef}, ${personRef('personId')}
  ) STRICT;
  CREATE TABLE Obligation (
    caseId TEXT NOT NULL, dispositionId TEXT NOT NULL, id TEXT NOT NULL, position INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('compensation', 'burden')),
    payerId TEXT, payeeId TEXT, amount INTEGER CHECK (amount >= 0), months INTEGER CHECK (months > 0), content TEXT NOT NULL,
    PRIMARY KEY (caseId, id), ${dispositionRef}, ${personRef('payerId')}, ${personRef('payeeId')}
  ) STRICT;
  CREATE TABLE CaseProvision (${caseId}, kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (caseId, kind)) STRICT;
  CREATE TABLE ClauseOverride (${caseId}, key TEXT NOT NULL, position INTEGER NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (caseId, key)) STRICT;
  CREATE TABLE ClauseTemplate (
    id TEXT NOT NULL, version INTEGER NOT NULL CHECK (version > 0), text TEXT NOT NULL, bookPage TEXT NOT NULL,
    confirmedBy TEXT NOT NULL, confirmedTitle TEXT NOT NULL, confirmedOn TEXT NOT NULL, createdAt TEXT NOT NULL,
    PRIMARY KEY (id, version)
  ) STRICT;
  CREATE TABLE PrintRecord (
    id TEXT PRIMARY KEY, ${caseId}, kind TEXT NOT NULL, printedAt TEXT NOT NULL, operatorName TEXT NOT NULL, snapshot TEXT NOT NULL
  ) STRICT;
  CREATE INDEX PrintRecord_case ON PrintRecord(caseId, printedAt);
  `,
  // 取込用に作ったまま使わなかった列を消す。中身は常に空文字だった
  ['Person', 'Asset'].flatMap((table) => ['sourceId', 'lineageKey'].map((column) => `ALTER TABLE ${table} DROP COLUMN ${column};`)).join('\n'),
];

/** until はテスト用。その版で止める */
export function migrate(db: Database.Database, until = MIGRATIONS.length): void {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > MIGRATIONS.length) throw new Error(`DB の版 ${current} は、このアプリが知っている版 ${MIGRATIONS.length} より新しい`);
  for (let version = current; version < until; version += 1) {
    db.transaction(() => {
      db.exec(MIGRATIONS[version]);
      db.pragma(`user_version = ${version + 1}`);
    }).immediate();
  }
}

/** 定型文の初版を入れる。すでにある版には触らない */
function seedClauses(db: Database.Database): void {
  const insert = db.prepare(`INSERT OR IGNORE INTO ClauseTemplate (id, version, text, bookPage, confirmedBy, confirmedTitle, confirmedOn, createdAt)
    VALUES (@id, @version, @text, @bookPage, @confirmedBy, @confirmedTitle, @confirmedOn, @createdAt)`);
  db.transaction(() => seedTemplates(new Date().toISOString()).forEach(({ condition: _condition, ...row }) => insert.run(row)))();
}

export function openDb(path: string): Database.Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000');
    db.pragma('foreign_keys = ON');
    migrate(db);
    seedClauses(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export const databasePath = (): string => resolve(/* turbopackIgnore: true */ process.env.DATABASE_PATH || 'data/will-drafting.sqlite');

// dev の再読み込みでモジュールが作り直されても、接続は1つに保つ
const holder = globalThis as unknown as { willDraftingDb?: Database.Database };
export const getDb = (): Database.Database => (holder.willDraftingDb ??= openDb(databasePath()));
export function closeDb(): void {
  holder.willDraftingDb?.close();
  holder.willDraftingDb = undefined;
}

/** SELECT 1 だけでは「書けない」状態を見落とすので、ファイルとフォルダの書込権限まで見る */
export function checkDbHealth(): string | null {
  try {
    getDb().prepare('SELECT 1').get();
    accessSync(databasePath(), constants.W_OK);
    accessSync(dirname(databasePath()), constants.W_OK);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'error';
  }
}
