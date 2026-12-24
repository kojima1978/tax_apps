import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { caseBodySchema, findBrokenReference, PROVISION_KINDS, type CaseBody, type CaseRecord } from '@/src/lib/schema';
import { normalizePersonNameSpacing } from '@/src/shared/person-name/personName';
import { HttpError } from './http';

/** 案件の読み書き。案件は丸ごと読み、丸ごと入れ替える（保存は1トランザクション）。 */

export type CaseSummary = Pick<CaseRecord, 'id' | 'updatedAt' | 'deletedAt'> & Pick<CaseBody, 'staffId' | 'staffName' | 'method' | 'status' | 'plannedDate'> & { name: string; kana: string };

type ColumnKind = 'text' | 'flag' | 'json';
type Row = Record<string, unknown>;

/** 表の列と、オブジェクトの項目の対応。text は値をそのまま（数値・null も）入れる */
const TABLES = {
  Person: {
    id: 'text', kind: 'text', name: 'text', kana: 'text', relation: 'text', relationLabel: 'text', parentPersonId: 'text', birthDate: 'text', address: 'text', occupation: 'text',
    deceased: 'flag', deathDate: 'text', adopted: 'flag', adoptedOn: 'text', halfBlood: 'flag', excluded: 'flag', manualShare: 'json', manualReserve: 'json', sourceId: 'text', lineageKey: 'text',
  },
  Asset: { id: 'text', type: 'text', details: 'json', value: 'text', valuedOn: 'text', valueBasis: 'text', memo: 'text', sourceId: 'text', lineageKey: 'text' },
  Debt: { id: 'text', name: 'text', creditor: 'text', balance: 'text' },
  Gift: { id: 'text', personId: 'text', date: 'text', description: 'text', amount: 'text', includeInBase: 'text', specialBenefit: 'flag' },
  Disposition: { id: 'text', mode: 'text' },
  DispositionAsset: { dispositionId: 'text', assetId: 'text' },
  DispositionShare: { dispositionId: 'text', personId: 'text', n: 'text', d: 'text', fallback: 'json' },
  Obligation: { dispositionId: 'text', id: 'text', kind: 'text', payerId: 'text', payeeId: 'text', amount: 'text', months: 'text', content: 'text' },
  ClauseOverride: { key: 'text', text: 'text', source: 'text' },
} as const satisfies Record<string, Record<string, ColumnKind>>;
type TableName = keyof typeof TABLES;
const TABLE_NAMES = Object.keys(TABLES) as TableName[];

const encode = (kind: ColumnKind, value: unknown) => kind === 'flag' ? (value ? 1 : 0) : kind === 'json' ? JSON.stringify(value) : value;
const decode = (kind: ColumnKind, value: unknown) => kind === 'flag' ? value === 1 : kind === 'json' ? JSON.parse(String(value)) : value;

function insertRows(db: Database.Database, table: TableName, caseId: string, rows: readonly object[]): void {
  const columns = Object.entries(TABLES[table]);
  const names = columns.map(([name]) => name);
  const statement = db.prepare(`INSERT INTO ${table} (caseId, position, ${names.join(', ')}) VALUES (?, ?, ${names.map(() => '?').join(', ')})`);
  rows.forEach((row, position) => statement.run(caseId, position, ...columns.map(([name, kind]) => encode(kind, (row as Row)[name]))));
}

function selectRows(db: Database.Database, table: TableName, caseId: string): Row[] {
  const columns = Object.entries(TABLES[table]);
  const rows = db.prepare(`SELECT ${columns.map(([name]) => name).join(', ')} FROM ${table} WHERE caseId = ? ORDER BY position`).all(caseId) as Row[];
  return rows.map((row) => Object.fromEntries(columns.map(([name, kind]) => [name, decode(kind, row[name])])));
}

