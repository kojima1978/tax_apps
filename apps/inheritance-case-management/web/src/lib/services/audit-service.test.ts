import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auditLog, deletedCase } = vi.hoisted(() => ({
  auditLog: { findMany: vi.fn(), findFirst: vi.fn() },
  deletedCase: { findMany: vi.fn() },
}));
vi.mock('@/lib/prisma', () => ({ prisma: { auditLog, deletedCase } }));
import { getDeletedCaseLogs, getDeletedCases } from './audit-service';

const changedAt = new Date('2026-12-30T00:00:00.000Z');
const log = (id: number, entityId: number, action: 'DELETE' | 'RESTORE', extra = {}) =>
  ({ id, entityId, action, changedBy: null, changedAt, changes: null, ...extra });

describe('削除した案件の履歴', () => {
  beforeEach(() => vi.resetAllMocks());

  it('被相続人・削除した人・日時と、元に戻せるかを新しい順に出す', async () => {
    auditLog.findMany.mockResolvedValue([
      log(4, 1, 'DELETE'),
      log(9, 2, 'DELETE', { changedBy: '検証　操作者', changes: [{ field: 'deceasedName', old: '検証　太郎', new: null }] }),
    ]);
    deletedCase.findMany.mockResolvedValue([{ auditLogId: 9 }]);
    const deletedAt = changedAt.toISOString();
    expect(await getDeletedCases()).toEqual([
      { logId: 9, deceasedName: '検証　太郎', deletedBy: '検証　操作者', deletedAt, canRestore: true },
      { logId: 4, deceasedName: null, deletedBy: null, deletedAt, canRestore: false },
    ]);
  });

  it('元に戻した削除は出さず、その後にまた消した分は出す', async () => {
    auditLog.findMany.mockResolvedValue([
      log(1, 7, 'DELETE'), log(2, 8, 'DELETE'), log(3, 7, 'RESTORE'), log(4, 8, 'RESTORE'), log(5, 8, 'DELETE'),
    ]);
    deletedCase.findMany.mockResolvedValue([]);
    expect((await getDeletedCases()).map(({ logId }) => logId)).toEqual([5]);
  });

  it('同じ番号が使い回されていても、前に消した案件と後の案件の履歴を混ぜない', async () => {
    auditLog.findFirst.mockResolvedValue({ entityId: 7 });
    auditLog.findMany.mockResolvedValueOnce([log(12, 7, 'DELETE'), log(20, 7, 'DELETE')]);
    await getDeletedCaseLogs(20);
    expect(auditLog.findMany.mock.calls[1][0].where).toEqual({ entity: 'InheritanceCase', entityId: 7, id: { gt: 12, lte: 20 } });
  });

  it('元に戻したあとにまた消した案件は、最初の作成からの履歴を出す', async () => {
    auditLog.findFirst.mockResolvedValue({ entityId: 7 });
    auditLog.findMany.mockResolvedValueOnce([log(12, 7, 'DELETE'), log(13, 7, 'RESTORE'), log(20, 7, 'DELETE')]);
    await getDeletedCaseLogs(20);
    expect(auditLog.findMany.mock.calls[1][0].where.id).toEqual({ gt: 0, lte: 20 });
  });

  it('削除の履歴でない番号と、もう元に戻した番号は null', async () => {
    auditLog.findFirst.mockResolvedValueOnce(null);
    expect(await getDeletedCaseLogs(1)).toBeNull();
    expect(auditLog.findMany).not.toHaveBeenCalled();
    auditLog.findFirst.mockResolvedValueOnce({ entityId: 7 });
    auditLog.findMany.mockResolvedValueOnce([log(12, 7, 'DELETE'), log(13, 7, 'RESTORE')]);
    expect(await getDeletedCaseLogs(12)).toBeNull();
  });
});
