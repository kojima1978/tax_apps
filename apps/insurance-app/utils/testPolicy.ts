import type { FamilyMember, Policy } from '@/types';

/** テスト用の証券。既定は「終身保険・死亡保障1,000万円・月払1万円・65歳払済」。 */
export function makePolicy(overrides: Partial<Policy> = {}): Policy {
  return {
    id: 'policy-1',
    companyName: 'A生命',
    policyType: '終身保険',
    policyNumber: '123',
    contractDate: '2010-04-01',
    contractAge: 40,
    insuredId: 'self',
    beneficiaryId: 'spouse',
    deathBenefitDisease: 10_000_000,
    deathBenefitAccident: 0,
    hospDayDisease: 0,
    hospDayAccident: 0,
    diagnosisBenefit: 0,
    policyEndAge: 999,
    paymentFrequency: 'monthly',
    premiumAmount: 10_000,
    paymentEndAge: 65,
    annualPremium: 120_000,
    maturityBenefit: 0,
    ...overrides,
  };
}

/** 今日ちょうど age 歳になる家族。 */
export function makeMember(id: string, age: number, today: string, relationship = '本人'): FamilyMember {
  const [year, ...monthDay] = today.split('-');
  return {
    id,
    name: id,
    relationship,
    birthDate: [Number(year) - age, ...monthDay].join('-'),
    gender: 'male',
  } as FamilyMember;
}
