import { realEstateCategories, type Position } from "@/lib/portfolio-view";

const smallLotRules: Record<string, { rate: number; capSqm: number }> = {
  RESIDENTIAL: { rate: 0.8, capSqm: 330 },
  BUSINESS: { rate: 0.8, capSqm: 400 },
  RENTAL: { rate: 0.5, capSqm: 200 },
};

/** 現行の概算用減額。未選択は null。税計算では明細合計後に円単位へ丸める。 */
export function estimateSmallLotReduction(position: Pick<Position, "category" | "valueJpy" | "landArea" | "assetDetails">): number | null {
  const rule = smallLotRules[position.assetDetails?.smallLotType ?? ""];
  if (!rule || !realEstateCategories.includes(position.category)) return null;
  const area = position.landArea ?? 0;
  const coveredRatio = area > 0 ? Math.min(1, rule.capSqm / area) : 1;
  return position.valueJpy * rule.rate * coveredRatio;
}
