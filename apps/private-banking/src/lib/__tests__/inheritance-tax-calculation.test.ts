import { describe, expect, it } from "vitest";
import { taxCalcLabel } from "@/lib/inheritance-tax-calculation";

describe("taxCalcLabel", () => {
  it("まだ計算していなければ何をするボタンかを出す", () => {
    expect(taxCalcLabel(false, false)).toBe("相続税を計算");
  });

  it("計算済みなら再計算と出す", () => {
    expect(taxCalcLabel(false, true)).toBe("再計算");
  });

  it("実行中は計算済みかどうかに関わらず同じ文言にする", () => {
    expect(taxCalcLabel(true, false)).toBe("計算中");
    expect(taxCalcLabel(true, true)).toBe("計算中");
  });
});
