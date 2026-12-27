import { describe, expect, it } from 'vitest';
import { repairBackupRows } from './backup-integrity';

const branch = (id: number, companyId: number, name: string) => ({ id, companyId, name, active: true });
const referrer = (id: number, companyId: number, branchId: number | null, active = true) => ({ id, companyId, branchId, active });
const step = (id: number, caseId: number, stepId: string, sortOrder: number) => ({ id, caseId, stepId, sortOrder, name: `工程${id}`, memo: '備考' });

describe('repairBackupRows', () => {
  it('制約に合っているバックアップは変えない', () => {
    const data = {
      companyBranches: [branch(1, 1, '本店')],
      referrers: [referrer(1, 1, 1), referrer(2, 1, null)],
      cases: [{ id: 1, referrerId: 1 }],
      caseProgress: [step(1, 1, 'step-1', 0), step(2, 1, 'step-2', 1), step(3, 2, 'step-1', 0)],
    };
    expect(repairBackupRows(data)).toEqual(data);
  });

  it('別の会社の部門を指す紹介者は、自分の会社の同じ名前の部門へ付け替える（無ければ作る）', () => {
    const result = repairBackupRows({
      companyBranches: [branch(1, 1, '本店')],
      referrers: [referrer(1, 2, 1)],
      cases: [{ id: 1, referrerId: 1 }],
    });
    expect(result.companyBranches).toEqual([branch(1, 1, '本店'), branch(2, 2, '本店')]);
    expect(result.referrers).toEqual([referrer(1, 2, 2)]);
    expect(result.cases).toEqual([{ id: 1, referrerId: 1 }]);
  });

  it('付け替えで同じ紹介者が重なったら有効なほうへまとめ、案件も移す', () => {
    const result = repairBackupRows({
      companyBranches: [branch(1, 1, '本店'), branch(2, 2, '本店')],
      referrers: [referrer(1, 2, 1, false), referrer(2, 2, 2), referrer(3, 2, null)],
      cases: [{ id: 1, referrerId: 1 }, { id: 2, referrerId: 2 }, { id: 3, referrerId: null }],
    });
    expect(result.referrers).toEqual([referrer(2, 2, 2), referrer(3, 2, null)]);
    expect(result.cases).toEqual([{ id: 1, referrerId: 2 }, { id: 2, referrerId: 2 }, { id: 3, referrerId: null }]);
  });

  it('同じ案件で重なった工程は、行を残して2行目以降の工程 ID だけを変える', () => {
    const result = repairBackupRows({ caseProgress: [step(5, 1, 'a', 1), step(6, 1, 'a', 0), step(7, 2, 'a', 0)] });
    expect(result.caseProgress).toEqual([{ ...step(5, 1, 'a', 1), stepId: 'dup-5' }, step(6, 1, 'a', 0), step(7, 2, 'a', 0)]);
  });
});
