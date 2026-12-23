// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SecondaryInheritanceSimulator } from "@/components/secondary-inheritance-simulator";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const snapshot = { id: 1, fiscalYear: 2026, positions: [], secondaryInheritanceSimulation: null } as unknown as Snapshot;
const show = (planning: Partial<Portfolio["planning"]>, target: Snapshot = snapshot) => render(<SecondaryInheritanceSimulator
  householdId={1} snapshot={target} planning={planning as Portfolio["planning"]} familyMembers={[]}
  familyHref="/customers/1/family" onSaved={async () => {}} />);

describe("二次相続の試算の画面", () => {
  it("配偶者と子がいれば、固有財産を入れて試算できる", () => {
    show({ hasSpouse: true, heirRank: "rank1", heirCount: 1 });
    expect(screen.getByRole("heading", { level: 1, name: "二次相続の試算" })).toBeTruthy();
    expect(screen.getByLabelText("配偶者の固有財産")).toBeTruthy();
    expect(screen.getByRole("button", { name: "試算する" })).toBeTruthy();
  });

  it("保存済みの結果には前提だけを添え、試算日時は出さない", () => {
    const scenario = { spouseSharePercent: 0, spouseAcquiredJpy: 0, primaryTaxJpy: 0, secondaryEstateJpy: 0, secondaryTaxJpy: 0, combinedTaxJpy: 0 };
    show({ hasSpouse: true, heirRank: "rank1", heirCount: 1 }, {
      ...snapshot,
      secondaryInheritanceSimulation: { spouseOwnAssetsJpy: 50_000_000, result: { calculatedAt: "2026-12-23T00:00:00.000Z", requestSignature: "", heirCount: 1, primaryEstateValueJpy: 100_000_000, recommendedPercent: 0, scenarios: [scenario] } },
    });
    expect(screen.getByText(/二次の相続人 1人/).textContent).toMatch(/^配偶者の固有財産/);
    expect(document.body.textContent).not.toContain("に試算／");
  });

  it("試算できない家族構成では、入力欄の代わりに理由と親族関係への入口を出す", () => {
    show({ hasSpouse: false, heirRank: "rank1", heirCount: 1 });
    expect(screen.queryByLabelText("配偶者の固有財産")).toBeNull();
    expect(screen.getByText("配偶者と子がいる場合に試算できます。")).toBeTruthy();
    expect(screen.getByRole("link", { name: "親族関係を開く" }).getAttribute("href")).toBe("/customers/1/family");
  });
});
