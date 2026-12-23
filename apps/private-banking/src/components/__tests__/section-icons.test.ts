import { describe, expect, it } from "vitest";
import { SECTION_ICONS } from "@/components/section-icons";
import { activityActionLabel, activityEntityLabel } from "@/lib/activity-labels";
import { sectionLabels } from "@/lib/portfolio-view";

describe("画面の印", () => {
  it("サイドバーの全画面に、重ならない印がある", () => {
    const icons = Object.keys(sectionLabels).map((key) => SECTION_ICONS[key as keyof typeof SECTION_ICONS]);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
  });
});

describe("操作履歴の言葉", () => {
  it("内部の名前を画面に出さない", () => {
    expect(activityEntityLabel("TAX")).toBe("相続税");
    expect(activityActionLabel("CALCULATE")).toBe("計算");
    expect(activityEntityLabel("SOMETHING_NEW")).toBe("その他");
  });
});
