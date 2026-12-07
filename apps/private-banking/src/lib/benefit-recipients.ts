import type { AssetDetails, BenefitAllocation } from "./portfolio-view";
import { legalHeirMemberRoster } from "./family";
import type { Prisma } from "@prisma/client";

export type BenefitMember = { id: number; name: string; relationship?: string; acquisitionReason?: string };

export function isBenefitLegalHeir(allocation: Pick<BenefitAllocation, "recipient" | "familyMemberId">, members: readonly BenefitMember[], legacyNames: ReadonlySet<string>) {
  if (!members.length) return allocation.familyMemberId === undefined && legacyNames.has(allocation.recipient.trim());
  const member = benefitMember(allocation, members);
  if (!member) return false;
  const roster = legalHeirMemberRoster(members as Parameters<typeof legalHeirMemberRoster>[0]);
  return member.id === roster.spouse?.id || roster.heirs.some((heir) => heir.id === member.id);
}
const nameKey = (name: string) => name.normalize("NFKC").replace(/\s/g, "");

/** 通常の人物参照はIDだけ。氏名では検索しない。 */
export function benefitMember(allocation: Pick<BenefitAllocation, "recipient" | "familyMemberId">, members: readonly BenefitMember[]) {
  return allocation.familyMemberId === undefined ? undefined : members.find((member) => member.id === allocation.familyMemberId);
}

/** IDを持たない旧データの移行専用。通常の人物参照では呼ばない。 */
export function migrateLegacyBenefitDetails(details: AssetDetails, category: string, members: readonly BenefitMember[]): AssetDetails {
  const rows = benefitRows(details, category);
  if (!rows.length) return details;
  return { ...details, benefitAllocations: rows.map((row) => {
    if (row.familyMemberId !== undefined || !row.recipient) return row;
    const matches = members.filter((member) => nameKey(member.name) === nameKey(row.recipient));
    return matches.length === 1 ? { ...row, familyMemberId: matches[0].id } : row;
  }) };
}

/** 新形式の保存値はIDと取り分だけ。氏名を二重に保存しない。未移行値のみ保全する。 */
export function storedBenefitDetails(details: AssetDetails): Prisma.InputJsonObject {
  if (!details.benefitAllocations?.length) return details as Prisma.InputJsonObject;
  const { beneficiary, retirementRecipient, ...rest } = details;
  const rows = details.benefitAllocations;
  return {
    ...rest,
    ...(rows[0].familyMemberId === undefined ? { ...(beneficiary ? { beneficiary } : {}), ...(retirementRecipient ? { retirementRecipient } : {}) } : {}),
    benefitAllocations: rows.map(({ recipient, ...row }) => row.familyMemberId === undefined ? { ...row, recipient } : row),
  } as Prisma.InputJsonObject;
}

export function benefitRows(details: AssetDetails, category: string): BenefitAllocation[] {
  if (category !== "INSURANCE" && category !== "RETIREMENT_ALLOWANCE") return [];
  if (details.benefitAllocations?.length) return details.benefitAllocations;
  const recipient = category === "INSURANCE" ? details.beneficiary : details.retirementRecipient;
  return recipient ? [{ recipient, numerator: 1, denominator: 1 }] : [];
}

/** 表示名は毎回親族IDから解決する。DB内の氏名は表示不能時に保全する控え。 */
export function resolveBenefitDetails(details: AssetDetails, category: string, members: readonly BenefitMember[]): AssetDetails {
  const rows = benefitRows(details, category);
  if (!rows.length) return details;
  const benefitAllocations = rows.map((row) => {
    const member = benefitMember(row, members);
    return member ? { ...row, recipient: member.name } : { ...row, recipient: row.recipient ?? "（受取人を再指定してください）" };
  });
  const key = category === "INSURANCE" ? "beneficiary" : "retirementRecipient";
  return { ...details, [key]: benefitAllocations[0].recipient, benefitAllocations };
}

export function invalidBenefitMember(details: AssetDetails, category: string, members: readonly BenefitMember[]) {
  return benefitRows(details, category).some((row) => row.familyMemberId !== undefined && !members.some((member) => member.id === row.familyMemberId));
}

/** 顧客単位のJSONはDBのIDでなく、同梱した親族一覧の位置で持ち運ぶ。 */
export function exportBenefitReferences(details: unknown, indexById: ReadonlyMap<number, number>) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return details;
  const value = details as AssetDetails;
  if (!value.benefitAllocations) return value;
  return { ...value, benefitAllocations: value.benefitAllocations.map(({ familyMemberId, ...row }) => {
    if (familyMemberId === undefined) return row;
    const familyMemberIndex = indexById.get(familyMemberId);
    if (familyMemberIndex === undefined) throw new Error("受取人の親族が見つかりません。受取人を再指定してください。");
    return { ...row, familyMemberIndex };
  }) };
}

export function importBenefitReferences(details: unknown, memberIds: readonly number[]) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return details;
  const value = details as Record<string, unknown>;
  if (!Array.isArray(value.benefitAllocations)) return value;
  return { ...value, benefitAllocations: value.benefitAllocations.map((row: BenefitAllocation & { familyMemberIndex?: number }) => {
    const { familyMemberIndex, familyMemberId, ...rest } = row;
    void familyMemberId;
    // 旧ファイルの氏名は保全。移行中のDB IDは他顧客への誤参照を防ぐため持ち込まない。
    if (familyMemberIndex === undefined) return rest;
    const id = Number.isInteger(familyMemberIndex) && familyMemberIndex >= 0 ? memberIds[familyMemberIndex] : undefined;
    if (id === undefined) throw new Error("受取人の親族がバックアップに見つかりません。");
    return { ...rest, familyMemberId: id };
  }) };
}
