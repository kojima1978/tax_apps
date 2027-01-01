import { parseDateOnlyUtc } from "./snapshot-date";

export const relationshipOptions = [
  { value: "SELF", label: "本人" },
  { value: "SPOUSE", label: "配偶者" },
  { value: "CHILD", label: "子" },
  { value: "GRANDCHILD", label: "孫" },
  { value: "PARENT", label: "父母" },
  { value: "GRANDPARENT", label: "祖父母" },
  { value: "SIBLING", label: "兄弟姉妹" },
  { value: "NIECE_NEPHEW", label: "甥・姪" },
  { value: "OTHER", label: "その他" },
] as const;

const relationshipWords = [
  ...relationshipOptions.map(({ label }) => label),
  "夫", "妻", "父", "母", "祖父", "祖母", "養子", "兄", "弟", "姉", "妹", "甥", "姪", "[長次二三四五]男", "[長次二三四五]女",
].join("|");
const relationshipNamePattern = new RegExp(`^(?:${relationshipWords})[\\s　]*[0-9０-９]*$`);

/** 氏名の欄に「配偶者」「子1」のような続柄だけが入っているか（氏名がまだ分からないときの仮の登録）。 */
export const isRelationshipOnlyName = (name: string) => relationshipNamePattern.test(name.trim());

export const relativeRelationshipOptions = relationshipOptions.filter(({ value }) => value !== "SELF");

export const acquisitionReasonOptions = [
  { value: "INHERITANCE", label: "相続" },
  { value: "BEQUEST", label: "遺贈" },
  { value: "GIFT", label: "生前贈与" },
  { value: "OTHER", label: "その他" },
] as const;

export const disabilityOptions = [
  { value: "NONE", label: "該当なし" },
  { value: "GENERAL", label: "一般障害者" },
  { value: "SPECIAL", label: "特別障害者" },
] as const;

export type Relationship = typeof relationshipOptions[number]["value"];
export type AcquisitionReason = typeof acquisitionReasonOptions[number]["value"];
export type DisabilityCategory = typeof disabilityOptions[number]["value"];

export type FamilyMember = {
  id: number;
  name: string;
  nameKana: string;
  relationship: Relationship;
  acquisitionReason: AcquisitionReason;
  civilShareNumerator: number | null;
  civilShareDenominator: number | null;
  taxShareNumerator: number | null;
  taxShareDenominator: number | null;
  specialTaxAddition: boolean;
  disabilityCategory: DisabilityCategory;
  birthDate: string | null;
  note: string;
  sortOrder: number;
};

export type FamilyMemberDraft = Omit<FamilyMember, "id"> & { id?: number };

export const relationshipLabels = Object.fromEntries(relationshipOptions.map(({ value, label }) => [value, label])) as Record<Relationship, string>;
export const acquisitionReasonLabels = Object.fromEntries(acquisitionReasonOptions.map(({ value, label }) => [value, label])) as Record<AcquisitionReason, string>;
export const disabilityLabels = Object.fromEntries(disabilityOptions.map(({ value, label }) => [value, label])) as Record<DisabilityCategory, string>;

const rank1 = new Set<Relationship>(["CHILD", "GRANDCHILD"]);
const rank2 = new Set<Relationship>(["PARENT", "GRANDPARENT"]);
const rank3 = new Set<Relationship>(["SIBLING", "NIECE_NEPHEW"]);

export function familyComposition(members: Pick<FamilyMemberDraft, "relationship" | "acquisitionReason">[]) {
  const heirs = members.filter((member) => member.acquisitionReason === "INHERITANCE" && member.relationship !== "SELF");
  const hasSpouse = heirs.some((member) => member.relationship === "SPOUSE");
  const selectedRank = heirs.some((member) => rank1.has(member.relationship))
    ? "rank1"
    : heirs.some((member) => rank2.has(member.relationship))
      ? "rank2"
      : heirs.some((member) => rank3.has(member.relationship))
        ? "rank3"
        : "none";
  const selectedRelationships = selectedRank === "rank1" ? rank1 : selectedRank === "rank2" ? rank2 : selectedRank === "rank3" ? rank3 : new Set<Relationship>();
  return {
    hasSpouse,
    heirRank: selectedRank as "none" | "rank1" | "rank2" | "rank3",
    heirCount: heirs.filter((member) => selectedRelationships.has(member.relationship)).length,
  };
}

