import { describe, expect, it } from 'vitest';
import type { Policy } from '@/types';
import { describePolicy, findSaveIssues } from './policyValidation';
import { makeMember, makePolicy } from './testPolicy';

const family = [makeMember('self', 62, '2026-06-15'), makeMember('spouse', 58, '2026-06-15', '配偶者')];
const agency = { name: '', representative: '', phone: '' };
const issuesOf = (policies: Policy[], usdJpyRate = 0) =>
  findSaveIssues(family, policies, agency, { usdJpyRate, asOfDate: '' } as unknown as Parameters<typeof findSaveIssues>[3]);

describe('保存前の確認', () => {
  it('そろっていれば何も出さない', () => {
    expect(issuesOf([makePolicy()])).toEqual([]);
  });

  it('どの証券かを名指しし、開くための ID を付け、複数あれば全部返す', () => {
    const issues = issuesOf([
      makePolicy({ id: 'a', companyName: '' }),
      makePolicy({ id: 'ok' }),
      makePolicy({ id: 'b', deathBenefitDisease: 0 }),
    ]);
    expect(issues).toEqual([
      { policyId: 'a', message: '会社名未入力 終身保険（証券番号 123）：保険会社が未入力です' },
      { policyId: 'b', message: 'A生命 終身保険（証券番号 123）：死亡保障額が必要です' },
    ]);
  });

  it('ドル建ての証券があるのに為替レートが無ければ知らせる', () => {
    const usd = [makePolicy({ currency: 'USD' })];
    expect(issuesOf(usd)).toHaveLength(1);
    expect(issuesOf(usd, 150)).toEqual([]);
  });

  it('証券番号が無ければ括弧ごと省く', () => {
    expect(describePolicy(makePolicy({ policyNumber: '' }))).toBe('A生命 終身保険');
  });
});
