import { describe, expect, it } from "vitest";
import { type FamilyMember, taxCreditAmountsFor } from "@/lib/family";

const relative = (overrides: Partial<FamilyMember> = {}): FamilyMember => ({
  id: 1, name: "架空家族", nameKana: "", relationship: "CHILD", acquisitionReason: "INHERITANCE",
  civilShareNumerator: 1, civilShareDenominator: 1, taxShareNumerator: 1, taxShareDenominator: 1,
  specialTaxAddition: false, disabilityCategory: "NONE", birthDate: "2010-12-11", note: "", sortOrder: 0,
  ...overrides,
});
const amounts = (person: FamilyMember, date = "2026-12-10") => taxCreditAmountsFor(person, [person], date);

describe("基準日時点の税額控除の目安", () => {
  it("現在日ではなく基準日を使い、誕生日の前後で未成年者の残年数を判定する", () => {
    const child = relative();
    expect(amounts(child).minorJpy).toBe(300_000);
    expect(amounts(child, "2026-12-11").minorJpy).toBe(200_000);
    expect(amounts(child, "2028-12-10").minorJpy).toBe(100_000);
    expect(amounts(child, "2028-12-11").minorJpy).toBe(0);
  });

  it.each([["GENERAL", 3_600_000], ["SPECIAL", 7_200_000]] as const)("%sの区分で85歳までの端数年を切り上げる", (disabilityCategory, expected) => {
    expect(amounts(relative({ birthDate: "1976-12-11", disabilityCategory })).disabilityJpy).toBe(expected);
  });

  it("85歳の誕生日を迎えたら障害者控除額を0にする", () => {
    const person = relative({ birthDate: "1941-12-11", disabilityCategory: "GENERAL" });
    expect(amounts(person).disabilityJpy).toBe(100_000);
    expect(amounts(person, "2026-12-11").disabilityJpy).toBe(0);
  });

  it.each([null, "2026-02-31", "2027-01-01"])("生年月日%sで年齢不明の場合は0円と区別する", (birthDate) => {
    expect(amounts(relative({ birthDate, disabilityCategory: "GENERAL" }))).toEqual({ minorJpy: null, disabilityJpy: null });
  });

  it("後順位の親族や生前贈与による取得を対象にしない", () => {
    const child = relative();
    const parent = relative({ id: 2, relationship: "PARENT", birthDate: "1976-12-11", disabilityCategory: "SPECIAL" });
    expect(taxCreditAmountsFor(parent, [child, parent], "2026-12-10")).toEqual({ minorJpy: 0, disabilityJpy: 0 });
    expect(amounts(relative({ acquisitionReason: "GIFT", disabilityCategory: "GENERAL" }))).toEqual({ minorJpy: 0, disabilityJpy: 0 });
  });
});
