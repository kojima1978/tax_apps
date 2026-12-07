import { describe, expect, it } from "vitest";
import { benefitMember, exportBenefitReferences, importBenefitReferences, invalidBenefitMember, isBenefitLegalHeir, migrateLegacyBenefitDetails, resolveBenefitDetails, storedBenefitDetails } from "../benefit-recipients";
import type { AssetDetails } from "../portfolio-view";

const members = [
  { id: 11, name: "新しい氏名", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" },
  { id: 12, name: "同名の親族", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
  { id: 13, name: "同名の親族", relationship: "SIBLING", acquisitionReason: "INHERITANCE" },
];
const row = { recipient: "古い氏名", familyMemberId: 11, numerator: 1, denominator: 1 };

describe("給付金の受取人の親族ID", () => {
  it.each(["INSURANCE", "RETIREMENT_ALLOWANCE"])("%s は改名後もIDから最新名を表示し、保存済みデータは変更しない", (category) => {
    const original = { beneficiary: "古い氏名", benefitAllocations: [row], deathBenefit: 10000000 };
    const resolved = resolveBenefitDetails(original, category, members);
    expect(resolved.benefitAllocations?.[0]).toEqual({ ...row, recipient: "新しい氏名" });
    expect(resolved[category === "INSURANCE" ? "beneficiary" : "retirementRecipient"]).toBe("新しい氏名");
    expect(original.benefitAllocations[0].recipient).toBe("古い氏名");
  });

  it("旧形式は一意に一致した氏名だけをIDへ移行する（全角空白も吸収）", () => {
    expect(migrateLegacyBenefitDetails({ beneficiary: "新しい　氏名" }, "INSURANCE", members).benefitAllocations?.[0].familyMemberId).toBe(11);
    expect(benefitMember({ recipient: "同名の親族" }, members)).toBeUndefined();
    expect(benefitMember({ recipient: "未登録" }, members)).toBeUndefined();
  });

  it("新規の保存値に氏名を残さず、通常の参照は名前で検索しない", () => {
    expect(storedBenefitDetails({ beneficiary: "古い氏名", benefitAllocations: [row] })).toEqual({ benefitAllocations: [{ familyMemberId: 11, numerator: 1, denominator: 1 }] });
    expect(benefitMember({ recipient: "新しい氏名" }, members)).toBeUndefined();
  });

  it("削除済み・別世帯のIDは同じ名前の別人へ付け替えない", () => {
    const details = { benefitAllocations: [{ ...row, recipient: "新しい氏名", familyMemberId: 999 }] };
    expect(invalidBenefitMember(details, "INSURANCE", members)).toBe(true);
    expect(benefitMember(details.benefitAllocations[0], members)).toBeUndefined();
  });

  it("同姓同名でもIDにより法定相続人とそれ以外を区別する", () => {
    expect(isBenefitLegalHeir({ recipient: "同名の親族", familyMemberId: 12 }, members, new Set())).toBe(true);
    expect(isBenefitLegalHeir({ recipient: "同名の親族", familyMemberId: 13 }, members, new Set(["同名の親族"]))).toBe(false);
    expect(isBenefitLegalHeir({ recipient: "同名の親族" }, members, new Set(["同名の親族"]))).toBe(false);
  });

  it("顧客バックアップで配分を保ち、新規取り込み先の親族IDへ付け替える", () => {
    const original = { benefitAllocations: [{ ...row, numerator: 1, denominator: 3 }, { ...row, familyMemberId: 12, numerator: 2, denominator: 3 }] };
    const exported = exportBenefitReferences(original, new Map([[11, 0], [12, 1]]));
    expect(JSON.stringify(exported)).not.toContain("familyMemberId");
    const imported = importBenefitReferences(exported, [201, 202]) as AssetDetails;
    expect(imported.benefitAllocations?.map((item) => item.familyMemberId)).toEqual([201, 202]);
    expect(imported.benefitAllocations?.map((item) => item.denominator)).toEqual([3, 3]);
    expect(resolveBenefitDetails(imported, "INSURANCE", [{ id: 201, name: "取込後の氏名" }, { id: 202, name: "別の親族" }]).beneficiary).toBe("取込後の氏名");
  });

  it("バックアップの不正な親族参照は拒否し、旧氏名だけの行は保全する", () => {
    expect(() => importBenefitReferences({ benefitAllocations: [{ ...row, familyMemberIndex: 2 }] }, [201])).toThrow();
    const legacy = { beneficiary: "旧氏名", benefitAllocations: [{ recipient: "旧氏名", numerator: 1, denominator: 1 }] };
    expect(importBenefitReferences(legacy, [201])).toEqual(legacy);
  });
});