/** 形とつながりを確かめ、氏名の空白を揃える。保存・復元のどちらもここを通す */
export function parseCaseBody(input: unknown): CaseBody {
  const parsed = caseBodySchema.safeParse(input);
  // 値は個人情報なので、どの項目かだけを伝える
  if (!parsed.success) throw new HttpError(400, `入力の形が正しくありません（${parsed.error.issues[0].path.join('.')}）`);
  const broken = findBrokenReference(parsed.data);
  if (broken) throw new HttpError(400, broken);
  const tidy = <T extends { name: string; kana: string }>(person: T): T => ({ ...person, name: normalizePersonNameSpacing(person.name), kana: normalizePersonNameSpacing(person.kana) });
  return {
    ...parsed.data,
    testator: tidy(parsed.data.testator),
    persons: parsed.data.persons.map((person) => person.kind === 'corporation' ? person : tidy(person)),
  };
}

const HEAD_COLUMNS = ['name', 'kana', 'birthDate', 'address', 'domicile', 'occupation', 'staffId', 'staffName', 'method', 'plannedDate', 'status', 'dual', 'fetus', 'simultaneous', 'capacityReviewed', 'expertTopics'];
const headValues = (body: CaseBody) => ({
  ...body.testator, staffId: body.staffId, staffName: body.staffName, method: body.method, plannedDate: body.plannedDate, status: body.status,
  dual: Number(body.special.dual), fetus: Number(body.special.fetus), simultaneous: Number(body.special.simultaneous),
  capacityReviewed: Number(body.capacityReviewed), expertTopics: JSON.stringify(body.expertTopics),
});

function insertChildren(db: Database.Database, id: string, body: CaseBody): void {
  insertRows(db, 'Person', id, body.persons);
  insertRows(db, 'Asset', id, body.assets);
  insertRows(db, 'Debt', id, body.debts);
  insertRows(db, 'Gift', id, body.gifts);
  insertRows(db, 'Disposition', id, body.dispositions);
  insertRows(db, 'DispositionAsset', id, body.dispositions.flatMap((item) => item.assetIds.map((assetId) => ({ dispositionId: item.id, assetId }))));
  insertRows(db, 'DispositionShare', id, body.dispositions.flatMap((item) => item.shares.map((share) => ({ ...share, dispositionId: item.id }))));
  insertRows(db, 'Obligation', id, body.dispositions.flatMap((item) => item.obligations.map((entry) => ({ ...entry, dispositionId: item.id }))));
  insertRows(db, 'ClauseOverride', id, body.overrides);
  const provision = db.prepare('INSERT INTO CaseProvision (caseId, kind, data) VALUES (?, ?, ?)');
  PROVISION_KINDS.forEach((kind) => provision.run(id, kind, JSON.stringify(body.provisions[kind])));
}

export function insertCase(db: Database.Database, record: CaseRecord): void {
  const columns = ['id', ...HEAD_COLUMNS, 'createdAt', 'updatedAt', 'deletedAt'];
  db.prepare(`INSERT INTO WillCase (${columns.join(', ')}) VALUES (${columns.map((name) => `@${name}`).join(', ')})`)
    .run({ id: record.id, ...headValues(record.body), createdAt: record.createdAt, updatedAt: record.updatedAt, deletedAt: record.deletedAt });
  insertChildren(db, record.id, record.body);
}

