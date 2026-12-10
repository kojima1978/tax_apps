// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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
} as InheritanceTaxCalculation;

function show(value = calculation) {
  return render(<InheritanceTaxReport household={household} planning={planning} snapshot={snapshot} calculation={value} />);
}

describe("概算計算の金額と説明", () => {
  it("万円未満を切り捨て、非ゼロの端数は1万円未満とし、遺産額の直前に調整を置く", () => {
    show();
    const rows = [...document.querySelectorAll(".tax-calc-money-row")];
    expect(rows.find(row => row.textContent?.includes("金融資産・保険資産"))?.querySelector("strong")?.textContent).toBe("10,000万円");
    expect(rows.at(-1)?.querySelector("strong")?.textContent).toBe("612万円");
    const index = rows.findIndex(row => row.textContent?.includes("概算用の端数切捨て"));
    expect(rows[index].querySelector(".tax-calc-operator")?.textContent).toBe("−");
    expect(rows[index].querySelector("strong")?.textContent).toBe("1万円未満");
    expect(rows[index + 1].textContent).toContain("相続税計算上の遺産額");
    expect(screen.getByText("単位：万円（1万円未満切捨て）")).toBeTruthy();
    expect(screen.getByText(/表示端数の切捨て/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("支給なしでも死亡退職金の説明と理論上の非課税限度額を表示する", () => {
    show();
    const explanation = screen.getByText("死亡退職金の非課税額").closest("li");
    expect(explanation?.textContent).toContain("法定相続人 3人 ＝ 1,500万円");
    expect(explanation?.textContent).toContain("実際の非課税額：0万円");
  });

  it("旧四捨五入で切り上げた保存結果には旧計算と再計算案内を明示する", () => {
    show({ ...calculation, inputEstateValueJpy: 98_890_000 });
    expect(screen.getByRole("alert").textContent).toContain("端数処理を切捨てに変更");
    expect(screen.getByText("旧計算の丸め調整（要再計算）")).toBeTruthy();
  });
});
