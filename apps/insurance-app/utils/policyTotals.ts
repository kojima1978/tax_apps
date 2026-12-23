import type { FamilyMember, Policy } from '@/types';
import {
  getActiveMonthlyPremium,
  getCurrentDeathBenefit,
  getIncomeProtectionDeathBenefitTotal,
  isExpired,
  withStartedContractAge,
} from '@/utils/analysisUtils';
import { allocatePercentage } from '@/utils/beneficiaryUtils';
import { calcCurrentAge } from '@/utils/dateUtils';

/**
 * 証券ごとの「現在の年齢」。保障や払込の終了年齢は被保険者の年齢で決まるので、
 * 本人の年齢で判定すると、配偶者の証券が早く（遅く）終わったことになる。
 * 被保険者の生年月日が無いときだけ本人の年齢で代える。
 */
export function getPolicyCurrentAge(
  policy: Policy,
  familyMembers: FamilyMember[],
  fallbackAge: number | null,
): number | null {
  const insured = familyMembers.find(member => member.id === policy.insuredId);
  return calcCurrentAge(insured?.birthDate ?? '') ?? fallbackAge;
}

/** 保障が終わった証券か。年齢が分からないうちは終わったことにしない。 */
export function isPolicyExpired(
  policy: Policy,
  familyMembers: FamilyMember[],
  fallbackAge: number | null,
): boolean {
  const age = getPolicyCurrentAge(policy, familyMembers, fallbackAge);
  return age !== null && isExpired(policy, age);
}

/** 今日時点の死亡保障額（収入保障は残り期間の総額）。年齢が分からなければ 0。 */
export function getPolicyCurrentDeathBenefit(
  policy: Policy,
  familyMembers: FamilyMember[],
  fallbackAge: number | null,
): number {
  const insured = familyMembers.find(member => member.id === policy.insuredId);
  const incomeTotal = getIncomeProtectionDeathBenefitTotal(policy, insured?.birthDate ?? '');
  if (incomeTotal !== null) return incomeTotal;
  const age = getPolicyCurrentAge(policy, familyMembers, fallbackAge);
  return age === null ? 0 : getCurrentDeathBenefit(policy, age);
}

/**
 * 受取人が今受け取れる死亡保障の合計。証券一覧と同じ額に受取割合を掛ける。
 * グラフ用に年齢を読み替えた証券ではなく、元の証券で数えること。
 */
export function sumCurrentDeathBenefitShares(
  shares: { policyId: string; percentage: number }[],
  policies: Policy[],
  familyMembers: FamilyMember[],
  fallbackAge: number | null,
): number {
  return shares.reduce((sum, share) => {
    const policy = policies.find(item => item.id === share.policyId);
    if (!policy) return sum;
    return sum + allocatePercentage(getPolicyCurrentDeathBenefit(policy, familyMembers, fallbackAge), share.percentage);
  }, 0);
}

export interface PolicyTotals {
  monthlyPremium: number;
  monthlyPremiumCount: number;
  deathBenefit: number;
  hospitalDaily: number;
  expiredCount: number;
}

/** 今も有効な証券だけの合計。上のカード・証券一覧・種類ごとの説明が同じ数字を出すための1か所。 */
export function calculatePolicyTotals(
  policies: Policy[],
  familyMembers: FamilyMember[],
  fallbackAge: number | null,
): PolicyTotals {
  return policies.reduce<PolicyTotals>((totals, policy) => {
    const premium = getActiveMonthlyPremium(policy, getPolicyCurrentAge(policy, familyMembers, fallbackAge));
    const expired = isPolicyExpired(policy, familyMembers, fallbackAge);
    return {
      monthlyPremium: totals.monthlyPremium + premium,
      monthlyPremiumCount: totals.monthlyPremiumCount + (premium > 0 ? 1 : 0),
      deathBenefit: totals.deathBenefit + getPolicyCurrentDeathBenefit(policy, familyMembers, fallbackAge),
      hospitalDaily: totals.hospitalDaily + (expired ? 0 : policy.hospDayDisease || 0),
      expiredCount: totals.expiredCount + (expired ? 1 : 0),
    };
  }, { monthlyPremium: 0, monthlyPremiumCount: 0, deathBenefit: 0, hospitalDaily: 0, expiredCount: 0 });
}

/**
 * グラフの横軸（本人の年齢）に合わせて、証券の年齢を本人の年齢へ読み替える。
 * 配偶者が3歳下なら、配偶者の60歳満了は本人63歳の位置に来る。
 */
export function alignPoliciesToHolderAge(
  policies: Policy[],
  familyMembers: FamilyMember[],
  holderAge: number,
): Policy[] {
  return policies.map(source => {
    const insuredAge = getPolicyCurrentAge(source, familyMembers, holderAge) ?? holderAge;
    const policy = withStartedContractAge(source, insuredAge);
    const offset = holderAge - insuredAge;
    if (offset === 0) return policy;
    const shift = (age: number) => (age === 999 ? age : age + offset);
    return {
      ...policy,
      contractAge: shift(policy.contractAge),
      paymentEndAge: shift(policy.paymentEndAge),
      policyEndAge: shift(policy.policyEndAge),
    };
  });
}
