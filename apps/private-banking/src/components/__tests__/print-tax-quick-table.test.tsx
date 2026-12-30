// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { TaxQuickTablePrintView } from "@/components/print-tax-quick-table";
import type { Snapshot } from "@/lib/portfolio-view";
import type { TaxQuickTable } from "@/lib/tax-quick-table";

afterEach(cleanup);

const snapshot = { fiscalYear: 2026, asOfDate: "2026-12-31" } as unknown as Snapshot;
const row = (estateValueJpy: number, secondary: boolean) => ({
  estateValueJpy, totalTaxJpy: 27_000_000, effectiveTaxRate: 13.5, taxAfterSpouseDeductionJpy: 13_500_000,
  secondary: secondary ? { totalTaxJpy: 33_400_000, effectiveTaxRate: 16.7 } : null,
});
const table = (hasSpouse: boolean): TaxQuickTable => ({
  calculatedAt: "2026-12-15T00:00:00.000Z", estateValueJpy: 198_760_000, nearestJpy: 200_000_000,
  familyComposition: { hasSpouse, selectedRank: "rank1", heirCount: 2 },
  rows: [195_000_000, 200_000_000, 205_000_000].map((value) => row(value, hasSpouse)),
});

it("配偶者ありは1次（総額・負担率・税額軽減後）と2次の5列、最も近い行だけ網掛け（印の文字は出さない）", () => {
  render(<TaxQuickTablePrintView snapshot={snapshot} table={table(true)} />);
  expect(screen.getByRole("heading", { name: "相続税の早見表" })).toBeTruthy();
  // 見出しの右は年度だけ。顧客名は必ず付く表紙にあるので重ねない。
  expect(screen.getByText("年度")).toBeTruthy();
  expect(screen.queryByText("対象")).toBeNull();
  // 前提の欄（相続人の構成・課税価格・表の範囲）は刷らない（ユーザー指定）。
  expect(screen.queryByText("相続人の構成")).toBeNull();
  expect(screen.queryByText("表の範囲")).toBeNull();
  const rows = screen.getAllByRole("row");
  const shaded = rows.filter((tr) => tr.className === "secondary-sim-best");
  expect(shaded).toHaveLength(1);
  const nearest = shaded[0];
  expect(screen.queryByText("該当")).toBeNull();
  expect(within(nearest).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["2,700", "13.50%", "1,350", "3,340", "16.70%"]);
  expect(within(nearest).getByRole("rowheader").textContent).toBe("2億円");
});

it("配偶者なしは総額と負担率の2列だけで、2次相続の見出しを出さない", () => {
  render(<TaxQuickTablePrintView snapshot={snapshot} table={table(false)} />);
  expect(screen.queryByText("2次相続（配偶者なし）")).toBeNull();
  expect(within(screen.getAllByRole("row")[2]).getAllByRole("cell")).toHaveLength(2);
});
