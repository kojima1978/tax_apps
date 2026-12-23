import { describe, expect, it } from 'vitest';
import type { Heir, HeirComposition } from '../types';
import { formatFraction } from './formatters';
import { compositionSignature, setHalfSibling, setHeirDeceased, setRepresentativeCount } from './heirComposition';
import { getBeneficiaryOptions, getEffectiveHeirShares, getHeirInfo } from './heirUtils';
import { calculateSplitTax } from './splitCalculator';
import { calculateDetailedInheritanceTax } from './taxCalculator';
import { buildTableConditionLabel } from './tableConditionLabel';
import { buildTaxTableRows } from './taxTableRows';

const base: HeirComposition = {
  hasSpouse: true,
  selectedRank: 'rank1',
  rank1Children: [],
  rank2Ascendants: [],
  rank3Siblings: [],
};

const heir = (id: string, type: Heir['type']): Heir => ({ id, type });
const deceased = (id: string, type: Heir['type'], representatives: Heir[] = []): Heir => ({
  id, type, isDeceased: true, representatives,
});

describe('特殊な相続構成の相続分と税額（万円）', () => {
  it('配偶者・存命の子・孫2人は 1/2・1/4・1/8・1/8。代襲する孫は2割加算なし', () => {
    const composition = { ...base, rank1Children: [
      heir('child1', 'child'),
      deceased('child2', 'child', [heir('grandchild1', 'grandchild'), heir('grandchild2', 'grandchild')]),
    ] };
    const result = calculateDetailedInheritanceTax(10_200, composition, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([1 / 2, 1 / 4, 1 / 8, 1 / 8]);
    expect(result.heirBreakdowns.map((b) => b.taxOnShare)).toEqual([310, 130, 60, 60]);
    expect(result.heirBreakdowns.map((b) => b.surchargeAmount)).toEqual([0, 0, 0, 0]);
    expect(result).toMatchObject({ basicDeduction: 5_400, totalTax: 560, totalFinalTax: 280 });
    expect(calculateSplitTax(10_200, composition, [5_100, 2_550, 1_275, 1_275])).toMatchObject({
      totalTax: 560, finalTaxes: [0, 140, 70, 70],
    });
  });

  it('配偶者なしで複数の代襲枝がある場合は枝単位で均分し、代襲者がいない死亡者を除外する', () => {
    const composition = { ...base, hasSpouse: false, rank1Children: [
      deceased('child1', 'child', [heir('a', 'grandchild'), heir('b', 'grandchild')]),
      deceased('child2', 'child'),
      deceased('child3', 'child', [heir('c', 'grandchild')]),
    ] };
    expect(getEffectiveHeirShares(composition).map((entry) => entry.ratio)).toEqual([1 / 4, 1 / 4, 1 / 2]);
    expect(getBeneficiaryOptions(composition)).toEqual([
      { id: 'a', label: '孫1（子1の代襲）' },
      { id: 'b', label: '孫2（子1の代襲）' },
      { id: 'c', label: '孫3（子3の代襲）' },
    ]);
    const result = calculateDetailedInheritanceTax(9_600, composition, { mode: 'legal' });
    expect(result).toMatchObject({ basicDeduction: 4_800, totalTax: 570, totalFinalTax: 570 });
  });

  it('第2順位で親2人なら配偶者2/3・親は各1/6。親がいるときは祖父母を数えない', () => {
    const composition: HeirComposition = { ...base, selectedRank: 'rank2', rank2Ascendants: [
      heir('p1', 'parent'), heir('p2', 'parent'), heir('gp', 'grandparent'),
    ] };
    const result = calculateDetailedInheritanceTax(10_200, composition, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([2 / 3, 1 / 6, 1 / 6]);
    expect(result.heirBreakdowns.map((b) => b.taxOnShare)).toEqual([520, 90, 90]);
    expect(result.heirBreakdowns.map((b) => b.surchargeAmount)).toEqual([0, 0, 0]);
    expect(result).toMatchObject({ basicDeduction: 4_800, totalTax: 700, totalFinalTax: 233 });
  });

  it('第2順位で親1人なら配偶者2/3・親1/3。配偶者なしなら親が全額', () => {
    const composition: HeirComposition = { ...base, selectedRank: 'rank2', rank2Ascendants: [heir('p', 'parent')] };
    const result = calculateDetailedInheritanceTax(10_200, composition, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([2 / 3, 1 / 3]);
    expect(result).toMatchObject({ basicDeduction: 4_200, totalTax: 850, totalFinalTax: 283 });
    const alone = calculateDetailedInheritanceTax(10_200, { ...composition, hasSpouse: false }, { mode: 'legal' });
    expect(alone.heirBreakdowns[0]).toMatchObject({ legalShareRatio: 1, surchargeAmount: 0 });
    expect(alone).toMatchObject({ basicDeduction: 3_600, totalTax: 1_280, totalFinalTax: 1_280 });
  });

  it('第3順位の甥姪は枝の持分を分け、早見表でも按分した後に兄弟姉妹と甥姪へ加算する', () => {
    const composition: HeirComposition = { ...base, selectedRank: 'rank3', rank3Siblings: [
      heir('s1', 'sibling'), deceased('s2', 'sibling', [heir('a', 'nephew_niece'), heir('b', 'nephew_niece')]),
    ] };
    const result = calculateDetailedInheritanceTax(10_200, composition, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([3 / 4, 1 / 8, 1 / 16, 1 / 16]);
    expect(result.heirBreakdowns.map((b) => b.surchargeAmount)).toEqual([0, 16, 8, 8]);
    expect(result).toMatchObject({ basicDeduction: 5_400, totalTax: 640, totalFinalTax: 192 });
    expect(buildTaxTableRows(composition, [10_200])[0].primary).toMatchObject({
      basicDeduction: 5_400, totalTax: 672, taxAfterSpouseDeduction: 192,
    });
    const alone = calculateDetailedInheritanceTax(9_600, { ...composition, hasSpouse: false }, { mode: 'legal' });
    expect(alone.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([1 / 2, 1 / 4, 1 / 4]);
    expect(alone).toMatchObject({ basicDeduction: 4_800, totalTax: 570, totalFinalTax: 683 });
  });

  it('第2順位に祖父母だけがいる既存データでは祖父母を2割加算の対象にする', () => {
    const composition: HeirComposition = { ...base, selectedRank: 'rank2', rank2Ascendants: [heir('gp', 'grandparent')] };
    const result = calculateDetailedInheritanceTax(10_200, composition, { mode: 'legal' });
    expect(result.heirBreakdowns[1]).toMatchObject({ type: 'grandparent', surchargeAmount: 56 });
    expect(result.totalFinalTax).toBe(339);
  });

  it('人数が多い代襲相続の小さな持分も正しい分数で表示する', () => {
    expect(formatFraction(1 / 120)).toBe('1/120');
    expect(formatFraction(1 / 1600)).toBe('1/1600');
    expect(formatFraction(1 / 16000)).toBe('1/16000');
  });

  it('半血の兄弟姉妹の枝は全血の半分を取得し、甥姪がその取分を均分する', () => {
    const composition: HeirComposition = { ...base, selectedRank: 'rank3', rank3Siblings: [
      heir('full', 'sibling'), deceased('half', 'sibling', [heir('a', 'nephew_niece'), heir('b', 'nephew_niece')]),
    ] };
    const changed = setHalfSibling(composition, 'half', true);
    expect(compositionSignature(changed)).not.toBe(compositionSignature(composition));
    expect(buildTableConditionLabel(changed)).toContain('兄弟姉妹2（父母の一方のみが同じ）');
    const result = calculateDetailedInheritanceTax(19_800, changed, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([3 / 4, 1 / 6, 1 / 24, 1 / 24]);
    expect(result.heirBreakdowns.map((b) => b.surchargeAmount)).toEqual([0, 101, 25, 25]);
    expect(result).toMatchObject({ basicDeduction: 5_400, totalTax: 3_050, totalFinalTax: 913 });
    expect(buildTaxTableRows(changed, [19_800])[0].primary.taxAfterSpouseDeduction).toBe(913);
    expect(getEffectiveHeirShares(setHalfSibling(changed, 'full', true)).map((b) => b.ratio)).toEqual([1 / 2, 1 / 4, 1 / 4]);
  });

  it('子と孫が死亡するとひ孫が孫の枝を再代襲し、2割加算なしで計算する', () => {
    const composition: HeirComposition = { ...base, rank1Children: [
      heir('child1', 'child'), deceased('child2', 'child', [heir('gc1', 'grandchild'), heir('gc2', 'grandchild')]),
    ] };
    const withDeceasedGrandchild = setHeirDeceased(composition, 'rank1Children', 'gc2', true, 'grandchild');
    const changed = setRepresentativeCount(withDeceasedGrandchild, 'rank1Children', 'gc2', 'grandchild', 2);
    expect(compositionSignature(changed)).not.toBe(compositionSignature(composition));
    expect(getBeneficiaryOptions(changed).map(({ label }) => label)).toContain('ひ孫1（子2 → 孫2の再代襲）');
    expect(buildTableConditionLabel(changed)).toContain('孫2（死亡）→ひ孫2人が再代襲');
    const result = calculateDetailedInheritanceTax(15_600, changed, { mode: 'legal' });
    expect(result.heirBreakdowns.map((b) => b.legalShareRatio)).toEqual([1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 16]);
    expect(result.heirBreakdowns.map((b) => b.surchargeAmount)).toEqual([0, 0, 0, 0, 0]);
    expect(result).toMatchObject({ basicDeduction: 6_000, totalTax: 1_320, totalFinalTax: 660 });

    const removed = setRepresentativeCount(changed, 'rank1Children', 'gc2', 'grandchild', 0);
    expect(getHeirInfo(removed).totalHeirsCount).toBe(3);
    expect(getEffectiveHeirShares(removed).map(({ id, ratio }) => [id, ratio])).toEqual([['child1', 1 / 2], ['gc1', 1 / 2]]);
  });

  it('甥姪の枝では再代襲せず、存命者のいない枝を相続人数と分母から外す', () => {
    const composition: HeirComposition = { ...base, hasSpouse: false, selectedRank: 'rank3', rank3Siblings: [
      heir('s1', 'sibling'), deceased('s2', 'sibling', [deceased('n1', 'nephew_niece', [heir('n2', 'nephew_niece')])]),
    ] };
    expect(getHeirInfo(composition).totalHeirsCount).toBe(1);
    expect(getEffectiveHeirShares(composition)).toMatchObject([{ id: 's1', ratio: 1 }]);
  });
});
