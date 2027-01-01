// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressiveTaxEmpty, ProgressiveTaxReport } from "@/components/progressive-tax-report";
import { INHERITANCE_TAX_BRACKETS } from "@/lib/inheritance-tax-brackets";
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
    expect(columns).toHaveLength(2);
    expect([...columns[0].querySelectorAll("li")].map((item) => item.textContent)).toEqual(["1,000万円×10%＝100.0万円", "1,544万円×15%＝231.6万円"]);
    expect(columns[0].querySelector(".progressive-tax-foot")?.textContent).toBe("取得金額2,544万円税額331万円");
    expect(columns[1].querySelector(".progressive-tax-foot p")?.textContent).toMatch(/架空 一郎.*・架空 次郎/);
    expect(columns[0].querySelectorAll(".progressive-tax-segment")).toHaveLength(2);
  });

  it("相続税法第16条の税率の表を載せ、区分は計算に使う税率と同じ並びにする", () => {
    show();
    expect(screen.getByRole("heading", { name: "相続税法 第16条（相続税の総額）の税率" })).toBeTruthy();
    const rows = [...document.querySelectorAll("table tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows).toHaveLength(INHERITANCE_TAX_BRACKETS.length);
    expect(rows[0]).toEqual(["千万円以下の金額", "百分の十"]);
    const digits = "〇一二三四五六七八九";
    const number = (text: string) => { const [tens, ones] = text.split("十"); return (tens ? digits.indexOf(tens) : 1) * 10 + (ones ? digits.indexOf(ones) : 0); };
    expect(rows.map(([, rate]) => number(rate!.replace("百分の", "")))).toEqual(INHERITANCE_TAX_BRACKETS.map(({ ratePercent }) => ratePercent));
    expect(screen.queryByText(/出典/)).toBeNull();
  });

  it("取得金額と税額が同じ人は1本にまとめ、全員の氏名を書く", () => {
    show({ ...calculation, heirs: [calculation.heirs[0], ...["一郎", "次郎", "三郎", "四郎"].map((name, index) => child(`${index + 11}`, `架空 ${name}`))] });
    const feet = [...document.querySelectorAll(".progressive-tax-foot")];
    expect(feet).toHaveLength(2);
    for (const name of ["一郎", "次郎", "三郎", "四郎"]) expect(feet[1].textContent).toContain(name);
    expect(feet[1].querySelector("dl")?.textContent).toBe("取得金額1,272万円税額140万円");
    expect(feet.map((foot) => foot.querySelector(".progressive-tax-times")?.textContent)).toEqual([undefined, "×4"]);
    // 合計は棒の本数ではなく人数分を足す。
    expect(document.querySelector(".progressive-tax-total")?.textContent).toBe("取得金額の合計7,632万円税額の合計891万円");
  });

  it("まとめても5本以上なら、段の説明は「税率＝税額」だけにする", () => {
    show({ ...calculation, heirs: Array.from({ length: 6 }, (_, index) => ({ ...child(`${index + 11}`, `架空 ${index}`), legalShareAmountJpy: 9_000_000 - index * 1_000_000 })) });
    expect(document.querySelectorAll(".progressive-tax-column")).toHaveLength(6);
    expect(document.querySelector(".progressive-tax-labels li")?.textContent).toBe("10%＝90万円");
  });

  it("氏名の欄が続柄だけの人は、棒の下に出さない", () => {
    show({ ...calculation, heirs: [calculation.heirs[0], child("11", "子1"), { ...child("12", "架空 次郎"), legalShareAmountJpy: 12_000_000, taxOnLegalShareJpy: 1_300_000 }] });
    const feet = [...document.querySelectorAll(".progressive-tax-foot")];
    expect(feet.map((foot) => foot.querySelector("p")?.textContent?.includes("架空 次郎"))).toEqual([false, false, true]);
    expect(feet[1].querySelector("p")?.textContent).toBe("");
    expect(screen.queryByText(/子1/)).toBeNull();
  });

  it("切捨てがあるときだけ、その旨を注記する", () => {
    show();
    expect(screen.getByText(/1万円未満を切り捨てています/)).toBeTruthy();
    cleanup();
    show({ ...calculation, totalTaxBeforeDeductionsJpy: 1_000_000, heirs: [{ ...calculation.heirs[0], legalShareRatio: 1, legalShareAmountJpy: 10_000_000, taxOnLegalShareJpy: 1_000_000 }] });
    expect(screen.queryByText(/1万円未満/)).toBeNull();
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
