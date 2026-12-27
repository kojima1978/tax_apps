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

/** 版4。JSON で1列に入れていた繰り返しと入れ子を、表と列に分ける。中身は1件も落とさず移す */
const portionColumns = (name: string) => `
  ALTER TABLE Person ADD COLUMN ${name}N INTEGER CHECK (${name}N >= 0);
  ALTER TABLE Person ADD COLUMN ${name}D INTEGER CHECK (${name}D > 0 AND ${name}N IS NOT NULL OR ${name}D IS NULL AND ${name}N IS NULL);
  UPDATE Person SET ${name}N = json_extract(${name}, '$.n'), ${name}D = json_extract(${name}, '$.d');
  ALTER TABLE Person DROP COLUMN ${name};`;
const EXECUTOR_COLUMNS = ['personId', 'name', 'birthDate', 'address', 'occupation', 'isCorporation', 'bankrupt'];
const executorRows = (role: string, position: number) => `
  INSERT INTO Executor (caseId, role, position, ${EXECUTOR_COLUMNS.join(', ')})
    SELECT caseId, '${role}', ${position}, ${EXECUTOR_COLUMNS.map((name) => `json_extract(data, '$.${role}.${name}')`).join(', ')}
    FROM OldProvision WHERE kind = 'executor' AND json_type(data, '$.${role}') = 'object';`;
