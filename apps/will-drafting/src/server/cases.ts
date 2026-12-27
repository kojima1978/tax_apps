import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { caseBodySchema, findBrokenReference, type CaseBody, type CaseRecord, type Provisions } from '@/src/lib/schema';
import { normalizePersonNameSpacing } from '@/src/shared/person-name/personName';
import { HttpError } from './http';

/** 案件の読み書き。案件は丸ごと読み、丸ごと入れ替える（保存は1トランザクション）。 */

export type CaseSummary = Pick<CaseRecord, 'id' | 'updatedAt' | 'deletedAt'> & Pick<CaseBody, 'staffId' | 'staffName' | 'method' | 'status' | 'plannedDate'> & { name: string; kana: string };

type ColumnKind = 'text' | 'flag';
type Row = Record<string, unknown>;

/** 表の列。入れ子の項目は toRows で平らにし、readCase で組み直す。text は値をそのまま（数値・null も）入れる */
const TABLES = {
  Person: {
    id: 'text', kind: 'text', name: 'text', kana: 'text', relation: 'text', relationLabel: 'text', parentPersonId: 'text', birthDate: 'text', address: 'text', occupation: 'text',
    deceased: 'flag', deathDate: 'text', adopted: 'flag', adoptedOn: 'text', halfBlood: 'flag', excluded: 'flag', renounced: 'flag', otherParent: 'flag', fetus: 'flag', simultaneousDeath: 'flag', dualQualification: 'flag', manualShareN: 'text', manualShareD: 'text', manualReserveN: 'text', manualReserveD: 'text', manualRepresenting: 'text',
  },
  Asset: { id: 'text', type: 'text', value: 'text', valuedOn: 'text', valueBasis: 'text', memo: 'text' },
  AssetDetail: { assetId: 'text', name: 'text', text: 'text', checked: 'text' },
  Debt: { id: 'text', name: 'text', creditor: 'text', balance: 'text' },
  Gift: { id: 'text', personId: 'text', date: 'text', description: 'text', amount: 'text', includeInBase: 'text', specialBenefit: 'flag' },
  Disposition: { id: 'text', mode: 'text' },
  DispositionAsset: { dispositionId: 'text', assetId: 'text' },
  DispositionShare: { dispositionId: 'text', personId: 'text', n: 'text', d: 'text', amount: 'text', fallbackKind: 'text' },
  FallbackShare: { dispositionId: 'text', personId: 'text', fallbackPersonId: 'text', n: 'text', d: 'text' },
  Obligation: { dispositionId: 'text', id: 'text', kind: 'text', payerId: 'text', payeeId: 'text', amount: 'text', months: 'text', content: 'text' },
  CaseExpertTopic: { topic: 'text' },
  Executor: { role: 'text', personId: 'text', name: 'text', birthDate: 'text', address: 'text', occupation: 'text', isCorporation: 'flag', bankrupt: 'flag' },
  DebtShare: { personId: 'text', n: 'text', d: 'text' },
  ClauseOverride: { key: 'text', text: 'text', source: 'text' },
} as const satisfies Record<string, Record<string, ColumnKind>>;
type TableName = keyof typeof TABLES;
const TABLE_NAMES = Object.keys(TABLES) as TableName[];

const encode = (kind: ColumnKind, value: unknown) => kind === 'flag' ? (value ? 1 : 0) : value;
const decode = (kind: ColumnKind, value: unknown) => kind === 'flag' ? value === 1 : value;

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

const HEAD_COLUMNS = ['name', 'kana', 'birthDate', 'address', 'domicile', 'occupation', 'staffId', 'staffName', 'method', 'plannedDate', 'status', 'dual', 'fetus', 'simultaneous', 'capacityReviewed'];
const headValues = (body: CaseBody) => ({
  ...body.testator, staffId: body.staffId, staffName: body.staffName, method: body.method, plannedDate: body.plannedDate, status: body.status,
  dual: Number(body.special.dual), fetus: Number(body.special.fetus), simultaneous: Number(body.special.simultaneous),
  capacityReviewed: Number(body.capacityReviewed),
});

/** 案件に1行だけの設定（執行者の権限・祭祀・居住権・撤回・付言） */
const provisionValues = ({ executor, rites, residence, revocation, message }: Provisions) => ({
  executorPower: Number(executor.power), executorFee: executor.fee, ritesPersonId: rites.personId,
  residenceEnabled: Number(residence.enabled), residencePersonId: residence.personId, residenceBuildingAssetId: residence.buildingAssetId, residenceLandAssetId: residence.landAssetId,
  residenceTerm: residence.term, residenceYears: residence.years, residenceBuildingValue: residence.buildingValue, residenceLandValue: residence.landValue,
  residenceSharedWithOthers: Number(residence.sharedWithOthers),
  revocationStatus: revocation.status, revocationScope: revocation.scope, revocationDate: revocation.date, revocationOffice: revocation.office, revocationNumber: revocation.number,
  message: message.text,
});