const headRow = (db: Database.Database, id: string): Row => {
  const row = db.prepare('SELECT * FROM WillCase WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new HttpError(404, '案件が見つかりません');
  return row;
};

export const readCase = (db: Database.Database, id: string): CaseRecord => db.transaction((): CaseRecord => {
  const row = headRow(db, id);
  const rows = Object.fromEntries(TABLE_NAMES.map((table) => [table, selectRows(db, table, id)])) as Record<TableName, Row[]>;
  const of = (table: TableName, dispositionId: unknown) => rows[table].filter((entry) => entry.dispositionId === dispositionId);
  const provisions = db.prepare('SELECT kind, data FROM CaseProvision WHERE caseId = ?').all(id) as { kind: string; data: string }[];
  return {
    id, createdAt: String(row.createdAt), updatedAt: String(row.updatedAt), deletedAt: row.deletedAt as string | null,
    // 読むときも Zod を通す。余分な列（dispositionId など）はここで落ちる
    body: caseBodySchema.parse({
      testator: row, staffId: row.staffId, staffName: row.staffName, method: row.method, plannedDate: row.plannedDate, status: row.status,
      special: { dual: row.dual === 1, fetus: row.fetus === 1, simultaneous: row.simultaneous === 1 },
      capacityReviewed: row.capacityReviewed === 1, expertTopics: JSON.parse(String(row.expertTopics)),
      persons: rows.Person, assets: rows.Asset, debts: rows.Debt, gifts: rows.Gift,
      dispositions: rows.Disposition.map((item) => ({
        ...item, assetIds: of('DispositionAsset', item.id).map((entry) => entry.assetId), shares: of('DispositionShare', item.id), obligations: of('Obligation', item.id),
      })),
      provisions: Object.fromEntries(provisions.map(({ kind, data }) => [kind, JSON.parse(data)])),
      overrides: rows.ClauseOverride,
    }),
  };
})();

export const listCases = (db: Database.Database, deleted: boolean): CaseSummary[] => db.prepare(
  `SELECT id, name, kana, staffId, staffName, method, status, plannedDate, updatedAt, deletedAt FROM WillCase WHERE deletedAt IS ${deleted ? 'NOT ' : ''}NULL`,
).all() as CaseSummary[];

/** 同じミリ秒に2回保存しても、版の印が変わるようにする */
const nextStamp = (previous = ''): string => {
  const now = new Date();
  return now.toISOString() > previous ? now.toISOString() : new Date(Date.parse(previous) + 1).toISOString();
};

export function createCase(db: Database.Database, input: unknown): CaseRecord {
  const body = parseCaseBody(input);
  if (body.testator.name === '') throw new HttpError(400, '遺言者の氏名を入れてください');
  const now = nextStamp();
  const record: CaseRecord = { id: randomUUID(), createdAt: now, updatedAt: now, deletedAt: null, body };
  db.transaction(() => insertCase(db, record)).immediate();
  return record;
}

export function saveCase(db: Database.Database, id: string, input: unknown, expectedUpdatedAt: string): CaseRecord {
  const body = parseCaseBody(input);
  return db.transaction((): CaseRecord => {
    const row = headRow(db, id);
    if (row.deletedAt !== null) throw new HttpError(409, 'この案件はゴミ箱にあります', 'deleted');
    if (row.updatedAt !== expectedUpdatedAt) throw new HttpError(409, 'ほかの画面で保存されています', 'conflict');
    const updatedAt = nextStamp(String(row.updatedAt));
    db.prepare(`UPDATE WillCase SET ${HEAD_COLUMNS.map((name) => `${name} = @${name}`).join(', ')}, updatedAt = @updatedAt WHERE id = @id`).run({ id, ...headValues(body), updatedAt });
    [...TABLE_NAMES].reverse().forEach((table) => db.prepare(`DELETE FROM ${table} WHERE caseId = ?`).run(id));
    db.prepare('DELETE FROM CaseProvision WHERE caseId = ?').run(id);
    insertChildren(db, id, body);
    return { id, createdAt: String(row.createdAt), updatedAt, deletedAt: null, body };
  }).immediate();
}

export const copyCase = (db: Database.Database, id: string): CaseRecord => db.transaction((): CaseRecord => {
  const source = readCase(db, id);
  if (source.deletedAt !== null) throw new HttpError(409, 'この案件はゴミ箱にあります', 'deleted');
  const now = nextStamp();
  const record: CaseRecord = { ...source, id: randomUUID(), createdAt: now, updatedAt: now, body: { ...source.body, status: 'consulting' } };
  insertCase(db, record);
  return record;
}).immediate();

export function setDeleted(db: Database.Database, id: string, deleted: boolean): void {
  db.transaction(() => {
    const row = headRow(db, id);
    const now = nextStamp(String(row.updatedAt));
    db.prepare('UPDATE WillCase SET deletedAt = ?, updatedAt = ? WHERE id = ?').run(deleted ? now : null, now, id);
  }).immediate();
}
