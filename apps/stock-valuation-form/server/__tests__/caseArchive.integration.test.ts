import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCaseArchiveRouter } from '../caseArchive.js';
import { createCaseRouter } from '../routes/cases.js';

const url = process.env.INDUSTRY_TRANSFER_TEST_DATABASE_URL;
describe.skipIf(!url)('選択した案件のゴミ箱移動（使い捨てPostgreSQL）', () => {
  let db: PrismaClient;
  beforeAll(async () => {
    const target = new URL(url!);
    if (!target.hostname.startsWith('svf-transfer-check-') || target.pathname !== '/transfer_test') throw new Error('使い捨てテストDB以外では実行できません');
    db = new PrismaClient({ datasourceUrl: url! }); await db.$connect();
  });
  afterAll(async () => { await db?.$disconnect(); });
  const post = (cases: unknown) => createCaseArchiveRouter(db).request('/cases/archive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cases }) });
  async function setup() {
    return Promise.all([1,2,3].map(index => db.valuationCase.create({ data: { companyName: '削除テスト用の架空会社', taxPeriod: `令和${index + 5}年1月1日`, data: { table5: { kept: `preserve-${index}` } } } })));
  }
  it('選択した年分だけをゴミ箱へ移し、データを保持して復元できる', async () => {
    const rows = await setup();
    const result = await post([rows[0], rows[2]].map(row => ({ id: row!.id, expectedUpdatedAt: row!.updatedAt.toISOString() })));
    expect(result.status).toBe(200);
    expect((await result.json() as {archived:number}).archived).toBe(2);
    const stored = await db.valuationCase.findMany({ where: { id: { in: rows.map(r => r.id) } }, orderBy: { id: 'asc' } });
    expect(stored.map(row => row.archivedAt !== null)).toEqual([true, false, true]);
    expect(stored.map(row => row.data)).toEqual(rows.map(row => row.data));
    const restore = await createCaseRouter(db).request(`/cases/${rows[0]!.id}/restore`, { method: 'POST' });
    expect(restore.status).toBe(200);
    expect((await db.valuationCase.findUniqueOrThrow({ where: { id: rows[0]!.id } })).archivedAt).toBeNull();
  });
  it('1件でも更新されていたら、途中までのゴミ箱移動も巻き戻す', async () => {
    const rows = await setup();
    await db.valuationCase.update({ where: { id: rows[1]!.id }, data: { updatedAt: new Date(rows[1]!.updatedAt.getTime() + 1000) } });
    const result = await post(rows.map(row => ({ id: row.id, expectedUpdatedAt: row.updatedAt.toISOString() })));
    expect(result.status).toBe(409);
    expect(await db.valuationCase.count({ where: { id: { in: rows.map(row => row.id) }, archivedAt: { not: null } } })).toBe(0);
  });
  it('既にゴミ箱にある年分が混じる場合は他の年分を移動しない', async () => {
    const rows = await setup();
    await db.valuationCase.update({ where: { id: rows[2]!.id }, data: { archivedAt: new Date() } });
    const result = await post(rows.map(row => ({ id: row.id, expectedUpdatedAt: row.updatedAt.toISOString() })));
    expect(result.status).toBe(409);
    expect((await db.valuationCase.findUniqueOrThrow({ where: { id: rows[0]!.id } })).archivedAt).toBeNull();
  });
});
