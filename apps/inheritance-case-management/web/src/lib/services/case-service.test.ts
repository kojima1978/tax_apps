import { beforeEach, describe, expect, it, vi } from 'vitest';

const { tx } = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(),
    inheritanceCase: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
    auditLog: { create: vi.fn(), createMany: vi.fn() },
  },
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: (fn: (client: unknown) => unknown) => fn(tx) },
}));
import { bulkDeleteCases, deleteCase, updateCase } from './case-service';

const ME = '検証　操作者';
const V1 = '2026-12-26T00:00:00.000Z';
const V2 = '2026-12-27T00:00:00.000Z';
const row = (patch: object = {}) => ({
  id: 10, deceasedName: '検証　太郎', dateOfDeath: new Date(V1), status: '見積中',
  taxAmount: BigInt(0), propertyValue: BigInt(100), feeAmount: 0, estimateAmount: 0, updatedAt: new Date(V1), ...patch,
});

beforeEach(() => {
  vi.resetAllMocks();
  tx.$queryRaw.mockResolvedValue([{ id: 10 }]);
  tx.inheritanceCase.findUnique.mockResolvedValue(row());
});

describe('案件の保存', () => {
  it('21億円を超える遺産総額を、数値のまま返して履歴にも残す', async () => {
    tx.inheritanceCase.update.mockResolvedValue(row({ propertyValue: BigInt(3_000_000_000) }));
    const saved = await updateCase(10, { propertyValue: 3_000_000_000, updatedAt: V1 }, ME);
    expect(JSON.parse(JSON.stringify(saved))).toMatchObject({ propertyValue: 3_000_000_000, taxAmount: 0 });
    expect(tx.auditLog.create.mock.calls[0][0].data.changes).toEqual([
      { field: 'propertyValue', old: 100, new: 3_000_000_000 },
    ]);
    expect(tx.auditLog.create.mock.calls[0][0].data.changedBy).toBe(ME);
  });

  it('操作者が未選択でも保存し、変更した人は空で残す', async () => {
    tx.inheritanceCase.update.mockResolvedValue(row({ propertyValue: BigInt(200) }));
    await updateCase(10, { propertyValue: 200, updatedAt: V1 }, null);
    expect(tx.auditLog.create.mock.calls[0][0].data.changedBy).toBeNull();
  });

  it('案件の行を押さえてから版を比べる', async () => {
    tx.inheritanceCase.update.mockResolvedValue(row());
    await updateCase(10, { updatedAt: V1 }, ME);
    expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.inheritanceCase.findUnique.mock.invocationCallOrder[0]);
  });

  it('先に保存されていたら上書きしない', async () => {
    tx.inheritanceCase.findUnique.mockResolvedValue(row({ updatedAt: new Date(V2) }));
    await expect(updateCase(10, { updatedAt: V1 }, ME)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(tx.inheritanceCase.update).not.toHaveBeenCalled();
  });
});

describe('案件の削除', () => {
  it('氏名と変更した人を履歴に残す', async () => {
    await deleteCase(10, ME);
    expect(tx.auditLog.create.mock.calls[0][0].data).toEqual({
      entity: 'InheritanceCase', entityId: 10, action: 'DELETE', changedBy: ME,
      changes: [{ field: 'deceasedName', old: '検証　太郎', new: null }],
    });
  });
});

describe('案件の一括削除', () => {
  it('実際に消した案件だけ、1件ずつ氏名つきの削除履歴を残す', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 10, deceasedName: '検証　太郎' }, { id: 11, deceasedName: '検証　花子' }]);
    expect(await bulkDeleteCases([10, 11, 99], ME)).toBe(2);
    expect(tx.inheritanceCase.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [10, 11] } } });
    expect(tx.auditLog.createMany.mock.calls[0][0].data).toEqual([
      { entity: 'InheritanceCase', entityId: 10, action: 'DELETE', changedBy: ME, changes: [{ field: 'deceasedName', old: '検証　太郎', new: null }] },
      { entity: 'InheritanceCase', entityId: 11, action: 'DELETE', changedBy: ME, changes: [{ field: 'deceasedName', old: '検証　花子', new: null }] },
    ]);
  });

  it('対象が残っていなければ何もしない', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    expect(await bulkDeleteCases([99], ME)).toBe(0);
    expect(await bulkDeleteCases([], ME)).toBe(0);
    expect(tx.inheritanceCase.deleteMany).not.toHaveBeenCalled();
    expect(tx.auditLog.createMany).not.toHaveBeenCalled();
  });
});
