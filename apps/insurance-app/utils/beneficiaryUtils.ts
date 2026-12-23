import type { BeneficiaryAllocation, Policy } from '@/types';

type BeneficiaryPolicy = Pick<Policy, 'beneficiaryId' | 'beneficiaryAllocations'>;

export function normalizeBeneficiaryAllocations(
  allocations: BeneficiaryAllocation[] | undefined,
  legacyBeneficiaryId = '',
): BeneficiaryAllocation[] {
  const byBeneficiary = new Map<string, number>();
  if (Array.isArray(allocations)) {
    allocations.forEach((allocation) => {
      const beneficiaryId = String(allocation?.beneficiaryId || '').trim();
      const percentage = Number(allocation?.percentage);
      if (!beneficiaryId || !Number.isFinite(percentage) || percentage <= 0) return;
      byBeneficiary.set(beneficiaryId, (byBeneficiary.get(beneficiaryId) || 0) + percentage);
    });
  }

  const normalized = [...byBeneficiary].map(([beneficiaryId, percentage]) => ({
    beneficiaryId,
    percentage,
  }));
  if (normalized.length > 0) return normalized;
  return legacyBeneficiaryId ? [{ beneficiaryId: legacyBeneficiaryId, percentage: 100 }] : [];
}

export function getBeneficiaryAllocations(policy: BeneficiaryPolicy): BeneficiaryAllocation[] {
  return normalizeBeneficiaryAllocations(policy.beneficiaryAllocations, policy.beneficiaryId);
}

/** 人数で割った割合。端数は最後の人に寄せて合計を 100% にする。 */
function splitEqually(count: number): number[] {
  const base = Math.floor(10000 / count) / 100;
  return Array.from({ length: count }, (_, index) => (
    index === count - 1 ? Number((100 - base * (count - 1)).toFixed(2)) : base
  ));
}

/**
 * 受取人を1人足す。割合が均等割りのままなら均等に割り直し、
 * 手で決めてあれば触らず、残りだけを新しい人に入れる（残りが無ければ 0＝入力待ち）。
 */
export function appendBeneficiary(
  allocations: BeneficiaryAllocation[],
  beneficiaryId: string,
): BeneficiaryAllocation[] {
  const equal = allocations.length === 0 ? [] : splitEqually(allocations.length);
  if (allocations.every((allocation, index) => allocation.percentage === equal[index])) {
    const next = splitEqually(allocations.length + 1);
    return [...allocations, { beneficiaryId, percentage: 0 }]
      .map((allocation, index) => ({ ...allocation, percentage: next[index] }));
  }
  const total = allocations.reduce((sum, allocation) => sum + allocation.percentage, 0);
  return [...allocations, { beneficiaryId, percentage: Number(Math.max(0, 100 - total).toFixed(2)) }];
}

export function getBeneficiaryAllocationTotal(policy: BeneficiaryPolicy): number {
  return getBeneficiaryAllocations(policy).reduce((sum, allocation) => sum + allocation.percentage, 0);
}

export function allocatePercentage(amount: number, percentage: number): number {
  return amount * percentage / 100;
}
