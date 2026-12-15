import { describe, expect, it } from "vitest";
import { inheritanceTaxBracket, legalShareFraction, legalShareTaxRows } from "@/lib/inheritance-tax-brackets";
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
