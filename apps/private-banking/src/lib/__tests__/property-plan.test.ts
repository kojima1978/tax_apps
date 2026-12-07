import { expect, it } from "vitest";
import { preservePropertyPlan } from "@/lib/property-plan";
it("通常の明細保存では専用ページの方針を保持し、新しい方針を受け付けない", () => {
  const previous = { propertyPlan: "KEEP", propertyPlanTiming: "相続後", propertyPlanNote: "旧メモ" };
  expect(preservePropertyPlan({ propertyType: "LAND", propertyPlan: "SELL" }, previous)).toEqual({ propertyType: "LAND", ...previous });
  expect(preservePropertyPlan({ propertyPlan: "SELL", landArea: 100 }, null)).toEqual({ landArea: 100 });
});
