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

  it('代襲相続の法定相続分を渡すと、1次は計算 API と、2次は配偶者を除いて合計1に直した割合と一致する', () => {
    const familyComposition = { hasSpouse: true, selectedRank: 'rank1', heirCount: 3 } as const;
    const range = { fromEstateValueJpy: 355_000_000, toEstateValueJpy: 355_000_000 };
    const registeredLegalHeirShares = [1 / 4, 1 / 8, 1 / 8];
    const table = calculateTaxTableApi({ familyComposition, registeredLegalHeirShares, ...range });
    const primary = calculateInheritanceTaxApi({ estateValueJpy: 355_000_000, familyComposition, registeredLegalHeirShares });
    const secondary = calculateInheritanceTaxApi({
      estateValueJpy: 355_000_000,
      familyComposition: { hasSpouse: false, selectedRank: 'rank1', heirCount: 3 },
      registeredLegalHeirShares: [1 / 2, 1 / 4, 1 / 4],
    });
    expect(table.registeredLegalHeirSharesApplied).toBe(true);
    expect(table.rows[0].totalTaxJpy).toBe(primary.totalTaxBeforeDeductionsJpy);
    expect(table.rows[0].taxAfterSpouseDeductionJpy).toBe(primary.totalInheritanceTaxJpy);
    expect(table.rows[0].secondary?.totalTaxJpy).toBe(secondary.totalTaxBeforeDeductionsJpy);
    const equal = calculateTaxTableApi({ familyComposition, ...range });
    expect(equal).not.toHaveProperty('registeredLegalHeirSharesApplied');
    expect(equal.rows[0].totalTaxJpy).not.toBe(table.rows[0].totalTaxJpy);
  });

  it('法定相続分の人数・合計が家族構成と合わなければ受け付けない', () => {
    const range = { fromEstateValueJpy: 100_000_000, toEstateValueJpy: 100_000_000 };
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, registeredLegalHeirShares: [1 / 2, 1 / 2], ...range })).toThrow();
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, registeredLegalHeirShares: [1 / 2], ...range })).toThrow();
  });

  it('500万円刻みでない金額・逆順・行数の上限超えは受け付けない', () => {
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 101_000_000, toEstateValueJpy: 110_000_000 })).toThrow();
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 110_000_000, toEstateValueJpy: 100_000_000 })).toThrow();
    expect(() => calculateTaxTableApi({ familyComposition: spouseAndTwoChildren, fromEstateValueJpy: 5_000_000, toEstateValueJpy: 5_000_000 * (TAX_TABLE_MAX_ROWS + 1) })).toThrow();
  });
});
