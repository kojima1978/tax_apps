import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultScheduleSteps, INITIAL_SCHEDULE_WORKS } from '@/lib/schedule-plan';

const { tx } = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(),
    caseSchedule: { findUnique: vi.fn(), upsert: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { $transaction: (fn: (client: unknown) => unknown) => fn(tx) },
}));
import { saveCaseSchedule } from './case-schedule-service';

const steps = createDefaultScheduleSteps(INITIAL_SCHEDULE_WORKS);
const content = { addressee: '相続人各位', startMonth: '2026-12', currentStepId: steps[0].id, steps };
const row = (updatedAt: string) => ({ ...content, updatedAt: new Date(updatedAt) });
const V1 = '2026-12-26T00:00:00.000Z';
const V2 = '2026-12-27T00:00:00.000Z';

describe('工程表の保存', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: 10 }]);
    tx.caseSchedule.findUnique.mockResolvedValue(null);
    tx.caseSchedule.upsert.mockResolvedValue(row(V2));
  });

  it('初めての保存は新しい版を返し、変更履歴に残す', async () => {
    expect(await saveCaseSchedule(10, { ...content, updatedAt: null }, '検証　操作者')).toEqual({ ...content, updatedAt: V2 });
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({
      entityId: 10, changedBy: '検証　操作者', changes: [{ field: 'schedule', old: null, new: steps.length }],
    });
  });

  it('開いたときの版のままなら上書きする', async () => {
    tx.caseSchedule.findUnique.mockResolvedValue(row(V1));
    expect(await saveCaseSchedule(10, { ...content, updatedAt: V1 }, '検証　操作者')).toMatchObject({ updatedAt: V2 });
  });

  it('ほかの画面が先に保存していたら上書きしない', async () => {
    tx.caseSchedule.findUnique.mockResolvedValue(row(V2));
    expect(await saveCaseSchedule(10, { ...content, updatedAt: V1 }, '検証　操作者')).toBe('CONFLICT');
    expect(await saveCaseSchedule(10, { ...content, updatedAt: null }, '検証　操作者')).toBe('CONFLICT');
    expect(tx.caseSchedule.upsert).not.toHaveBeenCalled();
  });

  it('案件が無ければ保存しない', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    expect(await saveCaseSchedule(10, { ...content, updatedAt: null }, '検証　操作者')).toBe('NOT_FOUND');
    expect(tx.caseSchedule.upsert).not.toHaveBeenCalled();
  });
});
