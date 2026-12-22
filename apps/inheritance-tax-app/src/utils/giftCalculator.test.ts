import { describe, expect, it } from 'vitest';
import type { GiftRecipient, HeirComposition } from '../types';
import {
  calculateCashGiftSimulation,
  calculateGiftTaxPerYear,
  calculateRecipientResult,
  getGiftRecipientOptions,
  getGiftTaxTypeForHeirId,
  optimizeGiftAmounts,
} from './giftCalculator';

const createComposition = (
  overrides: Partial<HeirComposition> = {},
): HeirComposition => ({
  hasSpouse: true,
  selectedRank: 'rank1',
  rank1Children: [{ id: 'child-1', type: 'child' }],
  rank2Ascendants: [],
  rank3Siblings: [],
  ...overrides,
});

describe('getGiftRecipientOptions', () => {
  it('第1順位では配偶者と子を贈与受取人に含める', () => {
    expect(getGiftRecipientOptions(createComposition())).toEqual([
      { id: 'spouse', label: '配偶者' },
      { id: 'child-1', label: '子' },
    ]);
  });

  it('配偶者のみの構成でも配偶者を贈与受取人にできる', () => {
    expect(getGiftRecipientOptions(createComposition({
      selectedRank: 'none',
      rank1Children: [],
    }))).toEqual([{ id: 'spouse', label: '配偶者' }]);
  });

  it('第2順位では配偶者だけを贈与受取人に含める', () => {
    expect(getGiftRecipientOptions(createComposition({
      selectedRank: 'rank2',
      rank1Children: [],
      rank2Ascendants: [{ id: 'parent-1', type: 'parent' }],
    }))).toEqual([{ id: 'spouse', label: '配偶者' }]);
  });
});

describe('getGiftTaxTypeForHeirId', () => {
  it('配偶者は一般贈与、子・孫は特例贈与として扱う', () => {
    expect(getGiftTaxTypeForHeirId('spouse')).toBe('general');
    expect(getGiftTaxTypeForHeirId('child-1')).toBe('special');
  });
});

describe('calculateGiftTaxPerYear', () => {
  it.each([
    // [年間贈与額（万円）, 税率区分, 贈与税（万円）]
    [110, 'special', 0],
    [111, 'special', 0.1],
    [310, 'special', 20],
    [311, 'special', 20.15],
    [500, 'special', 48.5],
    [500, 'general', 53],
    [1_000, 'special', 177],
    [1_000, 'general', 231],
    [3_000, 'special', 1_035.5],
    [3_000, 'general', 1_195],
    [5_000, 'special', 2_049.5],
    [5_000, 'general', 2_289.5],
  ] as const)('年%s万円（%s）は%s万円', (amount, taxType, expected) => {
    expect(calculateGiftTaxPerYear(amount, taxType)).toBe(expected);
  });

  it('課税価格は1,000円未満、税額は100円未満を切り捨てる', () => {
    // 333.3333万円 → 課税価格 2,233,000円 → 15% − 10万円 = 234,950円 → 234,900円
    expect(calculateGiftTaxPerYear(333.3333, 'special')).toBe(23.49);
    // 基礎控除を1,000円未満しか超えなければ課税価格は0
    expect(calculateGiftTaxPerYear(110.05, 'special')).toBe(0);
  });

  it('1万円刻みのどの金額でも、円の整数計算と一致する100円単位になる', () => {
    for (let amount = 111; amount <= 6_000; amount++) {
      for (const taxType of ['special', 'general'] as const) {
        const taxYen = Math.round(calculateGiftTaxPerYear(amount, taxType) * 10_000);
        expect(taxYen % 100).toBe(0);
        expect(taxYen).toBeGreaterThan(0);
      }
    }
  });
});

describe('100円単位の贈与税の合計', () => {
  it('年数を掛けた合計と差引に浮動小数の誤差を残さない', () => {
    const recipient: GiftRecipient = {
      id: 'g1', heirId: 'child-1', heirLabel: '子', annualAmount: 311, years: 3, isHeir: true, taxType: 'special',
    };
    const result = calculateRecipientResult(recipient);
    expect(result.totalGiftTax).toBe(60.45);
    expect(result.netGift).toBe(872.55);

    const simulation = calculateCashGiftSimulation(
      20_000, createComposition(), [recipient, { ...recipient, id: 'g2', annualAmount: 500 }], { mode: 'legal' },
    );
    expect(simulation.totalGiftTax).toBe(205.95);
    expect(simulation.proposed.totalNetProceeds)
      .toBe(Math.round((20_000 - simulation.proposed.taxResult.totalFinalTax - 205.95) * 100) / 100);
  });
});

describe('optimizeGiftAmounts', () => {
  it('相続税と贈与税の合計が贈与なし以下となる年間贈与額を設定する', () => {
    const composition = createComposition();
    const recipients: GiftRecipient[] = [{
      id: 'gift-spouse',
      heirId: 'spouse',
      heirLabel: '配偶者',
      annualAmount: 0,
      years: 3,
      isHeir: true,
      taxType: 'general',
    }];

    const optimized = optimizeGiftAmounts(
      20_000,
      composition,
      recipients,
      { mode: 'legal' },
    );
    const current = calculateCashGiftSimulation(
      20_000,
      composition,
      recipients,
      { mode: 'legal' },
    );
    const proposed = calculateCashGiftSimulation(
      20_000,
      composition,
      optimized,
      { mode: 'legal' },
    );
    const currentTaxBurden = current.proposed.taxResult.totalFinalTax + current.totalGiftTax;
    const optimizedTaxBurden = proposed.proposed.taxResult.totalFinalTax + proposed.totalGiftTax;

    expect(optimized[0].annualAmount).toBeGreaterThanOrEqual(0);
    expect(optimized[0].annualAmount % 10).toBe(0);
    expect(optimizedTaxBurden).toBeLessThanOrEqual(currentTaxBurden);
  });
});
