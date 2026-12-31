import { beforeEach, describe, expect, it, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  company: { findUnique: vi.fn(), update: vi.fn() },
  companyBranch: { findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
  referrer: { findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
  inheritanceCase: { updateMany: vi.fn() },
  $executeRaw: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } }));

import { MergeError, mergeCompanies } from './merge-service';

type Row = { id: number; active: boolean };
/** 会社1を会社2へ統合する。部門はどちらも「本店」、紹介者は部門ごとに1人 */
function setup(source: { active: boolean }, target: { active: boolean }) {
  const byCompany = (first: Row, second: Row) => ({ where }: { where: { companyId: number } }) =>
    Promise.resolve([where.companyId === 1 ? first : second]);
  tx.company.findUnique.mockImplementation(({ where }) => Promise.resolve({ id: where.id, name: `会社${where.id}` }));
  tx.companyBranch.findMany.mockImplementation(byCompany(
    { id: 10, name: '本店', ...source } as Row, { id: 20, name: '本店', ...target } as Row));
  tx.referrer.findMany.mockImplementation(byCompany(
    { id: 100, branchId: 10, ...source } as Row, { id: 200, branchId: 20, ...target } as Row));
  tx.inheritanceCase.updateMany.mockResolvedValue({ count: 3 });
}

describe('mergeCompanies', () => {
  beforeEach(() => vi.clearAllMocks());

  it('統合先の同じ名前の部門が無効でも、そこへまとめて有効に戻す', async () => {
    setup({ active: true }, { active: false });
    const result = await mergeCompanies(1, 2);
    expect(result).toMatchObject({ branchesMerged: 1, branchesMoved: 0, referrersMoved: 1, casesReassigned: 3 });
    expect(tx.companyBranch.update.mock.calls).toEqual([[{ where: { id: 20 }, data: { active: true } }]]);
    expect(tx.referrer.update.mock.calls).toEqual([[{ where: { id: 200 }, data: { active: true } }]]);
    expect(tx.companyBranch.delete).toHaveBeenCalledWith({ where: { id: 10 } });
    // 削除した案件の控えの紹介元も付け替える
    expect(tx.$executeRaw.mock.calls[0].slice(1)).toEqual([200, 100]);
  });

  it('同じ会社・見つからない会社は、画面へそのまま返せる理由で断る', async () => {
    await expect(mergeCompanies(1, 1)).rejects.toBeInstanceOf(MergeError);
    tx.company.findUnique.mockResolvedValue(null);
    await expect(mergeCompanies(1, 2)).rejects.toBeInstanceOf(MergeError);
  });

  it('統合元が無効なら、統合先の有効・無効は変えない', async () => {
    setup({ active: false }, { active: false });
    await mergeCompanies(1, 2);
    expect(tx.companyBranch.update).not.toHaveBeenCalled();
    expect(tx.referrer.update).not.toHaveBeenCalled();
  });
});
