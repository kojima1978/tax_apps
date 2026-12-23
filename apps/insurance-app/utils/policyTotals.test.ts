import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzePolicy, analyzePortfolio } from './analysisUtils';
import { alignPoliciesToHolderAge, calculatePolicyTotals, getPolicyCurrentAge, isPolicyExpired, sumCurrentDeathBenefitShares } from './policyTotals';
import { makeMember, makePolicy } from './testPolicy';

const TODAY = '2026-06-15';
const family = [makeMember('self', 62, TODAY), makeMember('spouse', 58, TODAY, '配偶者')];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T03:00:00Z`));
});
afterEach(() => vi.useRealTimers());

describe('証券の現在の年齢', () => {
  it('被保険者の年齢で終了を判定する（本人の年齢ではない）', () => {
    const term = { policyType: '定期保険' as const, policyEndAge: 60 };
    expect(isPolicyExpired(makePolicy({ ...term, insuredId: 'self' }), family, 62)).toBe(true);
    expect(isPolicyExpired(makePolicy({ ...term, insuredId: 'spouse' }), family, 62)).toBe(false);
  });

  it('被保険者の生年月日が無ければ本人の年齢で代え、それも無ければ終わったことにしない', () => {
    const unknown = makePolicy({ insuredId: 'nobody', policyType: '定期保険', policyEndAge: 60 });
    expect(getPolicyCurrentAge(unknown, family, 62)).toBe(62);
    expect(isPolicyExpired(unknown, family, null)).toBe(false);
  });
});

describe('calculatePolicyTotals', () => {
  it('保障が終わった証券は死亡保障・入院日額・保険料のどれにも入れない', () => {
    const totals = calculatePolicyTotals([
      makePolicy(),
      makePolicy({ id: 'expired', policyType: '定期保険', policyEndAge: 60, paymentEndAge: 60, hospDayDisease: 5_000 }),
      makePolicy({ id: 'medical', policyType: '医療保険', deathBenefitDisease: 0, hospDayDisease: 10_000, paymentFrequency: 'single' }),
    ], family, 62);
    expect(totals).toEqual({
      monthlyPremium: 10_000,
      monthlyPremiumCount: 1,
      deathBenefit: 10_000_000,
      hospitalDaily: 10_000,
      expiredCount: 1,
    });
  });
});

describe('alignPoliciesToHolderAge', () => {
  it('4歳下の配偶者の60歳満了は、本人の64歳に来る。終身はそのまま', () => {
    const [aligned] = alignPoliciesToHolderAge([makePolicy({ insuredId: 'spouse', paymentEndAge: 60 })], family, 62);
    expect(aligned.paymentEndAge).toBe(64);
    expect(aligned.contractAge).toBe(44);
    expect(aligned.policyEndAge).toBe(999);
  });

  it('本人の証券は変えない', () => {
    const policy = makePolicy();
    expect(alignPoliciesToHolderAge([policy], family, 62)[0]).toBe(policy);
  });
});

describe('収入保障の受取総額', () => {
  it('評価の文・メモの文・合計が同じ月数で数えた金額になる', () => {
    // 65歳まで2年6か月 = 30か月 × 10万円
    const policy = makePolicy({ policyType: '収入保障保険', policyEndAge: 65, deathBenefitDisease: 100_000 });
    const birthDate = '1963-12-15';
    const analysis = analyzePolicy(policy, 62, birthDate);
    const total = calculatePolicyTotals([policy], [{ ...family[0], birthDate }], 62).deathBenefit;

    expect(total).toBe(3_000_000);
    expect(analysis.currentDeathBenefit).toBe(total);
    expect(analysis.evaluations.find(item => item.label === '保障充足度')?.text).toContain('300万円');
    expect(analysis.consultantNote).toContain('約300万円');
  });
});

describe('契約年齢が今の年齢より上に入っている証券', () => {
  const wrong = makePolicy({ insuredId: 'spouse', contractAge: 70, contractDate: '2017-02-01' });

  it('契約日を過ぎていれば、合計にもグラフにも今の時点から入る', () => {
    expect(calculatePolicyTotals([wrong], family, 62).deathBenefit).toBe(10_000_000);
    expect(alignPoliciesToHolderAge([wrong], family, 62)[0].contractAge).toBe(62);
  });

  it('契約日がこれからなら、まだ入れない', () => {
    const future = { ...wrong, contractDate: '2030-04-01' };
    expect(calculatePolicyTotals([future], family, 62).deathBenefit).toBe(0);
  });
});

describe('sumCurrentDeathBenefitShares', () => {
  it('受取人ごとの額を足すと、証券一覧の合計と同じになる', () => {
    const policies = [
      makePolicy({ id: 'life' }),
      makePolicy({ id: 'income', policyType: '収入保障保険', insuredId: 'spouse', policyEndAge: 65, deathBenefitDisease: 100_000 }),
    ];
    const members = [family[0], { ...family[1], birthDate: '1967-12-15' }];
    const sum = (shares: { policyId: string; percentage: number }[]) => sumCurrentDeathBenefitShares(shares, policies, members, 62);
    const first = sum([{ policyId: 'life', percentage: 70 }, { policyId: 'income', percentage: 100 }]);
    const second = sum([{ policyId: 'life', percentage: 30 }]);

    // 65歳（2032年12月）まで6年6か月 = 78か月 × 10万円
    expect(first).toBe(7_000_000 + 7_800_000);
    expect(first + second).toBe(calculatePolicyTotals(policies, members, 62).deathBenefit);
  });
});

describe('analyzePortfolio', () => {
  it('証券ごとの年齢で有効かどうかを見る', () => {
    const medical = makePolicy({ policyType: '医療保険', insuredId: 'spouse', policyEndAge: 60, hospDayDisease: 5_000 });
    const gap = (age: number) => analyzePortfolio([medical], () => age).some(insight => insight.text.includes('有効な医療保険がありません'));
    expect(gap(58)).toBe(false);
    expect(gap(62)).toBe(true);
  });
});
