import { describe, expect, it } from 'vitest';
import { calculateInheritanceTaxApi } from './inheritance-tax-api';
import { calculateTaxTableApi, TAX_TABLE_MAX_ROWS } from './tax-table-api';

const spouseAndTwoChildren = { hasSpouse: true, selectedRank: 'rank1', heirCount: 2 } as const;

describe('calculateTaxTableApi（早見表の一部）', () => {
  it('指定した範囲を500万円刻みで返し、1次（配偶者控除後まで）と2次を円単位で並べる', () => {
    const result = calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 195_000_000, toEstateValueJpy: 205_000_000 });
    expect(result.stepJpy).toBe(5_000_000);
    expect(result.rows.map((row) => row.estateValueJpy)).toEqual([195_000_000, 200_000_000, 205_000_000]);
    expect(result.rows[1]).toEqual({
      estateValueJpy: 200_000_000,
      totalTaxJpy: 27_000_000,
      effectiveTaxRate: 13.5,
      taxAfterSpouseDeductionJpy: 13_500_000,
      secondary: { totalTaxJpy: 33_400_000, effectiveTaxRate: 16.7 },
    });
  });

  it('相続税の総額は相続税の計算 API と一致する', () => {
    const table = calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 335_000_000, toEstateValueJpy: 335_000_000 });
    const single = calculateInheritanceTaxApi({ estateValueJpy: 335_000_000, familyComposition: spouseAndTwoChildren });
    expect(table.rows[0].totalTaxJpy).toBe(single.totalTaxBeforeDeductionsJpy);
    expect(table.rows[0].taxAfterSpouseDeductionJpy).toBe(single.totalInheritanceTaxJpy);
  });

  it('配偶者がいなければ2次相続の列は持たない', () => {
    const result = calculateTaxTableApi({ familyComposition: { hasSpouse: false, selectedRank: 'rank1', heirCount: 1 }, fromEstateValueJpy: 100_000_000, toEstateValueJpy: 100_000_000 });
    expect(result.rows[0].secondary).toBeNull();
    expect(result.rows[0].totalTaxJpy).toBe(result.rows[0].taxAfterSpouseDeductionJpy);
  });

  it('500万円刻みでない金額・逆順・行数の上限超えは受け付けない', () => {
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 101_000_000, toEstateValueJpy: 110_000_000 })).toThrow();
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 110_000_000, toEstateValueJpy: 100_000_000 })).toThrow();
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 5_000_000, toEstateValueJpy: 5_000_000 * (TAX_TABLE_MAX_ROWS + 1) })).toThrow();
  });
});