/**
 * 法定相続人の並び。配偶者と、選択中の相続順位の親族を members の並び順のまま返す。
 * 相続税APIは相続人を人数でしか受け取らないため、死亡保険金・死亡退職金の受取人は
 * 「何番目の相続人か」で指定する。その index の定義元はこの並びだけにする。
 * 判定基準は familyComposition と同じ（相続で取得する配偶者＋選択中の相続順位の親族）。
 */
export function legalHeirRoster(members: Pick<FamilyMemberDraft, "name" | "relationship" | "acquisitionReason">[]) {
  const { heirRank } = familyComposition(members);
  const selected = heirRank === "rank1" ? rank1 : heirRank === "rank2" ? rank2 : heirRank === "rank3" ? rank3 : new Set<Relationship>();
  const eligible = members.filter((member) => member.acquisitionReason === "INHERITANCE" && member.name.trim());
  return {
    spouseNames: eligible.filter((member) => member.relationship === "SPOUSE").map((member) => member.name.trim()),
    heirNames: eligible.filter((member) => selected.has(member.relationship)).map((member) => member.name.trim()),
  };
}

/** 法定相続人をID付きで、相続税APIの並び（配偶者→同順位の相続人）にそろえて返す。 */
export function legalHeirMemberRoster<T extends Pick<FamilyMemberDraft, "id" | "name" | "relationship" | "acquisitionReason">>(members: T[]) {
  const { heirRank } = familyComposition(members);
  const selected = heirRank === "rank1" ? rank1 : heirRank === "rank2" ? rank2 : heirRank === "rank3" ? rank3 : new Set<Relationship>();
  const eligible = members.filter((member) => member.acquisitionReason === "INHERITANCE" && member.name.trim());
  return {
    spouse: eligible.find((member) => member.relationship === "SPOUSE") ?? null,
    heirs: eligible.filter((member) => selected.has(member.relationship)),
  };
}

/**
 * 法定相続人にあたる親族の氏名。生命保険金・死亡退職金の非課税枠は、
 * 法定相続人が受け取る分にだけ適用されるため、受取人の判定に使う。
 */
export function legalHeirNames(members: Pick<FamilyMemberDraft, "name" | "relationship" | "acquisitionReason">[]) {
  const { spouseNames, heirNames } = legalHeirRoster(members);
  return new Set([...spouseNames, ...heirNames]);
}

/**
 * 氏名の select に並べる選択肢。既存データの自由入力値は選択肢に足して保全する。
 * 選択肢から外れた名前を黙って落とすと、開いて保存し直しただけで受取人が消え、
 * 非課税枠の判定（法定相続人かどうか）が変わってしまう。
 */
export function personSelectOptions(people: string[], value: string) {
  return people.includes(value) || value === "" ? people : [value, ...people];
}

function share(numerator: number, denominator: number) {
  return { numerator, denominator };
}

export function legalShareFor(member: Pick<FamilyMemberDraft, "relationship">, members: Pick<FamilyMemberDraft, "relationship" | "acquisitionReason">[]) {
  const composition = familyComposition(members);
  if (member.relationship === "SELF" || member.relationship === "OTHER") return null;
  const isSpouse = member.relationship === "SPOUSE";
  if (isSpouse && !composition.hasSpouse) return null;
  if (isSpouse) {
    if (composition.heirRank === "rank1") return share(1, 2);
    if (composition.heirRank === "rank2") return share(2, 3);
    if (composition.heirRank === "rank3") return share(3, 4);
    return share(1, 1);
  }
  const memberRank = rank1.has(member.relationship) ? "rank1" : rank2.has(member.relationship) ? "rank2" : rank3.has(member.relationship) ? "rank3" : "none";
  if (memberRank !== composition.heirRank || composition.heirCount === 0) return null;
  const commonDenominator = composition.hasSpouse
    ? composition.heirRank === "rank1" ? 2 : composition.heirRank === "rank2" ? 3 : 4
    : 1;
  const groupNumerator = composition.hasSpouse ? 1 : 1;
  return share(groupNumerator, commonDenominator * composition.heirCount);
}

/**
 * 基準日当日の満年齢。日付が実在しなければ null（別の日の年齢を出さない）。
 *
 * 実在の確認は `parseDateOnlyUtc` に任せる ── `new Date("2026-02-31T00:00:00Z")` は
 * 3月3日 になるので、自分で組むと 2月31日 生まれが3月3日生まれとして数えられる。
 */
