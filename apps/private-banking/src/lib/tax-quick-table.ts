import { z } from "zod";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";

/**
 * 印刷の「相続税の早見表」。相続税シミュレーターの早見表（/inheritance-tax-app/table）のうち、
 * 保存済みの概算と同じ相続人の構成で、課税価格の合計額の前後だけを取り出して刷る。
 * 税額はシミュレーターの API（/api/tax-table）が計算し、ここでは範囲の決め方と表示だけを持つ。
 */

/** シミュレーターの早見表と同じ500万円刻み。 */
export const TAX_QUICK_TABLE_STEP_JPY = 5_000_000;
/** 該当行の上下に並べる行数。21行で A4 横1枚に収まる。 */
export const TAX_QUICK_TABLE_ROWS_EACH_SIDE = 10;

export type FamilyComposition = InheritanceTaxCalculation["familyComposition"];

/** 課税価格の合計額に最も近い刻みを中心に、上下10行ずつ（下端は500万円で止め、その分を上へ回す）。 */
export function taxQuickTableRange(estateValueJpy: number) {
  const step = TAX_QUICK_TABLE_STEP_JPY;
  const nearestJpy = Math.max(step, Math.round(estateValueJpy / step) * step);
  const fromEstateValueJpy = Math.max(step, nearestJpy - TAX_QUICK_TABLE_ROWS_EACH_SIDE * step);
  const toEstateValueJpy = fromEstateValueJpy + TAX_QUICK_TABLE_ROWS_EACH_SIDE * 2 * step;
  return { nearestJpy, fromEstateValueJpy, toEstateValueJpy };
}

/** 相続税計算 API と同じサービスの早見表 API。URL は計算 API の設定から組む（設定を2つに増やさない）。 */
export function taxTableApiUrl(calculateUrl: string | undefined) {
  return (calculateUrl ?? "http://inheritance-tax-app:3004/inheritance-tax-app/api/calculate").replace(/\/calculate\/?$/, "/tax-table");
}

const jpy = z.number().finite().int().min(0);
const rate = z.number().finite().min(0);

/** シミュレーターの /api/tax-table の応答のうち、印刷に使う部分。 */
export const taxQuickTableApiSchema = z.object({
  stepJpy: z.literal(TAX_QUICK_TABLE_STEP_JPY),
  rows: z.array(z.object({
    estateValueJpy: jpy,
    totalTaxJpy: jpy,
    effectiveTaxRate: rate,
    taxAfterSpouseDeductionJpy: jpy,
    secondary: z.object({ totalTaxJpy: jpy, effectiveTaxRate: rate }).nullable(),
  })).min(1),
});
export type TaxQuickTableRow = z.infer<typeof taxQuickTableApiSchema>["rows"][number];

/** PB の API が画面へ返す形。どの計算から作った表かを calculatedAt で持つ。 */
export type TaxQuickTable = {
  calculatedAt: string;
  estateValueJpy: number;
  nearestJpy: number;
  familyComposition: FamilyComposition;
  rows: TaxQuickTableRow[];
};

const RANK_LABELS: Record<Exclude<FamilyComposition["selectedRank"], "none">, string> = {
  rank1: "子",
  rank2: "直系尊属",
  rank3: "兄弟姉妹",
};

/** 早見表の条件の見出し。シミュレーターの早見表の「配偶者：あり ／ 相続人：子2人」と同じ書き方。 */
export function familyCompositionLabel(composition: FamilyComposition) {
  const heirs = composition.selectedRank === "none" ? "なし" : `${RANK_LABELS[composition.selectedRank]}${composition.heirCount}人`;
  return `配偶者：${composition.hasSpouse ? "あり" : "なし"} ／ 相続人：${heirs}`;
}

/** 税額は相続税の概算と同じく万円未満を切り捨てて刷る（数字だけ。単位は見出しに置く）。 */
export function quickTableManYen(valueJpy: number) {
  return Math.floor(valueJpy / 10_000).toLocaleString("ja-JP");
}

/** 負担率はシミュレーターの早見表と同じ小数2桁。 */
export function quickTableRate(value: number) {
  return `${value.toFixed(2)}%`;
}
