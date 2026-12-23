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
 * 画面に出ている並びへ、削除の取り消しを待っている明細を元の位置（登録済みの並びで直前にある行のすぐ後ろ）へ戻す。
 * この区分に登録の無い明細は含めない。
 */
export function restoreHiddenIds(visibleIds: readonly number[], registeredIds: readonly number[], hiddenIds: ReadonlySet<number>): number[] {
  const order = [...visibleIds];
  registeredIds.forEach((id, index) => {
    if (!hiddenIds.has(id) || order.includes(id)) return;
    order.splice(index === 0 ? 0 : order.indexOf(registeredIds[index - 1]) + 1, 0, id);
  });
  return order;
}

/**
 * 選んだ行を、互いの順番を保ったまま1つずつ上（-1）か下（1）へ動かした並びを返す。
 * 端に着いた行はそこで止まり、残りの行だけが詰まっていく。1行も動かないときは null。
 */
export function moveSelectedRows<T>(rows: readonly T[], isSelected: (row: T) => boolean, direction: -1 | 1): T[] | null {
  const next = [...rows];
  let moved = false;
  for (let step = 1; step < next.length; step += 1) {
    const from = direction === -1 ? step : next.length - 1 - step;
    const to = from + direction;
    if (!isSelected(next[from]) || isSelected(next[to])) continue;
    [next[from], next[to]] = [next[to], next[from]];
    moved = true;
  }
  return moved ? next : null;
}
