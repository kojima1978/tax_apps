import { describe, expect, it } from "vitest";
import { familyCompositionLabel, quickTableManYen, quickTableRate, taxQuickTableRange, taxTableApiUrl } from "@/lib/tax-quick-table";

describe("相続税の早見表の範囲", () => {
  it("課税価格に最も近い500万円刻みを中心に、上下10行ずつの21行", () => {
    expect(taxQuickTableRange(334_560_000)).toEqual({ nearestJpy: 335_000_000, fromEstateValueJpy: 285_000_000, toEstateValueJpy: 385_000_000 });
    // ちょうど半端（250万円）は上へ丸める。
    expect(taxQuickTableRange(102_500_000).nearestJpy).toBe(105_000_000);
  });

  it("下端は500万円で止め、足りない行は上へ回す（行数は常に21）", () => {
    expect(taxQuickTableRange(30_000_000)).toEqual({ nearestJpy: 30_000_000, fromEstateValueJpy: 5_000_000, toEstateValueJpy: 105_000_000 });
    expect(taxQuickTableRange(0)).toEqual({ nearestJpy: 5_000_000, fromEstateValueJpy: 5_000_000, toEstateValueJpy: 105_000_000 });
  });
});

describe("相続税の早見表の表示", () => {
  it("相続人の構成はシミュレーターの早見表と同じ書き方", () => {
    expect(familyCompositionLabel({ hasSpouse: true, selectedRank: "rank1", heirCount: 2 })).toBe("配偶者：あり ／ 相続人：子2人");
    expect(familyCompositionLabel({ hasSpouse: false, selectedRank: "rank3", heirCount: 3 })).toBe("配偶者：なし ／ 相続人：兄弟姉妹3人");
    expect(familyCompositionLabel({ hasSpouse: true, selectedRank: "none", heirCount: 0 })).toBe("配偶者：あり ／ 相続人：なし");
  });

  it("税額は万円未満を切り捨て、負担率は小数2桁", () => {
    expect(quickTableManYen(14_525_000)).toBe("1,452");
    expect(quickTableManYen(0)).toBe("0");
    expect(quickTableRate(13.205128)).toBe("13.21%");
  });

  it("早見表 API の URL は計算 API の設定から組む", () => {
    expect(taxTableApiUrl(undefined)).toBe("http://inheritance-tax-app:3004/inheritance-tax-app/api/tax-table");
    expect(taxTableApiUrl("http://example.test/inheritance-tax-app/api/calculate/")).toBe("http://example.test/inheritance-tax-app/api/tax-table");
  });
});