const NORMALIZE = `
  CREATE TABLE CaseExpertTopic (${caseId}, position INTEGER NOT NULL, topic TEXT NOT NULL, PRIMARY KEY (caseId, position)) STRICT;
  INSERT INTO CaseExpertTopic SELECT WillCase.id, item.key, item.value FROM WillCase, json_each(WillCase.expertTopics) AS item;
  ALTER TABLE WillCase DROP COLUMN expertTopics;
  ${portionColumns('manualShare')}
  ${portionColumns('manualReserve')}

  CREATE TABLE AssetDetail (
    caseId TEXT NOT NULL, assetId TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL,
    text TEXT, checked INTEGER CHECK (checked IN (0, 1)), CHECK ((text IS NULL) <> (checked IS NULL)),
    PRIMARY KEY (caseId, assetId, name), FOREIGN KEY (caseId, assetId) REFERENCES Asset(caseId, id) ON DELETE CASCADE
  ) STRICT;
  INSERT INTO AssetDetail SELECT Asset.caseId, Asset.id, ROW_NUMBER() OVER (PARTITION BY Asset.caseId, Asset.id ORDER BY item.id) - 1, item.key,
    CASE WHEN item.type = 'text' THEN item.value END, CASE WHEN item.type IN ('true', 'false') THEN item.value END
    FROM Asset, json_each(Asset.details) AS item;
  ALTER TABLE Asset DROP COLUMN details;

  CREATE TABLE FallbackShare (
    caseId TEXT NOT NULL, dispositionId TEXT NOT NULL, personId TEXT NOT NULL, position INTEGER NOT NULL, fallbackPersonId TEXT NOT NULL,
    n INTEGER NOT NULL CHECK (n >= 0), d INTEGER NOT NULL CHECK (d > 0),
    PRIMARY KEY (caseId, dispositionId, personId, position), ${personRef('fallbackPersonId')},
    FOREIGN KEY (caseId, dispositionId, personId) REFERENCES DispositionShare(caseId, dispositionId, personId) ON DELETE CASCADE
  ) STRICT;
  INSERT INTO FallbackShare SELECT share.caseId, share.dispositionId, share.personId, item.key,
    json_extract(item.value, '$.personId'), json_extract(item.value, '$.n'), json_extract(item.value, '$.d')
    FROM DispositionShare AS share, json_each(share.fallback, '$.persons') AS item;
  ALTER TABLE DispositionShare ADD COLUMN fallbackKind TEXT NOT NULL DEFAULT 'none' CHECK (fallbackKind IN ('none', 'persons', 'children'));
  UPDATE DispositionShare SET fallbackKind = json_extract(fallback, '$.kind');
  ALTER TABLE DispositionShare DROP COLUMN fallback;

  ALTER TABLE CaseProvision RENAME TO OldProvision;
  CREATE TABLE CaseProvision (
    caseId TEXT PRIMARY KEY REFERENCES WillCase(id) ON DELETE CASCADE,
    ${flag('executorPower')}, executorFee TEXT NOT NULL, ritesPersonId TEXT,
    ${flag('residenceEnabled')}, residencePersonId TEXT, residenceBuildingAssetId TEXT, residenceLandAssetId TEXT,
    residenceTerm TEXT NOT NULL CHECK (residenceTerm IN ('life', 'years')), residenceYears INTEGER CHECK (residenceYears > 0),
    residenceBuildingValue INTEGER CHECK (residenceBuildingValue >= 0), residenceLandValue INTEGER CHECK (residenceLandValue >= 0), ${flag('residenceSharedWithOthers')},
    revocationStatus TEXT NOT NULL CHECK (revocationStatus IN ('unknown', 'none', 'exists')), revocationScope TEXT NOT NULL CHECK (revocationScope IN ('all', 'one')),
    revocationDate TEXT NOT NULL, revocationOffice TEXT NOT NULL, revocationNumber TEXT NOT NULL, message TEXT NOT NULL,
    ${personRef('ritesPersonId')}, ${personRef('residencePersonId')},
    FOREIGN KEY (caseId, residenceBuildingAssetId) REFERENCES Asset(caseId, id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (caseId, residenceLandAssetId) REFERENCES Asset(caseId, id) DEFERRABLE INITIALLY DEFERRED
  ) STRICT;
  INSERT INTO CaseProvision SELECT executor.caseId, json_extract(executor.data, '$.power'), json_extract(executor.data, '$.fee'), json_extract(rites.data, '$.personId'),
    ${['enabled', 'personId', 'buildingAssetId', 'landAssetId', 'term', 'years', 'buildingValue', 'landValue', 'sharedWithOthers'].map((name) => `json_extract(residence.data, '$.${name}')`).join(', ')},
    ${['status', 'scope', 'date', 'office', 'number'].map((name) => `json_extract(revocation.data, '$.${name}')`).join(', ')}, json_extract(message.data, '$.text')
    FROM OldProvision AS executor
    ${['rites', 'residence', 'revocation', 'message'].map((kind) => `LEFT JOIN OldProvision AS ${kind} ON ${kind}.caseId = executor.caseId AND ${kind}.kind = '${kind}'`).join('\n    ')}
    WHERE executor.kind = 'executor';
  CREATE TABLE Executor (
    ${caseId}, role TEXT NOT NULL CHECK (role IN ('primary', 'next')), position INTEGER NOT NULL, personId TEXT,
    name TEXT NOT NULL, birthDate TEXT NOT NULL, address TEXT NOT NULL, occupation TEXT NOT NULL, ${flag('isCorporation')}, ${flag('bankrupt')},
    PRIMARY KEY (caseId, role), ${personRef('personId')}
  ) STRICT;
  ${executorRows('primary', 0)}
  ${executorRows('next', 1)}
  CREATE TABLE DebtShare (
    ${caseId}, position INTEGER NOT NULL, personId TEXT NOT NULL, n INTEGER NOT NULL CHECK (n >= 0), d INTEGER NOT NULL CHECK (d > 0),
    PRIMARY KEY (caseId, position), ${personRef('personId')}
  ) STRICT;
  INSERT INTO DebtShare SELECT OldProvision.caseId, item.key, json_extract(item.value, '$.personId'), json_extract(item.value, '$.n'), json_extract(item.value, '$.d')
    FROM OldProvision, json_each(OldProvision.data, '$.shares') AS item WHERE OldProvision.kind = 'debts';
  DROP TABLE OldProvision;
`;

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
  // 預貯金の「うち○円」の指定。いまある行は空（割合のまま）
  'ALTER TABLE DispositionShare ADD COLUMN amount INTEGER CHECK (amount >= 0);',
  NORMALIZE,
  // 家族事情の追加。登録済みの親族は従来どおり未設定から開始する。
  `ALTER TABLE Person ADD COLUMN ${flag('renounced')} DEFAULT 0;
   ALTER TABLE Person ADD COLUMN ${flag('otherParent')} DEFAULT 0;`,
  `ALTER TABLE Person ADD COLUMN ${flag('fetus')} DEFAULT 0;
   ALTER TABLE Person ADD COLUMN ${flag('simultaneousDeath')} DEFAULT 0;
   ALTER TABLE Person ADD COLUMN ${flag('dualQualification')} DEFAULT 0;
   ALTER TABLE Person ADD COLUMN manualRepresenting TEXT;`,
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
