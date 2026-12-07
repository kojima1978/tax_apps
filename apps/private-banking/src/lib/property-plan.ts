/** 不動産の今後の方針（保有・承継／売却／整理など）。評価額や税計算からの除外とは独立して管理する。 */
export const propertyPlanOptions = [
  { value: "UNDECIDED", label: "未定" },
  { value: "KEEP", label: "保有・承継" },
  { value: "SELL", label: "売却予定" },
  { value: "DISPOSE", label: "整理予定" },
  { value: "REVIEW", label: "要検討" },
] as const;
export type PropertyPlan = typeof propertyPlanOptions[number]["value"];
export const propertyPlanValues = ["UNDECIDED", "KEEP", "SELL", "DISPOSE", "REVIEW"] as const;
export const normalizePropertyPlan = (value?: string): PropertyPlan => propertyPlanOptions.find((option) => option.value === value)?.value ?? "UNDECIDED";
export const propertyPlanLabel = (value?: string) => propertyPlanOptions.find((option) => option.value === normalizePropertyPlan(value))!.label;

/** 方針は専用ページでのみ変更する。通常の明細保存では既存値を保全する。 */
export function preservePropertyPlan<T extends Record<string, unknown>>(incoming: T, stored: unknown): T {
  const result: Record<string, unknown> = { ...incoming };
  const previous = stored && typeof stored === "object" ? stored as Record<string, unknown> : {};
  for (const key of ["propertyPlan", "propertyPlanTiming", "propertyPlanNote"]) {
    delete result[key];
    if (previous[key] !== undefined) result[key] = previous[key];
  }
  return result as T;
}
