import { describe, expect, it } from "vitest";
import { PROGRESSIVE_TAX_MAX_COLUMNS, inheritanceTaxBracket, legalShareFraction, legalShareTaxRows, progressiveTaxColumns, progressiveTaxSlices, spreadLabels } from "@/lib/inheritance-tax-brackets";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";

describe("相続税の速算表", () => {
  it("境目の金額はその段に含め、超えたら次の段へ", () => {
    expect(inheritanceTaxBracket(0)).toMatchObject({ ratePercent: 10, deductionJpy: 0 });
    expect(inheritanceTaxBracket(10_000_000)).toMatchObject({ ratePercent: 10, deductionJpy: 0 });
    expect(inheritanceTaxBracket(10_010_000)).toMatchObject({ ratePercent: 15, deductionJpy: 500_000 });
    expect(inheritanceTaxBracket(100_000_000)).toMatchObject({ ratePercent: 30, deductionJpy: 7_000_000 });
    expect(inheritanceTaxBracket(600_000_000)).toMatchObject({ ratePercent: 50, deductionJpy: 42_000_000 });
    expect(inheritanceTaxBracket(600_010_000)).toMatchObject({ ratePercent: 55, deductionJpy: 72_000_000 });
  });

  it("法定取得額 × 税率 − 控除額 が段の境目でつながる（表の写し間違いを防ぐ）", () => {
    for (const amount of [10_000_000, 30_000_000, 50_000_000, 100_000_000, 200_000_000, 300_000_000, 600_000_000]) {
      const lower = inheritanceTaxBracket(amount);
      const upper = inheritanceTaxBracket(amount + 1);
      expect(amount * lower.ratePercent / 100 - lower.deductionJpy).toBe(amount * upper.ratePercent / 100 - upper.deductionJpy);
    }
  });
});

describe("法定相続分の表記", () => {
  it("分数で書き、分数にならない値は％にする", () => {
    expect(legalShareFraction(0.5)).toBe("1/2");
    expect(legalShareFraction(0.25)).toBe("1/4");
    expect(legalShareFraction(2 / 3)).toBe("2/3");
    expect(legalShareFraction(1 / 6)).toBe("1/6");
    expect(legalShareFraction(1)).toBe("1/1");
    expect(legalShareFraction(Math.PI / 10)).toBe("31.42%");
  });
});

describe("相続税の総額の計算過程", () => {
  const heir = (label: string, legalShareRatio: number, legalShareAmountJpy: number, taxOnLegalShareJpy: number) => ({ id: label === "配偶者" ? null : label, label, legalShareRatio, legalShareAmountJpy, taxOnLegalShareJpy }) as InheritanceTaxCalculation["heirs"][number];

  it("法定相続分のある人ごとに税率・控除額を引き、税額は API の値をそのまま使う", () => {
    const rows = legalShareTaxRows({ heirs: [
      heir("配偶者", 0.5, 144_200_000, 40_680_000),
      heir("子1", 0.25, 72_100_000, 14_630_000),
      heir("子2", 0.25, 72_100_000, 14_630_000),
      heir("受遺者", 0, 0, 0),
    ] });
    expect(rows).toEqual([
      { label: "配偶者", named: false, share: "1/2", legalShareAmountJpy: 144_200_000, ratePercent: 40, deductionJpy: 17_000_000, taxJpy: 40_680_000 },
      { label: "子1", named: true, share: "1/4", legalShareAmountJpy: 72_100_000, ratePercent: 30, deductionJpy: 7_000_000, taxJpy: 14_630_000 },
      { label: "子2", named: true, share: "1/4", legalShareAmountJpy: 72_100_000, ratePercent: 30, deductionJpy: 7_000_000, taxJpy: 14_630_000 },
    ]);
    expect(rows.reduce((sum, row) => sum + row.taxJpy, 0)).toBe(69_940_000);
  });
});

describe("超過累進税率（段ごとの足し上げ）", () => {
  const total = (amount: number) => progressiveTaxSlices(amount).reduce((sum, slice) => sum + slice.taxJpy, 0);

  it("0～1,000万円は10%、1,000万円～3,000万円は15%…と下の段から分けて足す", () => {
    expect(progressiveTaxSlices(25_440_000)).toEqual([
      { level: 0, fromJpy: 0, amountJpy: 10_000_000, ratePercent: 10, taxJpy: 1_000_000 },
      { level: 1, fromJpy: 10_000_000, amountJpy: 15_440_000, ratePercent: 15, taxJpy: 2_316_000 },
    ]);
    expect(progressiveTaxSlices(0)).toEqual([]);
  });

  it("どの金額でも、段の金額の合計は取得金額、税額の合計は速算表の結果と同じ", () => {
    const edges = [10_000_000, 30_000_000, 50_000_000, 100_000_000, 200_000_000, 300_000_000, 600_000_000];
    const amounts = [1_000, 12_720_000, 999_999_000, 5_000_000_000, ...edges.flatMap((edge) => [edge - 1_000, edge, edge + 1_000])];
    for (const amount of amounts) {
      const { ratePercent, deductionJpy } = inheritanceTaxBracket(amount);
      expect(total(amount)).toBe(amount * ratePercent / 100 - deductionJpy);
      expect(progressiveTaxSlices(amount).reduce((sum, slice) => sum + slice.amountJpy, 0)).toBe(amount);
    }
  });

  const heirs = (count: number) => ({ heirs: [
    { id: null, label: "配偶者", type: "spouse", legalShareRatio: 0.5, legalShareAmountJpy: 60_000_000, taxOnLegalShareJpy: 11_000_000 },
    ...Array.from({ length: count }, (_, index) => ({ id: `${index}`, label: `架空 ${index}`, type: "child", legalShareRatio: 0.5 / count, legalShareAmountJpy: 10_000_000, taxOnLegalShareJpy: 1_000_000 })),
    { id: "x", label: "受遺者", type: "other", legalShareRatio: 0, legalShareAmountJpy: 0, taxOnLegalShareJpy: 0 },
  ] }) as unknown as InheritanceTaxCalculation;

  it("棒は法定相続分のある人だけ。上限の人数までは1人1本、超えたら同じ金額の人を1本にまとめる", () => {
    const separate = progressiveTaxColumns(heirs(PROGRESSIVE_TAX_MAX_COLUMNS - 1));
    expect(separate).toHaveLength(PROGRESSIVE_TAX_MAX_COLUMNS);
    expect(separate.every((column) => column.members.length === 1)).toBe(true);
    expect(progressiveTaxColumns(heirs(8)).map(({ members }) => [members[0].label, members.length])).toEqual([["配偶者", 1], ["架空 0", 8]]);
  });

  it("狭い段の説明は重ならない間隔まで離し、上下にはみ出さない", () => {
    expect(spreadLabels([50, 150], 17, 300)).toEqual([50, 150]);
    for (const centers of [[2, 5, 9, 20, 40], [280, 290, 296, 299]]) {
      const placed = spreadLabels(centers, 17, 300);
      placed.slice(1).forEach((value, index) => expect(value - placed[index]).toBeGreaterThanOrEqual(17));
      expect(placed[0]).toBeGreaterThanOrEqual(8.5);
      expect(placed.at(-1)).toBeLessThanOrEqual(291.5);
    }
  });
});
