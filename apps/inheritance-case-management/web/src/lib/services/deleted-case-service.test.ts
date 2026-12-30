import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { tx } = vi.hoisted(() => {
  const names = [
    'inheritanceCase', 'caseHeir', 'caseRelatedParty', 'caseProgress', 'caseExpense', 'caseSpecialAddition',
    'caseAdministrativeFee', 'caseSchedule', 'assignee', 'referrer', 'administrativeFeeItem', 'heirPerson', 'relatedPartyPerson', 'auditLog', 'deletedCase',
  ];
  const model = () => Object.fromEntries(['findMany', 'findFirst', 'findUnique', 'count', 'create', 'createMany',
    'createManyAndReturn', 'updateMany', 'deleteMany'].map(name => [name, vi.fn()]));
  return { tx: { ...Object.fromEntries(names.map(name => [name, model()])), $executeRawUnsafe: vi.fn() } as unknown as
    Record<string, Record<string, ReturnType<typeof vi.fn>>> };
});
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: (run: (client: unknown) => unknown) => run(tx) } }));
import { TABLE_DEFS } from './backup-service';
import { CASE_CHILD_TABLES, purgeDeletedCase, removeCases, restoreDeletedCase } from './deleted-case-service';

const ME = '検証　操作者';
const row = {
  id: 10, deceasedName: '検証　太郎', dateOfDeath: '2026-01-01', fiscalYear: 2026, status: '見積中',
  taxAmount: 999_999_999_999, assigneeId: 1, internalReferrerId: 2, referrerId: 3,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z',
};
const fee = { id: 50, caseId: 10, feeItemId: 9, sortOrder: 0, category: '戸籍収集', name: '戸籍謄本', quantity: 1, unitPrice: 3000, memo: null };

beforeEach(() => {
  for (const value of Object.values(tx)) {
    if (typeof value === 'function') continue;
    for (const fn of Object.values(value)) fn.mockReset();
    value.findMany.mockResolvedValue([]);
    value.count.mockResolvedValue(0);
  }
});

it('案件と一緒に消える表が、控えの対象にすべて入っている', () => {
  const schema = readFileSync(path.resolve(process.cwd(), 'prisma/schema.prisma'), 'utf8');
  const cascading = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
    .filter(([, , body]) => /\sInheritanceCase\s+@relation\([^)]*onDelete: Cascade/.test(body)).map(([, name]) => name);
  const covered = CASE_CHILD_TABLES.map(key => TABLE_DEFS.find(def => def.key === key)!.seqTable as string);
  expect(cascading.length).toBeGreaterThan(0);
  expect(covered.sort()).toEqual(cascading.sort());
});

it('消すときは、案件ごとに氏名つきの履歴と、その案件の明細だけの控えを残す', async () => {
  tx.inheritanceCase.findMany.mockResolvedValue([{ ...row, taxAmount: BigInt(999_999_999_999) }, { ...row, id: 11, deceasedName: '検証　花子' }]);
  tx.caseAdministrativeFee.findMany.mockResolvedValue([fee, { ...fee, id: 51, caseId: 11 }]);
  tx.auditLog.createManyAndReturn.mockResolvedValue([{ id: 101, entityId: 11 }, { id: 100, entityId: 10 }]);
  await removeCases(tx as never, [10, 11], ME);
  expect(tx.inheritanceCase.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [10, 11] } } });
  expect(tx.auditLog.createManyAndReturn.mock.calls[0][0].data[0]).toEqual({
    entity: 'InheritanceCase', entityId: 10, action: 'DELETE', changedBy: ME,
    changes: [{ field: 'deceasedName', old: '検証　太郎', new: null }],
  });
  const copies = tx.deletedCase.createMany.mock.calls[0][0].data;
  expect(copies.map((copy: { auditLogId: number }) => copy.auditLogId)).toEqual([100, 101]);
  expect(copies[0].data).toMatchObject({ case: { id: 10, taxAmount: 999_999_999_999 }, caseAdministrativeFees: [fee] });
});

