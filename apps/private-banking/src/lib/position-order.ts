import { categoryRank, middleClassification, middleClassificationRank, positionSection, propertyTypeOf, type Position } from "@/lib/portfolio-view";

const sectionRank = { ASSET: 0, LIABILITY: 1, CONTINGENT: 2 };

/** 財産目録・分割案の標準順。別帳票の参照番号にも同じ並びを使う。 */
export function comparePositionClassification(a: Position, b: Position) {
  return sectionRank[positionSection(a)] - sectionRank[positionSection(b)]
    || (middleClassificationRank.get(middleClassification(a)) ?? 99) - (middleClassificationRank.get(middleClassification(b)) ?? 99)
    || (categoryRank.get(a.category) ?? 99) - (categoryRank.get(b.category) ?? 99)
    || (propertyTypeOf(a) === "BUILDING" ? 1 : 0) - (propertyTypeOf(b) === "BUILDING" ? 1 : 0);
}

/**
 * 画面に出ている並びへ、削除の取り消しを待っている1件を元の位置（登録済みの並びで直前にある行のすぐ後ろ）へ戻す。
 * 待っている明細が無い・この区分のものでないときは、そのまま返す。
 */
export function restoreHiddenId(visibleIds: readonly number[], registeredIds: readonly number[], hiddenId: number | undefined): number[] {
  const index = hiddenId === undefined ? -1 : registeredIds.indexOf(hiddenId);
  if (hiddenId === undefined || index < 0 || visibleIds.includes(hiddenId)) return [...visibleIds];
  const at = index === 0 ? 0 : visibleIds.indexOf(registeredIds[index - 1]) + 1;
  return [...visibleIds.slice(0, at), hiddenId, ...visibleIds.slice(at)];
}
