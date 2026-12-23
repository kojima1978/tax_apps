// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InheritanceTaxReport } from "@/components/inheritance-tax-report";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const household = { name: "表示確認" } as Portfolio["household"];
const planning = { hasSpouse: true, heirRank: "rank1", heirCount: 2 } as Portfolio["planning"];
const snapshot = { fiscalYear: 2026, positions: [
  { side: "ASSET", category: "DEPOSIT", valueJpy: 100_000_000 },
  { side: "LIABILITY", category: "LOAN_OTHER", valueJpy: 1_111_034, includedInNetWorth: true },
] } as unknown as Snapshot;
const calculation = {
  familyComposition: { hasSpouse: true, selectedRank: "rank1", heirCount: 2 },
  legalHeirCount: 3, taxRuleAsOf: "2026-01-01",
  source: { financialAssetsJpy: 100_000_000, realEstateJpy: 0, businessAssetsJpy: 0, otherAssetsJpy: 0, totalAssetsJpy: 100_000_000, deductibleLiabilitiesJpy: 1_111_034, estimatedNetEstateJpy: 98_888_966 },
  inputEstateValueJpy: 98_880_000, estateValueJpy: 98_880_000,
  insuranceSurrenderValueJpy: 0, insuranceDeathBenefitJpy: 0, insuranceNonTaxableLimitJpy: 15_000_000, insuranceNonTaxableAmountJpy: 0,
  retirementSurrenderValueJpy: 0, retirementDeathBenefitJpy: 0, retirementNonTaxableLimitJpy: 0, retirementNonTaxableAmountJpy: 0,
  basicDeductionJpy: 48_000_000, taxableEstateJpy: 50_880_000, totalTaxBeforeDeductionsJpy: 6_123_456, effectiveTaxRateBeforeDeductions: 6.2,
  heirs: [
    { id: null, label: "配偶者", type: "spouse", legalShareRatio: 0.5, legalShareAmountJpy: 25_440_000, taxOnLegalShareJpy: 3_316_000 },
    { id: "11", label: "架空 一郎", type: "child", legalShareRatio: 0.25, legalShareAmountJpy: 12_720_000, taxOnLegalShareJpy: 1_408_000 },
    { id: "12", label: "架空 次郎", type: "child", legalShareRatio: 0.25, legalShareAmountJpy: 12_720_000, taxOnLegalShareJpy: 1_399_456 },
    { id: "13", label: "受遺者", type: "other", legalShareRatio: 0, legalShareAmountJpy: 0, taxOnLegalShareJpy: 0 },
  ],
} as InheritanceTaxCalculation;

function show(value = calculation) {
  return render(<InheritanceTaxReport household={household} planning={planning} familyMembers={[]} snapshot={snapshot} calculation={value} />);
}

describe("概算計算の金額と説明", () => {
  it("万円未満を四捨五入し、1億円以上は億を付けて表示し、端数調整行は表示しない", () => {
    show();
    const rows = [...document.querySelectorAll(".tax-calc-money-row")];
    expect(rows.find(row => row.textContent?.includes("金融資産・保険資産"))?.querySelector("strong")?.textContent).toBe("1億円");
    expect(rows.at(-1)?.querySelector("strong")?.textContent).toBe("612万円");
    expect(screen.queryByText(/概算用の端数切捨て/)).toBeNull();
    expect(screen.queryByText(/旧計算の丸め調整/)).toBeNull();
    expect(screen.getByText("1万円未満は四捨五入")).toBeTruthy();
    expect(screen.getByText(/表示の四捨五入により/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/共通の限度面積は反映していません/)).toBeNull();
    expect(screen.queryByText(/ルール基準日/)).toBeNull();
  });

  it("小規模宅地の減額がある保存済み試算には、共通限度面積を未反映と表示する", () => {
    show({
      ...calculation,
      source: { ...calculation.source, smallLotReductionJpy: 30_000_000 },
      inputEstateValueJpy: 68_880_000,
    });
    expect(screen.getByRole("note").textContent).toContain("共通の限度面積は反映していません");
    expect(screen.getByRole("note").textContent).toContain("相続税が過少に表示される場合があります");
    expect(screen.getByText("小規模宅地等の特例（概算）").parentElement?.querySelector("strong")?.textContent).toBe("3,000万円");
  });

  it("支給なしでも保険金・死亡退職金の説明に①②を付け、非課税限度額を表示する", () => {
    show();
    expect(screen.getByText("① 生命保険金の非課税額")).toBeTruthy();
    const explanation = screen.getByText("② 死亡退職金の非課税額（生命保険金とは別枠）").closest("li");
    expect(explanation?.textContent).toContain("法定相続人 3人 ＝ 1,500万円");
    expect(screen.queryAllByText(/実際の非課税額/)).toHaveLength(0);
    expect(screen.queryByText(/申告税額・各人の納付税額/)).toBeNull();
    expect(explanation?.textContent).not.toContain("生命保険金とは別枠で適用します。");
  });

  it("計算側が限度額を 0 で返しても（保険金なし）、式どおり 500万円 × 人数を表示する", () => {
    show({ ...calculation, insuranceNonTaxableLimitJpy: 0 });
    const insurance = screen.getByText("① 生命保険金の非課税額").closest("li");
    expect(insurance?.textContent).toContain("法定相続人 3人 ＝ 1,500万円");
  });

  it("相続税の総額は相続人ごとに法定取得額・税率・控除額・税額を表にし、合計は総額と一致する", () => {
    show();
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent?.replace("　様", "")));
    expect(rows).toEqual([
      ["相続人", "法定相続分", "法定相続分に応ずる取得金額", "税率", "控除額", "税額"],
      ["配偶者", "1/2", "2,544", "15%", "50", "332"],
      ["架空 一郎", "1/4", "1,272", "15%", "50", "141"],
      ["架空 次郎", "1/4", "1,272", "15%", "50", "140"],
      ["合計", "", "5,088", "", "", "612"],
    ]);
    expect(table.querySelector("caption")?.textContent).toBe("単位：万円");
    expect(screen.queryByText(/税額 ＝/)).toBeNull();
  });

  it("課税遺産総額が0円なら表を出さず、相続税がかからないと書く", () => {
    show({ ...calculation, taxableEstateJpy: 0, totalTaxBeforeDeductionsJpy: 0 });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("課税遺産総額が0円のため、相続税はかかりません。")).toBeTruthy();
  });

  it("旧四捨五入で切り上げた保存結果は端数調整行を省き、再計算を案内する", () => {
    show({ ...calculation, inputEstateValueJpy: 98_890_000 });
    expect(screen.getByRole("alert").textContent).toContain("端数処理を切捨てに変更");
    expect(screen.queryByText(/旧計算の丸め調整/)).toBeNull();
  });
});
