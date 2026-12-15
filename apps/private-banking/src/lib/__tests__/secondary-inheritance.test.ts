import { describe, expect, it } from "vitest";
import { createInheritanceTaxRequest } from "@/lib/inheritance-tax-integration";
import { unprintableSections, type Portfolio, type Snapshot } from "@/lib/portfolio-view";
import {
  carryOverSecondaryInheritanceSimulation,
  combinedTaxSpread,
  parseSecondaryInheritanceSimulation,
  recommendedScenario,
  secondaryEstateJpy,
  secondaryInheritanceState,
  type SecondaryScenario,
} from "@/lib/secondary-inheritance";

const scenario = (spouseSharePercent: number, combinedTaxJpy: number): SecondaryScenario => ({
  spouseSharePercent, spouseAcquiredJpy: 0, primaryTaxJpy: combinedTaxJpy, secondaryEstateJpy: 0, secondaryTaxJpy: 0, combinedTaxJpy,
});

const planning = { hasSpouse: true, heirRank: "rank1", heirCount: 2 } as Portfolio["planning"];
const familyMembers = [
  { id: 101, name: "架空 花子", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" },
  { id: 102, name: "架空 一郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
  { id: 103, name: "架空 次郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
] as Portfolio["familyMembers"];
const baseSnapshot = {
  id: 5, label: "現在", asOfDate: "2026-12-31", fiscalYear: 2026, isCurrent: true,
  estimatedInheritanceTax: 0, inheritanceTaxCalculation: null, otherTaxes: 0, successionCosts: 0, inheritanceTaxUpdatedAt: null,
  fxRates: {}, updatedAt: "2026-12-01T00:00:00.000Z",
  positions: [{ id: 1, side: "ASSET", category: "DEPOSIT", valueJpy: 300_000_000, sortOrder: 0, note: "", allocations: [] }],
} as unknown as Snapshot;
const signatureOf = (snapshot: Snapshot) => createInheritanceTaxRequest({ planning, familyMembers, snapshots: [snapshot] } as unknown as Portfolio).source.requestSignature;
const withResult = (snapshot: Snapshot, requestSignature = signatureOf(snapshot)): Snapshot => ({
  ...snapshot,
  secondaryInheritanceSimulation: {
    spouseOwnAssetsJpy: 50_000_000,
    result: { calculatedAt: "2026-12-15T00:00:00.000Z", requestSignature, heirCount: 2, primaryEstateValueJpy: 300_000_000, recommendedPercent: 25, scenarios: [scenario(0, 10), scenario(25, 8)] },
  },
});

describe("二次相続の試算の保存値", () => {
  it("形の合うものだけ読み、壊れた値は保存されていない扱いにする", () => {
    const saved = withResult(baseSnapshot).secondaryInheritanceSimulation;
    expect(parseSecondaryInheritanceSimulation(saved)).toEqual(saved);
    expect(parseSecondaryInheritanceSimulation({ spouseOwnAssetsJpy: 1, result: null })).toEqual({ spouseOwnAssetsJpy: 1, result: null });
    expect(parseSecondaryInheritanceSimulation(null)).toBeNull();
    expect(parseSecondaryInheritanceSimulation({ spouseOwnAssetsJpy: -1, result: null })).toBeNull();
    expect(parseSecondaryInheritanceSimulation({ spouseOwnAssetsJpy: 1, result: { scenarios: [] } })).toBeNull();
  });

  it("翌期更新では固有財産だけ引き継ぎ、結果は写さない", () => {
    expect(carryOverSecondaryInheritanceSimulation(withResult(baseSnapshot).secondaryInheritanceSimulation)).toEqual({ spouseOwnAssetsJpy: 50_000_000, result: null });
    expect(carryOverSecondaryInheritanceSimulation(null)).toBeNull();
    expect(carryOverSecondaryInheritanceSimulation("壊れた値")).toBeNull();
  });
});

describe("二次相続の計算の補助", () => {
  it("二次の遺産額は固有財産＋一次の取得額を1万円単位に丸める", () => {
    expect(secondaryEstateJpy(50_000_000, 123_456_789)).toBe(173_460_000);
    expect(secondaryEstateJpy(0, 4_999)).toBe(0);
  });

  it("合計最小のパターンを選び、同額なら取得割合の小さい方を残す", () => {
    expect(recommendedScenario([scenario(0, 30), scenario(25, 20), scenario(50, 20), scenario(75, 40)]).spouseSharePercent).toBe(25);
    expect(combinedTaxSpread([scenario(0, 30), scenario(25, 20), scenario(75, 40)])).toBe(20);
  });
});

describe("secondaryInheritanceState（保存済みの試算が今の内容と合うか）", () => {
  const state = (snapshot: Snapshot, plan = planning) => secondaryInheritanceState({ planning: plan, familyMembers }, snapshot);

  it("配偶者と子がいなければ試算できない", () => {
    expect(state(withResult(baseSnapshot), { ...planning, hasSpouse: false })).toBe("unavailable");
    expect(state(withResult(baseSnapshot), { ...planning, heirRank: "rank2" } as Portfolio["planning"])).toBe("unavailable");
  });

  it("試算前・固有財産だけ写した年度は none", () => {
    expect(state(baseSnapshot)).toBe("none");
    expect(state({ ...baseSnapshot, secondaryInheritanceSimulation: { spouseOwnAssetsJpy: 1, result: null } })).toBe("none");
  });

  it("試算直後と更新日時・メモだけの変更は fresh、評価額や家族構成が変われば changed", () => {
    const saved = withResult(baseSnapshot);
    expect(state(saved)).toBe("fresh");
    expect(state({ ...saved, updatedAt: "2026-12-20T00:00:00.000Z", positions: saved.positions.map((position) => ({ ...position, note: "面談メモ" })) })).toBe("fresh");
    expect(state({ ...saved, positions: saved.positions.map((position) => ({ ...position, valueJpy: 310_000_000 })) })).toBe("changed");
    expect(state(saved, { ...planning, heirCount: 3 })).toBe("changed");
  });

  it("過去の年度を見ていても、その年度の内容で判定する", () => {
    expect(state({ ...withResult(baseSnapshot), isCurrent: false })).toBe("fresh");
  });
});

describe("印刷の「二次相続の試算」", () => {
  it("前提どおりの試算があるときだけ選べ、それ以外は理由を返す", () => {
    const calculated = { inheritanceTaxCalculation: {} } as unknown as Snapshot;
    expect(unprintableSections(calculated, "fresh", "ready")).toEqual({});
    expect(unprintableSections(calculated, "none", "ready")).toEqual({ "secondary-inheritance": "試算後に選択可" });
    expect(unprintableSections(calculated, "changed", "ready")).toEqual({ "secondary-inheritance": "試算し直した後に選択可" });
    expect(unprintableSections(calculated, "unavailable", "ready")).toEqual({ "secondary-inheritance": "配偶者と子がいる場合に選択可" });
  });
});
