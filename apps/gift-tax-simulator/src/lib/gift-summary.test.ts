import { describe, expect, it } from 'vitest';
import { countFilings, summarizeGiftPlans } from './gift-summary';

const plan = (times: number, totalTax: number) =>
    ({ label: `${times}年分割`, times, totalTax, effectiveRate: 0.1 });

describe('summarizeGiftPlans', () => {
    it('最小税額の案と、分割しない案との差額を出す', () => {
        expect(summarizeGiftPlans([plan(1, 1_770_000), plan(2, 970_000), plan(4, 560_000)])).toMatchObject({
            heading: '4年分割', totalTax: 560_000, savings: 1_210_000, filingCount: 4,
        });
    });

    it('分割で0円になるなら申告は0回', () => {
        expect(summarizeGiftPlans([plan(1, 220_000), plan(4, 0)])).toMatchObject({
            heading: '4年分割', savings: 220_000, filingCount: 0,
        });
    });

    it('分割しなくても0円なら分割を勧めない', () => {
        expect(summarizeGiftPlans([plan(1, 0), plan(2, 0)])).toMatchObject({
            heading: '分割しなくても税額は0円', savings: 0, filingCount: 0,
        });
    });
});

describe('countFilings', () => {
    it('税額があれば回数ぶん、0円なら0回', () => {
        expect(countFilings(1, 4)).toBe(4);
        expect(countFilings(0, 4)).toBe(0);
    });
});
