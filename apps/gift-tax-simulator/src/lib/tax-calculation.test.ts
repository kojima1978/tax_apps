import { describe, expect, it } from 'vitest';
import { calcTaxOneTime, calculateAllPatterns, calculateYearComparison, findOptimalIndex } from './tax-calculation';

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
