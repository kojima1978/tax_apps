import { z } from "zod";
import { parseDateOnlyUtc } from "@/lib/snapshot-date";

export const giftRegimes = { CALENDAR: "暦年課税", SETTLEMENT: "相続時精算課税" } as const;
const jpy = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const regime = z.enum(["CALENDAR", "SETTLEMENT"]);
export const giftAssetSchema = z.object({
  id: z.string().uuid(), name: z.string().trim().min(1, "贈与財産名を入力してください。").max(100),
  giftDate: z.string().refine((value) => parseDateOnlyUtc(value) !== null, "贈与日を正しく入力してください。"),
  familyMemberId: z.number().int().positive(), regime,
  giftValueJpy: jpy, additionJpy: jpy, note: z.string().trim().max(500).default(""),
}).strict().refine((row) => row.additionJpy <= row.giftValueJpy, "加算対象額は贈与額以下で入力してください。");
export const giftTaxSchema = z.object({
  id: z.string().uuid(), familyMemberId: z.number().int().positive(),
  year: z.number().int().min(1900).max(2200), regime, taxCreditJpy: jpy,
  note: z.string().trim().max(500).default(""),
}).strict();
export const giftAdjustmentsSchema = z.object({ assets: z.array(giftAssetSchema).max(1000), taxes: z.array(giftTaxSchema).max(1000) }).strict().superRefine((value, context) => {
  const ids = [...value.assets, ...value.taxes].map((row) => row.id);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "明細IDが重複しています。" });
  const keys = value.taxes.map((row) => `${row.familyMemberId}-${row.year}-${row.regime}`);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: "custom", message: "同じ受贈者・贈与年・課税方式の贈与税額は1件にまとめてください。" });
  for (const row of value.taxes) {
    const linked = value.assets.filter((asset) => asset.familyMemberId === row.familyMemberId && Number(asset.giftDate.slice(0, 4)) === row.year && asset.regime === row.regime);
    if (!linked.length) context.addIssue({ code: "custom", message: "贈与税額に対応する受贈者・贈与年・課税方式の贈与財産を登録してください。" });
    // 100万円控除で加算対象額が0円でも、控除前の贈与額に対応する税額控除はあり得る（国税庁Q&A 問1-1）。
    if (linked.length && row.regime === "CALENDAR" && row.taxCreditJpy > 0 && !linked.some((asset) => asset.giftValueJpy > 0)) context.addIssue({ code: "custom", message: "暦年課税の贈与税額控除には、対応する贈与額を1円以上で登録してください。" });
  }
  for (const memberId of new Set(value.assets.map((row) => row.familyMemberId))) {
    const settlements = value.assets.filter((row) => row.familyMemberId === memberId && row.regime === "SETTLEMENT");
    if (settlements.length && value.assets.some((row) => row.familyMemberId === memberId && row.regime === "CALENDAR" && Number(row.giftDate.slice(0, 4)) >= Math.min(...settlements.map((r) => Number(r.giftDate.slice(0, 4)))))) context.addIssue({ code: "custom", message: "相続時精算課税を選択した年以後の同じ受贈者には暦年課税を登録できません。" });
  }
  for (const key of ["giftValueJpy", "additionJpy", "taxCreditJpy"] as const) {
    const sum = [...value.assets, ...value.taxes].reduce((n, row) => n + (key in row ? (row as unknown as Record<string, number>)[key] : 0), 0);
    if (!Number.isSafeInteger(sum)) context.addIssue({ code: "custom", message: "金額の合計が扱える上限を超えています。" });
  }
});
export type GiftAdjustments = z.infer<typeof giftAdjustmentsSchema>;
export type GiftAsset = GiftAdjustments["assets"][number];
export type GiftTax = GiftAdjustments["taxes"][number];
export const giftAdjustmentsOf = (value: unknown): GiftAdjustments => giftAdjustmentsSchema.parse(value ?? { assets: [], taxes: [] });
export const giftMemberIds = (value: unknown) => new Set([...giftAdjustmentsOf(value).assets, ...giftAdjustmentsOf(value).taxes].map((row) => row.familyMemberId));

/** 顧客別バックアップはDB IDを持ち出さず、親族の並びへ変換する。 */
export function exportGiftReferences(value: unknown, memberIndex: ReadonlyMap<number, number>) {
  const data = giftAdjustmentsOf(value);
  const convert = ({ familyMemberId, ...row }: GiftAsset | GiftTax) => {
    const familyMemberIndex = memberIndex.get(familyMemberId);
    if (familyMemberIndex === undefined) throw new Error("贈与の受贈者が見つかりません。");
    return { ...row, familyMemberIndex };
  };
  return { assets: data.assets.map(convert), taxes: data.taxes.map(convert) };
}
export function importGiftReferences(value: unknown, memberIds: readonly number[]): GiftAdjustments {
  if (value == null) return giftAdjustmentsOf(null);
  const input = z.object({ assets: z.array(z.record(z.unknown())), taxes: z.array(z.record(z.unknown())) }).strict().parse(value);
  const convert = ({ familyMemberIndex, familyMemberId, ...row }: Record<string, unknown>) => {
    void familyMemberId;
    const index = z.number().int().min(0).max(memberIds.length - 1).parse(familyMemberIndex);
    return { ...row, familyMemberId: memberIds[index] };
  };
  return giftAdjustmentsOf({ assets: input.assets.map(convert), taxes: input.taxes.map(convert) });
}
