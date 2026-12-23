import { TAX_BRACKETS, BASIC_DEDUCTION, SHARE_RATIOS } from '../constants';
import type { HeirType } from '../types';

/** 代襲する直系卑属は対象外だが、甥・姪や祖父母は対象。 */
export function appliesInheritanceTaxSurcharge(type: HeirType): boolean {
  return type === 'sibling' || type === 'nephew_niece' || type === 'grandparent';
}

/** 法定相続分の割合を取得 */
export function getLegalShareRatios(hasSpouse: boolean, rank: number): { spouse: number; others: number } {
  if (hasSpouse) {
    const ratios = SHARE_RATIOS[rank];
    return ratios ? { spouse: ratios.spouse, others: ratios.others } : { spouse: 1.0, others: 0 };
  }
  return { spouse: 0, others: 1.0 };
}

/** 基礎控除額を計算 */
export function calculateBasicDeduction(totalHeirsCount: number): number {
  return totalHeirsCount > 0
    ? BASIC_DEDUCTION.BASE + (BASIC_DEDUCTION.PER_HEIR * totalHeirsCount)
    : BASIC_DEDUCTION.BASE;
}

/**
 * 法定取得額（万円未満切捨て）。割合は小数で持つので、7/10 などは 90 × 0.7 = 62.999… となり
 * そのまま切り捨てると1万円少なくなる。計算誤差だけを吸収してから切り捨てる。
 */
export function calculateLegalShareAmount(taxableAmount: number, ratio: number): number {
  return Math.floor(taxableAmount * ratio + 1e-6);
}

/** 法定相続分に対する税額を計算 */
export function calculateTaxForShare(shareAmount: number): number {
  if (shareAmount <= 0) return 0;
  const bracket = TAX_BRACKETS.find(b => shareAmount <= b.threshold) || TAX_BRACKETS[TAX_BRACKETS.length - 1];
  return Math.floor(Math.max(0, shareAmount * (bracket.rate / 100) - bracket.deduction));
}
