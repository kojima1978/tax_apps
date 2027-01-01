// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressiveTaxEmpty, ProgressiveTaxReport } from "@/components/progressive-tax-report";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const planning = { hasSpouse: true, heirRank: "rank1", heirCount: 2 } as Portfolio["planning"];
const snapshot = { fiscalYear: 2026, positions: [] } as unknown as Snapshot;
const child = (id: string, label: string) => ({ id, label, type: "child", legalShareRatio: 0.25, legalShareAmountJpy: 12_720_000, taxOnLegalShareJpy: 1_400_000 }) as InheritanceTaxCalculation["heirs"][number];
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
    expect([...columns[0].querySelectorAll("li")].map((item) => item.textContent)).toEqual(["1,000万円×10%＝100.0万円", "1,544万円×15%＝231.6万円", "取得金額 2,544万円"]);
    expect(columns[0].querySelector(".progressive-tax-foot")?.textContent).toBe("配偶者税額 331万円");
    expect(columns[0].querySelectorAll(".progressive-tax-segment")).toHaveLength(2);
  });

  it("表は万円単位（小数の桁をそろえる）で段ごとに足し上げ、合計は概算の相続税の総額と同じ", () => {
    show();
    const rows = [...document.querySelectorAll("table tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows[1]).toEqual(["法定相続分", "", "1/2", "1/4", "1/4", ""]);
    expect(rows[2]).toEqual(["取得金額", "", "2,544.0", "1,272.0", "1,272.0", "5,088.0"]);
    expect(rows[3]).toEqual(["0～1,000万円", "10%", "100.0", "100.0", "100.0", "300.0"]);
    expect(rows[4]).toEqual(["1,000～3,000万円", "15%", "231.6", "40.8", "40.8", "313.2"]);
    // 概算は各人の税額を1万円未満切捨てで出す。差は行に出して、縦に足して合うようにする。
    expect(rows[5]).toEqual(["1万円未満の切捨て", "", "△0.6", "△0.8", "△0.8", "△2.2"]);
    expect(rows[6]).toEqual(["税額の合計", "", "331.0", "140.0", "140.0", "611.0"]);
  });

  it("5本以上になるときは同じ税額の人を1本にまとめ、全員の氏名を書く", () => {
    show({ ...calculation, heirs: [calculation.heirs[0], ...["一郎", "次郎", "三郎", "四郎"].map((name, index) => child(`${index + 11}`, `架空 ${name}`))] });
    const feet = [...document.querySelectorAll(".progressive-tax-foot")];
    expect(feet).toHaveLength(2);
    for (const name of ["一郎", "次郎", "三郎", "四郎"]) expect(feet[1].textContent).toContain(name);
    expect(feet[1].querySelector("b")?.textContent).toBe("税額 各140万円");
  });

  it("まとめても5本以上なら、段の説明は「税率＝税額」だけにする", () => {
    show({ ...calculation, heirs: Array.from({ length: 6 }, (_, index) => ({ ...child(`${index + 11}`, `架空 ${index}`), legalShareAmountJpy: 9_000_000 - index * 1_000_000 })) });
    expect(document.querySelectorAll(".progressive-tax-column")).toHaveLength(6);
    expect(document.querySelector(".progressive-tax-labels li")?.textContent).toBe("10%＝90万円");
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
