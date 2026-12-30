import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auditLog } = vi.hoisted(() => ({ auditLog: { findMany: vi.fn(), findFirst: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({ prisma: { auditLog } }));
import { getDeletedCaseLogs, getDeletedCases } from './audit-service';

const changedAt = new Date('2026-12-30T00:00:00.000Z');

describe('削除した案件の履歴', () => {
  beforeEach(() => vi.resetAllMocks());

  it('削除の履歴から、被相続人・削除した人・日時を出す', async () => {
    auditLog.findMany.mockResolvedValue([
      { id: 9, changedBy: '検証　操作者', changedAt, changes: [{ field: 'deceasedName', old: '検証　太郎', new: null }] },
      { id: 4, changedBy: null, changedAt, changes: null },
    ]);
    expect(await getDeletedCases()).toEqual([
      { logId: 9, deceasedName: '検証　太郎', deletedBy: '検証　操作者', deletedAt: changedAt.toISOString() },
      { logId: 4, deceasedName: null, deletedBy: null, deletedAt: changedAt.toISOString() },
    ]);
  });

  it('同じ番号が使い回されていても、前に消した案件と後の案件の履歴を混ぜない', async () => {
    auditLog.findFirst.mockResolvedValueOnce({ id: 20, entityId: 7 }).mockResolvedValueOnce({ id: 12 });
    await getDeletedCaseLogs(20);
    expect(auditLog.findMany.mock.calls[0][0].where).toEqual({ entity: 'InheritanceCase', entityId: 7, id: { gt: 12, lte: 20 } });
  });

  it('削除の履歴でない番号は null', async () => {
    auditLog.findFirst.mockResolvedValue(null);
    expect(await getDeletedCaseLogs(1)).toBeNull();
    expect(auditLog.findMany).not.toHaveBeenCalled();
  });
});
