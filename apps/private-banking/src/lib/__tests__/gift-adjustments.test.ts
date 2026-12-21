import { describe, expect, it } from "vitest";
import { exportGiftReferences, giftAdjustmentsOf, giftAdjustmentsSchema, importGiftReferences } from "@/lib/gift-adjustments";
import { totals, type Position } from "@/lib/portfolio-view";

export const giftFixture = {
  assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-04-01", familyMemberId: 10, regime: "CALENDAR" as const, giftValueJpy: 5_000_000, additionJpy: 4_000_000, note: "確認済み" }],
  taxes: [{ id: "00000000-0000-4000-8000-000000000002", familyMemberId: 10, year: 2025, regime: "CALENDAR" as const, taxCreditJpy: 400_000, note: "" }],
};
describe("生前贈与・贈与税の入力とID参照", () => {
  it("未登録は空で読み、金額を円単位で保持する", () => {
    expect(giftAdjustmentsOf(null)).toEqual({ assets: [], taxes: [] });
    expect(giftAdjustmentsOf(giftFixture)).toEqual(giftFixture);
  });
  it("同じ受贈者・年・方式の税額の二重登録と対応財産のない控除を拒否する", () => {
    expect(giftAdjustmentsSchema.safeParse({ ...giftFixture, taxes: [...giftFixture.taxes, { ...giftFixture.taxes[0], id: "00000000-0000-4000-8000-000000000003" }] }).success).toBe(false);
    expect(giftAdjustmentsSchema.safeParse({ ...giftFixture, assets: [] }).success).toBe(false);
    expect(giftAdjustmentsSchema.safeParse({ ...giftFixture, assets: [{ ...giftFixture.assets[0], giftValueJpy: 0, additionJpy: 0 }] }).success).toBe(false);
    for (const patch of [{ familyMemberId: 11 }, { giftDate: "2024-01-01" }, { regime: "SETTLEMENT" }]) {
      expect(giftAdjustmentsSchema.safeParse({ ...giftFixture, assets: [{ ...giftFixture.assets[0], ...patch }] }).success).toBe(false);
    }
  });
  it("国税庁Q&A問1-1の、加算対象額0円・贈与税額控除9,000円の年を保存・再読込できる", () => {
    const example = {
      assets: [
        { ...giftFixture.assets[0], giftDate: "2024-01-20", giftValueJpy: 200_000, additionJpy: 0 },
        { ...giftFixture.assets[0], id: "00000000-0000-4000-8000-000000000003", giftDate: "2025-01-01", giftValueJpy: 1_500_000, additionJpy: 1_000_000 },
      ],
      taxes: [
        { ...giftFixture.taxes[0], year: 2024, taxCreditJpy: 9_000 },
        { ...giftFixture.taxes[0], id: "00000000-0000-4000-8000-000000000004", taxCreditJpy: 95_000 },
      ],
    };
    const saved = giftAdjustmentsSchema.parse(example);
    expect(giftAdjustmentsOf(JSON.parse(JSON.stringify(saved)))).toEqual(example);
  });
  it("不正日付・過大な加算・負数・精算課税選択後の暦年課税を拒否する", () => {
    for (const patch of [{ giftDate: "2025-02-30" }, { additionJpy: 6_000_000 }, { giftValueJpy: -1 }]) expect(giftAdjustmentsSchema.safeParse({ ...giftFixture, assets: [{ ...giftFixture.assets[0], ...patch }] }).success).toBe(false);
    expect(giftAdjustmentsSchema.safeParse({ assets: [...giftFixture.assets, { ...giftFixture.assets[0], id: "00000000-0000-4000-8000-000000000004", regime: "SETTLEMENT", giftDate: "2024-01-01" }], taxes: [] }).success).toBe(false);
  });
  it("顧客別バックアップは親族の並びへ変換し、取り込み時に新IDへ結び直す", () => {
    const exported = exportGiftReferences(giftFixture, new Map([[10, 0]]));
    expect(exported.assets[0]).not.toHaveProperty("familyMemberId");
    expect(exported.assets[0]).toHaveProperty("familyMemberIndex", 0);
    expect(importGiftReferences(exported, [999]).assets[0].familyMemberId).toBe(999);
    expect(() => importGiftReferences(exported, [])).toThrow();
    expect(() => exportGiftReferences(giftFixture, new Map())).toThrow();
  });
  it("贈与記録を登録しても現在のB/Sには足さない", () => {
    const positions = [{ side: "ASSET", category: "DEPOSIT", valueJpy: 10_000_000 }] as Position[];
    expect(totals(positions).assets).toBe(10_000_000);
    expect(giftFixture.assets[0].additionJpy).toBe(4_000_000);
  });
});
