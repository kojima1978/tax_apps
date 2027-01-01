// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressiveTaxEmpty, ProgressiveTaxReport } from "@/components/progressive-tax-report";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const planning = { hasSpouse: true, heirRank: "rank1", heirCount: 2 } as Portfolio["planning"];
const snapshot = { fiscalYear: 2026, positions: [] } as unknown as Snapshot;
const child = (id: string, label: string) => ({ id, label, type: "child", legalShareRatio: 0.25, legalShareAmountJpy: 12_720_000, taxOnLegalShareJpy: 1_400_000 });
const calculation = {
  familyComposition: { hasSpouse: true, selectedRank: "rank1", heirCount: 2 },
  source: { totalAssetsJpy: 0, deductibleLiabilitiesJpy: 0 },
  taxableEstateJpy: 50_880_000, totalTaxBeforeDeductionsJpy: 6_110_000,
  heirs: [
    { id: null, label: "配偶者", type: "spouse", legalShareRatio: 0.5, legalShareAmountJpy: 25_440_000, taxOnLegalShareJpy: 3_310_000 },
    child("11", "架空 一郎"), child("12", "架空 次郎"),
  ],
} as unknown as InheritanceTaxCalculation;

const show = (value = calculation) => render(<ProgressiveTaxReport planning={planning} familyMembers={[]} snapshot={snapshot} calculation={value} taxHref="/tax" />);

describe("超過累進税率の計算", () => {
  it("相続人ごとの棒に、段ごとの「金額×税率＝税額」と税額を添える", () => {
    show();
    const columns = [...document.querySelectorAll(".progressive-tax-column")];
    expect(columns).toHaveLength(3);
    expect([...columns[0].querySelectorAll("li")].map((item) => item.textContent)).toEqual(["1,000×10%＝100", "1,544×15%＝231.6"]);
    expect(columns[0].querySelector(".progressive-tax-sum")?.textContent).toBe("税額 331");
    expect(columns[0].querySelectorAll(".progressive-tax-segment")).toHaveLength(2);
  });

  it("表は円単位で段ごとに足し上げ、合計は概算の相続税の総額と同じ", () => {
    show();
    const rows = [...document.querySelectorAll("table tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows[1]).toEqual(["0～1,000万円", "10%", "1,000,000", "1,000,000", "1,000,000", "3,000,000"]);
    expect(rows[2]).toEqual(["1,000万円～3,000万円", "15%", "2,316,000", "408,000", "408,000", "3,132,000"]);
    // 概算は各人の税額を1万円未満切捨てで出す。差は行に出して、縦に足して合うようにする。
    expect(rows[3]).toEqual(["1万円未満の切捨て", "", "△6,000", "△8,000", "△8,000", "△22,000"]);
    expect(rows[4]).toEqual(["税額の合計", "", "3,310,000", "1,400,000", "1,400,000", "6,110,000"]);
  });

  it("切捨てが無ければ、その行は出さない", () => {
    show({ ...calculation, totalTaxBeforeDeductionsJpy: 1_000_000, heirs: [{ ...calculation.heirs[0], legalShareRatio: 1, legalShareAmountJpy: 10_000_000, taxOnLegalShareJpy: 1_000_000 }] });
    expect(screen.queryByText("1万円未満の切捨て")).toBeNull();
  });

  it("課税遺産総額が0円なら、グラフを出さずにその旨を書く", () => {
    show({ ...calculation, taxableEstateJpy: 0, totalTaxBeforeDeductionsJpy: 0 });
    expect(screen.getByText("課税遺産総額が0円のため、相続税はかかりません。")).toBeTruthy();
    expect(document.querySelector(".progressive-tax-chart")).toBeNull();
  });

  it("未計算の年度は、相続税の概算へ案内する", () => {
    render(<ProgressiveTaxEmpty taxHref="/tax" />);
    expect(screen.getByRole("link", { name: "相続税の概算を開く" }).getAttribute("href")).toBe("/tax");
  });
});
