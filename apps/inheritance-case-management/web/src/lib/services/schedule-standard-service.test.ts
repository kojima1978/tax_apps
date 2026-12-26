import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_SCHEDULE_WORKS } from '@/lib/schedule-plan';

const { tx } = vi.hoisted(() => ({
  tx: {
    $executeRaw: vi.fn(),
    scheduleStandard: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  },
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { ...tx, $transaction: (fn: (client: unknown) => unknown) => fn(tx) },
}));
import { getScheduleStandard, saveScheduleStandard } from './schedule-standard-service';

const works = INITIAL_SCHEDULE_WORKS.slice(0, 2);
const V1 = '2026-12-26T00:00:00.000Z';
const V2 = '2026-12-27T00:00:00.000Z';
const row = (updatedAt: string) => ({ id: 3, works, updatedAt: new Date(updatedAt) });

describe('標準工程の保存', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    tx.scheduleStandard.findFirst.mockResolvedValue(null);
    tx.scheduleStandard.create.mockResolvedValue(row(V1));
    tx.scheduleStandard.update.mockResolvedValue(row(V2));
  });

  it('まだ保存していなければ初期の内容、保存していればその内容を返す', async () => {
    expect(await getScheduleStandard()).toEqual({ works: INITIAL_SCHEDULE_WORKS, updatedAt: null });
    tx.scheduleStandard.findFirst.mockResolvedValue(row(V1));
    expect(await getScheduleStandard()).toEqual({ works, updatedAt: V1 });
  });

  it('初めては1行作り、2回目からは同じ行を直す', async () => {
    expect(await saveScheduleStandard({ works, updatedAt: null })).toEqual({ works, updatedAt: V1 });
    expect(tx.scheduleStandard.update).not.toHaveBeenCalled();
    tx.scheduleStandard.create.mockClear();
    tx.scheduleStandard.findFirst.mockResolvedValue(row(V1));
    expect(await saveScheduleStandard({ works, updatedAt: V1 })).toEqual({ works, updatedAt: V2 });
    expect(tx.scheduleStandard.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { works } });
    expect(tx.scheduleStandard.create).not.toHaveBeenCalled();
  });

  it('ほかの画面が先に保存していたら上書きしない', async () => {
    tx.scheduleStandard.findFirst.mockResolvedValue(row(V2));
    expect(await saveScheduleStandard({ works, updatedAt: V1 })).toBe('CONFLICT');
    expect(await saveScheduleStandard({ works, updatedAt: null })).toBe('CONFLICT');
    expect(tx.scheduleStandard.create).not.toHaveBeenCalled();
    expect(tx.scheduleStandard.update).not.toHaveBeenCalled();
  });
});
