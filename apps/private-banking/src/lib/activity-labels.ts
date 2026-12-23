/** 操作履歴の種別を画面の言葉に直す表。DB には英字の区分を記録し、見せるときだけここを通す。 */
export const ACTIVITY_ACTION_LABELS = {
  CREATE: "登録", UPDATE: "更新", DELETE: "削除", CALCULATE: "計算", RESTORE: "復元",
} as const;

export const ACTIVITY_ENTITY_LABELS = {
  CLIENT: "顧客", SNAPSHOT: "年度", POSITION: "資産・負債", FAMILY: "親族関係", TAX: "相続税", BACKUP: "バックアップ", GIFT: "生前贈与",
} as const;

export type ActivityAction = keyof typeof ACTIVITY_ACTION_LABELS;
export type ActivityEntityType = keyof typeof ACTIVITY_ENTITY_LABELS;

// 復元したバックアップには知らない区分が入りうる。そのときも英字は出さない。
export const activityActionLabel = (action: string) => ACTIVITY_ACTION_LABELS[action as ActivityAction] ?? "その他の操作";
export const activityEntityLabel = (entityType: string) => ACTIVITY_ENTITY_LABELS[entityType as ActivityEntityType] ?? "その他";

/** 2026-12-23 より前の再計算の記録は、どの税額かを書いていない。記録した金額は同じなので、見せるときに補う。 */
export const activitySummary = (summary: string) =>
  summary.replace(/^相続税概算を再計算（([\d,]+円)）$/, "相続税概算を再計算（加算・控除後の税額 $1）");