describe('元に戻す', () => {
  beforeEach(() => {
    tx.auditLog.findFirst.mockResolvedValue({ entityId: 10 });
    tx.auditLog.findMany.mockResolvedValue([{ id: 100, entityId: 10, action: 'DELETE' }]);
    tx.deletedCase.findUnique.mockResolvedValue({ id: 5, auditLogId: 100, data: { case: row, caseAdministrativeFees: [fee] } });
    tx.deletedCase.deleteMany.mockResolvedValue({ count: 1 });
    tx.inheritanceCase.create.mockImplementation(({ data }) => Promise.resolve({ id: data.id ?? 30 }));
    tx.assignee.findMany.mockResolvedValue([{ id: 1 }]);
  });

  it('元の番号と更新日時で作り、無くなった担当者・紹介元・料金表の項目だけ空にする', async () => {
    expect(await restoreDeletedCase(100, ME)).toBe(10);
    expect(tx.inheritanceCase.create.mock.calls[0][0].data).toMatchObject({
      id: 10, assigneeId: 1, internalReferrerId: null, referrerId: null, updatedAt: new Date(row.updatedAt),
    });
    expect(tx.caseAdministrativeFee.createMany.mock.calls[0][0].data).toEqual([{ ...fee, id: undefined, feeItemId: null }]);
    expect(tx.auditLog.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({ entityId: 10, action: 'RESTORE', changedBy: ME });
  });

  it('あとから消された相続人・関係者は、紐付けを外して戻す', async () => {
    const link = (id: number, personId: number) => ({ id, caseId: 10, personId, sortOrder: 0, memo: '' });
    tx.deletedCase.findUnique.mockResolvedValue({ id: 5, auditLogId: 100, data: { case: row, caseHeirs: [link(1, 7), link(2, 8)], caseRelatedParties: [link(3, 7)] } });
    tx.heirPerson.findMany.mockResolvedValue([{ id: 8 }]);
    expect(await restoreDeletedCase(100, ME)).toBe(10);
    expect(tx.caseHeir.createMany.mock.calls[0][0].data.map((created: { personId: number }) => created.personId)).toEqual([8]);
    expect(tx.caseRelatedParty.createMany).not.toHaveBeenCalled();
  });

  it('番号が別の案件に使われていたら新しい番号にし、明細と履歴も移す', async () => {
    tx.inheritanceCase.count.mockResolvedValue(1);
    expect(await restoreDeletedCase(100, ME)).toBe(30);
    expect(tx.inheritanceCase.create.mock.calls[0][0].data).not.toHaveProperty('id');
    expect(tx.caseAdministrativeFee.createMany.mock.calls[0][0].data[0].caseId).toBe(30);
    expect(tx.auditLog.updateMany).toHaveBeenCalledWith({
      where: { entity: 'InheritanceCase', entityId: 10, id: { gt: 0, lte: 100 } }, data: { entityId: 30 },
    });
  });

  it('控えが無い・同時に戻されたときは、案件を作らない', async () => {
    tx.deletedCase.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await restoreDeletedCase(100, ME)).toBeNull();
    tx.deletedCase.findUnique.mockResolvedValueOnce(null);
    expect(await restoreDeletedCase(100, ME)).toBeNull();
    expect(tx.inheritanceCase.create).not.toHaveBeenCalled();
  });
});

describe('完全に消す', () => {
  beforeEach(() => {
    tx.auditLog.findFirst.mockResolvedValue({ entityId: 10 });
    tx.auditLog.findMany.mockResolvedValue([{ id: 40, entityId: 10, action: 'DELETE' }, { id: 100, entityId: 10, action: 'DELETE' }]);
    tx.auditLog.deleteMany.mockResolvedValue({ count: 3 });
  });

  it('控えとその案件の履歴だけを消し、氏名の入らない記録を1行残す', async () => {
    expect(await purgeDeletedCase(100, ME)).toBe(true);
    expect(tx.deletedCase.deleteMany).toHaveBeenCalledWith({ where: { auditLogId: 100 } });
    // 同じ番号を前に使っていた案件（40 まで）の履歴には触らない
    expect(tx.auditLog.deleteMany).toHaveBeenCalledWith({ where: { entity: 'InheritanceCase', entityId: 10, id: { gt: 40, lte: 100 } } });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(tx.auditLog.create.mock.calls[0][0].data).toEqual({ entity: 'DeletedCase', entityId: 10, action: 'PURGE', changedBy: ME, changes: undefined });
  });

  it('もう元に戻した案件の履歴は消さない', async () => {
    tx.auditLog.findMany.mockResolvedValue([{ id: 100, entityId: 10, action: 'DELETE' }, { id: 101, entityId: 10, action: 'RESTORE' }]);
    expect(await purgeDeletedCase(100, ME)).toBe(false);
    expect(tx.auditLog.deleteMany).not.toHaveBeenCalled();
  });

  it('同時に消されていたら、記録を二重に残さない', async () => {
    tx.auditLog.deleteMany.mockResolvedValue({ count: 0 });
    expect(await purgeDeletedCase(100, ME)).toBe(false);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
});