export function ageOnDate(birthDate: string | null, referenceDate: string) {
  if (!birthDate) return null;
  const birth = parseDateOnlyUtc(birthDate);
  const reference = parseDateOnlyUtc(referenceDate);
  if (birth === null || reference === null || birth > reference) return null;
  let age = reference.getUTCFullYear() - birth.getUTCFullYear();
  if (
    reference.getUTCMonth() < birth.getUTCMonth()
    || (reference.getUTCMonth() === birth.getUTCMonth() && reference.getUTCDate() < birth.getUTCDate())
  ) age -= 1;
  return age;
}

/** 相続税額の2割加算が原則かかる続柄か。配偶者と1親等の血族（子・父母）以外は対象になる。 */
export function defaultSpecialTaxAddition(relationship: Relationship) {
  return !(["SELF", "SPOUSE", "CHILD", "PARENT"] as Relationship[]).includes(relationship);
}

/** 未成年者控除の基準年齢。これに達していない相続人が対象になる。 */
export const MINOR_CREDIT_AGE = 18;

/**
 * 税額の加算・控除の該当有無。印刷の家族一覧に出す4項目で、判定の定義元はここだけにする。
 *
 * 2割加算は登録値そのままだが、残る3つは導出になる。配偶者の税額軽減・未成年者控除・
 * 障害者控除はいずれも相続人が対象で、「相続人か」は法定相続分が付くかどうかと同じなので
 * `legalShareFor` の結果で判定する（概算計算が相続人を拾う基準と揃える）。
 *
 * 未成年者控除だけは、生年月日が未登録だと年齢が出ず判定できないため `null` を返す。
 * 該当なしと言い切ると、登録漏れが「対象外」に見えてしまう。
 */
export function taxAdjustmentsFor(
  member: Pick<FamilyMember, "relationship" | "acquisitionReason" | "specialTaxAddition" | "disabilityCategory" | "birthDate">,
  members: Pick<FamilyMemberDraft, "relationship" | "acquisitionReason">[],
  referenceDate: string,
) {
  const isHeir = legalShareFor(member, members) !== null;
  const age = ageOnDate(member.birthDate, referenceDate);
  return {
    specialTaxAddition: member.specialTaxAddition,
    spouseCredit: isHeir && member.relationship === "SPOUSE",
    minorCredit: !isHeir ? false : age === null ? null : age < MINOR_CREDIT_AGE,
    disabilityCredit: isHeir && member.disabilityCategory !== "NONE",
  };
}

/**
 * 基準日時点の満年齢による控除額の目安（円）。年数の端数は切り上げ。
 * 過去の控除利用、居住要件、実際の取得額・納付税額は判定せず、税額計算には反映しない。
 * 生年月日などが不明な対象者は、0円と区別するため null を返す。
 */
export function taxCreditAmountsFor(
  member: Parameters<typeof taxAdjustmentsFor>[0],
  members: Parameters<typeof taxAdjustmentsFor>[1],
  referenceDate: string,
) {
  const adjustments = taxAdjustmentsFor(member, members, referenceDate);
  const age = ageOnDate(member.birthDate, referenceDate);
  const acquires = member.acquisitionReason === "INHERITANCE" || member.acquisitionReason === "BEQUEST";
  return {
    minorJpy: !acquires || adjustments.minorCredit === false ? 0
      : age === null ? null : Math.max(0, MINOR_CREDIT_AGE - age) * 100_000,
    disabilityJpy: !acquires || !adjustments.disabilityCredit ? 0
      : age === null ? null : Math.max(0, 85 - age) * (member.disabilityCategory === "SPECIAL" ? 200_000 : 100_000),
  };
}

export type ShareValue = { numerator: number; denominator: number };

/** 法定相続分の入力欄に出す文字。未入力は空欄。 */
export function formatShareText(numerator: number | null, denominator: number | null) {
  return numerator === null || denominator === null ? "" : `${numerator}/${denominator}`;
}

/**
 * 「1/2」形式の入力を分子・分母に分ける。全角数字・全角スラッシュ・空白も受け付け、
 * 分母を省いた「1」は 1/1 とみなす。空欄は null、読めない入力と分母0は "invalid"。
 */
export function parseShareText(text: string): ShareValue | null | "invalid" {
  const normalized = text.normalize("NFKC").replace(/\s/g, "");
  if (!normalized) return null;
  const match = /^(\d+)(?:\/(\d+))?$/.exec(normalized);
  if (!match) return "invalid";
  const numerator = Number(match[1]);
  const denominator = match[2] === undefined ? 1 : Number(match[2]);
  return denominator === 0 ? "invalid" : { numerator, denominator };
}
