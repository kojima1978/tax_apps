import { describe, expect, it } from 'vitest';
import { calcTaxDetail, calcTaxOneTime, calculateAllPatterns, calculateYearComparison, findOptimalIndex } from './tax-calculation';

describe('calcTaxOneTime', () => {
    it('基礎控除以下は0円', () => {
        expect(calcTaxOneTime(1_100_000, 'special')).toBe(0);
        expect(calcTaxOneTime(1_100_000, 'general')).toBe(0);
    });

    it('速算表どおりの税額になる', () => {
        expect(calcTaxOneTime(10_000_000, 'special')).toBe(1_770_000);
        expect(calcTaxOneTime(10_000_000, 'general')).toBe(2_310_000);
        expect(calcTaxOneTime(5_000_000, 'special')).toBe(485_000);
        expect(calcTaxOneTime(5_000_000, 'general')).toBe(530_000);
    });
});

describe('端数処理', () => {
    it('課税価格の1,000円未満を切り捨ててから率を掛け、税額の100円未満を切り捨てる', () => {
        // 3,333,333 − 1,100,000 = 2,233,333 → 2,233,000 × 15% − 100,000 = 234,950 → 234,900
        expect(calcTaxDetail(3_333_333, 'special')).toMatchObject({ taxableAmount: 2_233_000, tax: 234_900 });
    });

    it('基礎控除を超えた分が1,000円未満なら0円', () => {
        expect(calcTaxDetail(1_100_999, 'special')).toMatchObject({ taxableAmount: 0, tax: 0, bracketIndex: -1 });
        expect(calcTaxOneTime(1_101_000, 'special')).toBe(100);
    });

    it('税率の段は切捨て後の課税価格で決める', () => {
        expect(calcTaxDetail(3_100_999, 'special')).toMatchObject({ taxableAmount: 2_000_000, rate: 0.10, tax: 200_000 });
        expect(calcTaxDetail(3_101_000, 'special')).toMatchObject({ taxableAmount: 2_001_000, rate: 0.15, tax: 200_100 });
    });

    it('55%の段でも小数の誤差で落ちない', () => {
        expect(calcTaxOneTime(1_000_000_000, 'special')).toBe(542_995_000);
        expect(calcTaxOneTime(1_000_000_000, 'general')).toBe(545_395_000);
    });

    it('分割は1回分を切り捨ててから回数を掛ける', () => {
        const rows = calculateYearComparison(10_000_000, 'special');
        expect(rows[2]).toMatchObject({ oneTimeTax: 234_900, totalTax: 704_700 });
        expect(rows[8]).toMatchObject({ oneTimeTax: 1_100, totalTax: 9_900 });
    });
});

describe('calculateAllPatterns', () => {
    it('1,000万円の特例贈与を一括・2年・4年で比べる', () => {
        expect(calculateAllPatterns(10_000_000, 'special').map((r) => r.totalTax))
            .toEqual([1_770_000, 970_000, 560_000]);
    });
});

describe('findOptimalIndex', () => {
    it('同額なら分割の少ない方を選ぶ', () => {
        expect(findOptimalIndex([{ totalTax: 100 }, { totalTax: 0 }, { totalTax: 0 }])).toBe(1);
    });

    it('分割しなくても0円なら、選ぶ案は無い', () => {
        expect(findOptimalIndex([{ totalTax: 0 }, { totalTax: 0 }])).toBe(-1);
        expect(findOptimalIndex([])).toBe(-1);
    });
});

describe('calculateYearComparison', () => {
    it('最安の印は1行だけに付く', () => {
        const rows = calculateYearComparison(3_300_000, 'special');
        expect(rows.filter((r) => r.optimal).map((r) => r.years)).toEqual([3]);
        expect(rows[9].taxFree).toBe(true);
    });

    it('一括でも非課税なら最安の印を付けない', () => {
        expect(calculateYearComparison(1_100_000, 'special').some((r) => r.optimal)).toBe(false);
    });
});
