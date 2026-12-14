import { describe, expect, it } from 'vitest';
import type { HeirComposition, InsuranceContract, SpouseAcquisitionMode } from '../types';
import { buildNetProceedsTerms, calculateInsuranceSimulation } from './insuranceCalculator';
import { getDivisionMethodLabel } from './heirUtils';

const composition: HeirComposition = {
  hasSpouse: true,
  selectedRank: 'rank1',
  rank1Children: [
    { id: 'child-1', type: 'child' },
    { id: 'child-2', type: 'child' },
  ],
  rank2Ascendants: [],
  rank3Siblings: [],
};

const existing: InsuranceContract[] = [
  { id: 'e1', category: 'existing', beneficiaryId: 'spouse', beneficiaryLabel: '配偶者', benefit: 1_500, premium: 0 },
];

const added: InsuranceContract[] = [
  { id: 'n1', category: 'new', beneficiaryId: 'child-1', beneficiaryLabel: '子1', benefit: 1_200, premium: 1_000 },
];

const legal: SpouseAcquisitionMode = { mode: 'legal' };

describe('calculateInsuranceSimulation', () => {
  it('残る財産の増減は「保険金−保険料」と相続税の減少額の合計に一致する', () => {
    const result = calculateInsuranceSimulation(20_000, composition, existing, added, legal);
    const insuranceDiff = (result.proposed.totalBenefit - result.current.totalBenefit) - result.newPremiumTotal;

    expect(insuranceDiff).toBe(200);
    expect(result.taxSaving).toBe(52);
    // 結論の（）に出す内訳が合計と食い違わないことを固定する
    expect(result.netProceedsDiff).toBe(insuranceDiff + result.taxSaving);
  });

  it('計算時点の分割の方法を結果に控える', () => {
    expect(calculateInsuranceSimulation(20_000, composition, existing, added, legal).divisionMethod)
      .toBe('法定相続分どおりに分割');
    expect(calculateInsuranceSimulation(20_000, composition, existing, added, { mode: 'limit160m' }).divisionMethod)
      .toBe('配偶者が1億6,000万円まで取得');
  });
});

describe('getDivisionMethodLabel', () => {
  it('配偶者の取得割合の指定を文言にする', () => {
    expect(getDivisionMethodLabel(composition, { mode: 'custom', value: 8_000, unit: 'amount' }))
      .toBe('配偶者が8,000万円を取得');
    expect(getDivisionMethodLabel(composition, { mode: 'custom', value: 40, unit: 'percent' }))
      .toBe('配偶者が40％を取得');
  });

  it('配偶者がいないときは設定が残っていても法定相続分どおりにする', () => {
    expect(getDivisionMethodLabel({ ...composition, hasSpouse: false }, { mode: 'limit160m' }))
      .toBe('法定相続分どおりに分割');
  });
});

describe('buildNetProceedsTerms', () => {
  it('残る財産の増減を「金額（名目）＋金額（名目）」の足し算で表す', () => {
    const result = calculateInsuranceSimulation(20_000, composition, existing, added, legal);
    const insuranceDiff = (result.proposed.totalBenefit - result.current.totalBenefit) - result.newPremiumTotal;
    const taxDiff = result.proposed.taxResult.totalFinalTax - result.current.taxResult.totalFinalTax;

    expect(buildNetProceedsTerms(insuranceDiff, taxDiff).map(t => t.text))
      .toEqual(['200万円（保険金−保険料）', '52万円（節税）']);
  });

  it('保険料のほうが多いとき・相続税が増えるときは△で表す', () => {
    expect(buildNetProceedsTerms(-300, 90).map(t => t.text))
      .toEqual(['△300万円（保険金−保険料）', '△90万円（増税）']);
    expect(buildNetProceedsTerms(0, 0).map(t => t.text))
      .toEqual(['±0（保険金−保険料）', '±0（相続税は変化なし）']);
  });

  it('色分け用の符号を項目ごとに返す', () => {
    expect(buildNetProceedsTerms(700, -90).map(t => t.sign)).toEqual(['plus', 'plus']);
    expect(buildNetProceedsTerms(-300, 90).map(t => t.sign)).toEqual(['minus', 'minus']);
  });
});
