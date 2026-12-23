// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SecondaryInheritanceSimulator } from "@/components/secondary-inheritance-simulator";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const snapshot = { id: 1, fiscalYear: 2026, positions: [], secondaryInheritanceSimulation: null } as unknown as Snapshot;
const show = (planning: Partial<Portfolio["planning"]>) => render(<SecondaryInheritanceSimulator
  householdId={1} snapshot={snapshot} planning={planning as Portfolio["planning"]} familyMembers={[]}
  familyHref="/customers/1/family" onSaved={async () => {}} />);

describe("二次相続の試算の画面", () => {
  it("配偶者と子がいれば、固有財産を入れて試算できる", () => {
    show({ hasSpouse: true, heirRank: "rank1", heirCount: 1 });
    expect(screen.getByRole("heading", { level: 1, name: "二次相続の試算" })).toBeTruthy();
    expect(screen.getByLabelText("配偶者の固有財産")).toBeTruthy();
    expect(screen.getByRole("button", { name: "試算する" })).toBeTruthy();
  });

  it("試算できない家族構成では、入力欄の代わりに理由と親族関係への入口を出す", () => {
    show({ hasSpouse: false, heirRank: "rank1", heirCount: 1 });
    expect(screen.queryByLabelText("配偶者の固有財産")).toBeNull();
    expect(screen.getByText("配偶者と子がいる場合に試算できます。")).toBeTruthy();
    expect(screen.getByRole("link", { name: "親族関係を開く" }).getAttribute("href")).toBe("/customers/1/family");
  });
});