/** 入れ子の案件を、表ごとの行へ平らにする。並びは TABLES の順（親が先）に入れる */
function toRows(body: CaseBody): Record<TableName, object[]> {
  const shares = body.dispositions.flatMap((item) => item.shares.map((share) => ({ ...share, dispositionId: item.id, fallbackKind: share.fallback.kind })));
  const { primary, next } = body.provisions.executor;
  return {
    Person: body.persons.map(({ manualShare, manualReserve, ...person }) => ({
      ...person, manualShareN: manualShare?.n ?? null, manualShareD: manualShare?.d ?? null, manualReserveN: manualReserve?.n ?? null, manualReserveD: manualReserve?.d ?? null,
    })),
    Asset: body.assets,
    AssetDetail: body.assets.flatMap((asset) => Object.entries(asset.details).map(([name, value]) => ({
      assetId: asset.id, name, text: typeof value === 'string' ? value : null, checked: typeof value === 'boolean' ? Number(value) : null,
    }))),
    Debt: body.debts,
    Gift: body.gifts,
    Disposition: body.dispositions,
    DispositionAsset: body.dispositions.flatMap((item) => item.assetIds.map((assetId) => ({ dispositionId: item.id, assetId }))),
    DispositionShare: shares,
    FallbackShare: shares.flatMap(({ dispositionId, personId, fallback }) => fallback.persons.map((entry) => ({ dispositionId, personId, fallbackPersonId: entry.personId, n: entry.n, d: entry.d }))),
    Obligation: body.dispositions.flatMap((item) => item.obligations.map((entry) => ({ ...entry, dispositionId: item.id }))),
    CaseExpertTopic: body.expertTopics.map((topic) => ({ topic })),
    Executor: [...(primary ? [{ ...primary, role: 'primary' }] : []), ...(next ? [{ ...next, role: 'next' }] : [])],
    DebtShare: body.provisions.debts.shares,
    ClauseOverride: body.overrides,
  };
}

function insertChildren(db: Database.Database, id: string, body: CaseBody): void {
  const rows = toRows(body);
  TABLE_NAMES.forEach((table) => insertRows(db, table, id, rows[table]));
  const provision = { caseId: id, ...provisionValues(body.provisions) };
  const names = Object.keys(provision);
  db.prepare(`INSERT INTO CaseProvision (${names.join(', ')}) VALUES (${names.map((name) => `@${name}`).join(', ')})`).run(provision);
}

const portionOrNull = (n: unknown, d: unknown) => n === null ? null : { n, d };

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
  const provision = db.prepare('SELECT * FROM CaseProvision WHERE caseId = ?').get(id) as Row;
  const executor = (role: string) => rows.Executor.find((entry) => entry.role === role) ?? null;
  return {
    id, createdAt: String(row.createdAt), updatedAt: String(row.updatedAt), deletedAt: row.deletedAt as string | null,
    // 読むときも Zod を通す。余分な列（dispositionId など）はここで落ちる
    body: caseBodySchema.parse({
      testator: row, staffId: row.staffId, staffName: row.staffName, method: row.method, plannedDate: row.plannedDate, status: row.status,
      special: { dual: row.dual === 1, fetus: row.fetus === 1, simultaneous: row.simultaneous === 1 },
      capacityReviewed: row.capacityReviewed === 1, expertTopics: rows.CaseExpertTopic.map((entry) => entry.topic),
      persons: rows.Person.map((person) => ({
        ...person, manualShare: portionOrNull(person.manualShareN, person.manualShareD), manualReserve: portionOrNull(person.manualReserveN, person.manualReserveD),
      })),
      assets: rows.Asset.map((asset) => ({
        ...asset, details: Object.fromEntries(rows.AssetDetail.filter((entry) => entry.assetId === asset.id).map((entry) => [entry.name, entry.text ?? entry.checked === 1])),
      })),
      debts: rows.Debt, gifts: rows.Gift,
      dispositions: rows.Disposition.map((item) => ({
        ...item, assetIds: of('DispositionAsset', item.id).map((entry) => entry.assetId), obligations: of('Obligation', item.id),
        shares: of('DispositionShare', item.id).map((share) => ({
          ...share,
          fallback: { kind: share.fallbackKind, persons: of('FallbackShare', item.id).filter((entry) => entry.personId === share.personId).map((entry) => ({ personId: entry.fallbackPersonId, n: entry.n, d: entry.d })) },
        })),
      })),
      provisions: {
        executor: { primary: executor('primary'), next: executor('next'), power: provision.executorPower === 1, fee: provision.executorFee },
        rites: { personId: provision.ritesPersonId },
        debts: { shares: rows.DebtShare },
        residence: {
          enabled: provision.residenceEnabled === 1, personId: provision.residencePersonId, buildingAssetId: provision.residenceBuildingAssetId, landAssetId: provision.residenceLandAssetId,
          term: provision.residenceTerm, years: provision.residenceYears, buildingValue: provision.residenceBuildingValue, landValue: provision.residenceLandValue,
          sharedWithOthers: provision.residenceSharedWithOthers === 1,
        },
        revocation: { status: provision.revocationStatus, scope: provision.revocationScope, date: provision.revocationDate, office: provision.revocationOffice, number: provision.revocationNumber },
        message: { text: provision.message },
      },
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
