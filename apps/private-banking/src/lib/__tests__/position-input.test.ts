import { describe, expect, it } from "vitest";
import {
  calculatedOriginalAmount,
  calculatedOwnershipShare,
  liquidityForCategory,
  normalizedValuationMethod,
  positionInputSchema,
} from "@/lib/position-input";

/** 画面から送られてくる素の入力（未指定は schema の既定値に任せる）を通す。 */
const parse = (input: Record<string, unknown>) => positionInputSchema.parse(input);

it("退職金は勤務先が必須で、制度名・契約名は空でも登録できる", () => {
  const input = { side: "ASSET", category: "RETIREMENT_ALLOWANCE", originalAmount: 1000000 };
  expect(parse({ ...input, institution: "勤務先" }).name).toBe("");
  expect(positionInputSchema.safeParse({ ...input, name: "制度名", institution: " " }).success).toBe(false);
});

it("葬儀関連費用を負債の科目として支払先・支払期限とともに登録できる", () => {
  const saved = parse({ side: "LIABILITY", category: "FUNERAL_EXPENSES", name: "葬儀費用", institution: "葬儀社", originalAmount: 1200000, assetDetails: { paymentDueDate: "2026-12-20" } });
  expect(saved.category).toBe("FUNERAL_EXPENSES");
  expect(saved.assetDetails.paymentDueDate).toBe("2026-12-20");
  expect(calculatedOriginalAmount(saved)).toBe(1200000);
});

describe("不動産の今後の方針", () => {
  const input = { side: "ASSET", category: "HOME_REAL_ESTATE", name: "自宅", originalAmount: 5000000, ownershipNumerator: 1, ownershipDenominator: 1 };
  const details = { propertyType: "LAND", propertyAddress: "東京都", propertyPlan: "SELL", propertyPlanNote: "  家族と相談  ", propertyPlanTiming: "相続後" };
  it("方針とメモを保存し、評価額の入力は変更しない", () => {
    const saved = parse({ ...input, assetDetails: details });
    expect(saved.assetDetails).toMatchObject({ ...details, propertyPlanNote: "家族と相談" });
    expect(calculatedOriginalAmount(saved)).toBe(5000000);
  });
  it("不正な方針・長すぎるメモは受け付けない", () => {
    expect(positionInputSchema.safeParse({ ...input, assetDetails: { ...details, propertyPlan: "INVALID" } }).success).toBe(false);
    expect(positionInputSchema.safeParse({ ...input, assetDetails: { ...details, propertyPlanNote: "あ".repeat(501) } }).success).toBe(false);
  });
  it("方針がない旧明細も保存できる", () => {
    expect(parse({ ...input, assetDetails: { propertyType: "LAND", propertyAddress: "東京都" } }).assetDetails.propertyPlan).toBeUndefined();
  });
});

describe("生命保険金0円の保存", () => {
  const insuranceInput = { side: "ASSET", category: "INSURANCE", name: "テスト生命", originalAmount: 0 };
  it.each([0, "0"])("死亡保険金%sを0円として保持する", (deathBenefit) => {
    const result = parse({ ...insuranceInput, assetDetails: { deathBenefit } });
    expect(result.originalAmount).toBe(0);
    expect(result.assetDetails.deathBenefit).toBe(0);
  });
  it.each([null, undefined, ""])("空欄%sは0円へ変換しない", (deathBenefit) => {
    expect(parse({ ...insuranceInput, assetDetails: { deathBenefit } }).assetDetails.deathBenefit).toBeUndefined();
  });
  it("負の死亡保険金は拒否する", () => {
    expect(positionInputSchema.safeParse({ ...insuranceInput, assetDetails: { deathBenefit: -1 } }).success).toBe(false);
  });
});

const stockInput = {
  side: "ASSET",
  category: "SECURITIES",
  name: "上場株式",
  originalAmount: 0,
  valuationFormula: "STOCK",
  valuationQuantity: 1000,
  valuationUnitPrice: 2500,
  adjustmentRate: 0.98,
};

const unitRateInput = {
  side: "ASSET",
  category: "COLLECTIBLES",
  name: "絵画",
  originalAmount: 0,
  valuationFormula: "UNIT_RATE",
  valuationUnitPrice: 3000000,
  adjustmentRate: 0.8,
};

const businessAssetRateInput = {
  side: "ASSET",
  category: "BUSINESS_ASSETS",
  name: "機械装置",
  originalAmount: 0,
  valuationFormula: "UNIT_RATE",
  valuationUnitPrice: 2000000,
  adjustmentRate: 0.7,
};

const landRoadsideInput = {
  side: "ASSET",
  category: "REAL_ESTATE",
  name: "賃貸土地",
  originalAmount: 0,
  valuationFormula: "LAND_ROADSIDE",
  landArea: 200,
  roadsideValue: 300000,
  adjustmentRate: 0.9,
  ownershipNumerator: 1,
  ownershipDenominator: 2,
  assetDetails: { propertyType: "LAND", propertyAddress: "東京都千代田区1-1" },
};

const landMultiplierInput = {
  side: "ASSET",
  category: "IDLE_REAL_ESTATE",
  name: "遊休地",
  originalAmount: 0,
  valuationFormula: "LAND_MULTIPLIER",
  fixedAssetTaxValue: 12000000,
  valuationMultiplier: 1.1,
  adjustmentRate: 1,
  ownershipNumerator: 1,
  ownershipDenominator: 2,
  assetDetails: { propertyType: "LAND", propertyAddress: "千葉県柏市2-2" },
};

const buildingInput = {
  side: "ASSET",
  category: "HOME_REAL_ESTATE",
  name: "自宅建物",
  originalAmount: 0,
  valuationFormula: "BUILDING",
  fixedAssetTaxValue: 8000000,
  valuationMultiplier: 1,
  adjustmentRate: 0.7,
  ownershipNumerator: 1,
  ownershipDenominator: 1,
  assetDetails: { propertyType: "BUILDING", propertyAddress: "東京都世田谷区3-3" },
};

describe("calculatedOriginalAmount", () => {
  it("不動産は保存時も円未満切り捨てにする", () => {
    expect(calculatedOriginalAmount(parse({ ...landRoadsideInput, landArea: 100.5, roadsideValue: 1001, adjustmentRate: 1, ownershipNumerator: 1, ownershipDenominator: 3 }))).toBe(33533);
    expect(calculatedOriginalAmount(parse({ ...buildingInput, fixedAssetTaxValue: 100600.5, adjustmentRate: 1, ownershipNumerator: 1, ownershipDenominator: 3 }))).toBe(33533);
  });
  it("株式は 単価×株数×調整率（持分は掛けない）", () => {
    expect(calculatedOriginalAmount(parse(stockInput))).toBe(2450000);
  });

  it("その他資産は 単価×調整率（株数は掛けない）", () => {
    expect(calculatedOriginalAmount(parse(unitRateInput))).toBe(2400000);
  });

  it("事業用資産は 簿価×調整率", () => {
    expect(calculatedOriginalAmount(parse(businessAssetRateInput))).toBe(1400000);
  });

  it("路線価方式は 面積×路線価×調整率×持分", () => {
    expect(calculatedOriginalAmount(parse(landRoadsideInput))).toBe(27000000);
  });

  it("倍率方式は 固定資産税評価額×倍率×調整率×持分", () => {
    expect(calculatedOriginalAmount(parse(landMultiplierInput))).toBe(6600000);
  });

  it("建物も倍率方式と同じ算式で計算する", () => {
    expect(calculatedOriginalAmount(parse(buildingInput))).toBe(5600000);
  });

  it("手動入力は入力額をそのまま（小数2桁に丸めて）返す", () => {
    const data = parse({ side: "ASSET", category: "DEPOSIT", name: "普通預金", originalAmount: 1234.567 });
    expect(calculatedOriginalAmount(data)).toBe(1234.57);
  });

  it("持分が未入力の科目でも路線価方式なら0になる（誤って全部評価しない）", () => {
    // 不動産以外の科目に路線価方式を指定する経路は schema 側で弾くため、
    // ここでは持分だけ欠けたデータを直接組み立てて算式の挙動を確認する。
    const data = { ...parse(landRoadsideInput), ownershipNumerator: null, ownershipDenominator: null };
    expect(calculatedOriginalAmount(data)).toBe(0);
  });
});

describe("positionInputSchema", () => {
  it("科目に合わない算式は拒否する（預金に株式の算式）", () => {
    const result = positionInputSchema.safeParse({ ...stockInput, category: "DEPOSIT" });
    expect(result.success).toBe(false);
  });

  it("土地に建物の算式は拒否する", () => {
    const result = positionInputSchema.safeParse({
      ...landRoadsideInput,
      valuationFormula: "BUILDING",
      fixedAssetTaxValue: 100,
      valuationMultiplier: 1,
    });
    expect(result.success).toBe(false);
  });

  it("建物に路線価方式は拒否する", () => {
    const result = positionInputSchema.safeParse({
      ...buildingInput,
      valuationFormula: "LAND_ROADSIDE",
      landArea: 100,
      roadsideValue: 200000,
    });
    expect(result.success).toBe(false);
  });

  it("不動産は所在地と持分が必須", () => {
    const noAddress = positionInputSchema.safeParse({
      ...landRoadsideInput,
      assetDetails: { propertyType: "LAND" },
    });
    const noShare = positionInputSchema.safeParse({
      ...landRoadsideInput,
      ownershipNumerator: undefined,
      ownershipDenominator: undefined,
    });
    expect(noAddress.success).toBe(false);
    expect(noAddress.error?.issues.map((issue) => issue.message)).toContain("所在・地番の原文か、市区町村と地番を入力してください。");
    expect(noShare.success).toBe(false);
  });

  it("原文が無くても市区町村と地番があれば通し、市区町村コードを名前から付ける", () => {
    const structured = positionInputSchema.safeParse({
      ...landRoadsideInput,
      assetDetails: { propertyType: "LAND", municipalityName: "港区", townName: "テスト一丁目", aza: "", lotNumber: "1-2" },
    });
    expect(structured.success).toBe(true);
    expect(structured.data?.assetDetails).toEqual({ propertyType: "LAND", prefectureName: "東京都", municipalityName: "港区", municipalityCode: "13103", townName: "テスト", aza: "一丁目", lotNumber: "1番2" });
    const noLot = positionInputSchema.safeParse({ ...landRoadsideInput, assetDetails: { propertyType: "LAND", municipalityName: "東京都港区" } });
    expect(noLot.success).toBe(false);
  });

  it("株式の算式は単価・株数・調整率が0より大きいこと", () => {
    expect(positionInputSchema.safeParse({ ...stockInput, valuationUnitPrice: 0 }).success).toBe(false);
  });

  it("自社株は単価0円を登録でき、マイナスや空欄は認めない", () => {
    const privateShares = { ...stockInput, category: "PRIVATE_SHARES", name: "株式会社A" };
    expect(positionInputSchema.safeParse({ ...privateShares, valuationUnitPrice: 0 }).success).toBe(true);
    expect(positionInputSchema.safeParse({ ...privateShares, valuationUnitPrice: -1 }).success).toBe(false);
    expect(positionInputSchema.safeParse({ ...privateShares, valuationUnitPrice: null }).success).toBe(false);
    expect(positionInputSchema.safeParse({ ...privateShares, valuationUnitPrice: 0, valuationQuantity: 0 }).success).toBe(false);
  });

  it("単価×調整率はその他資産と事業用資産でしか使えず、単価・調整率が0より大きいこと", () => {
    expect(positionInputSchema.safeParse({ ...unitRateInput, category: "DEPOSIT" }).success).toBe(false);
    expect(positionInputSchema.safeParse({ ...unitRateInput, valuationUnitPrice: 0 }).success).toBe(false);
    expect(positionInputSchema.safeParse({ ...unitRateInput, adjustmentRate: 0 }).success).toBe(false);
    expect(positionInputSchema.safeParse(businessAssetRateInput).success).toBe(true);
    expect(positionInputSchema.safeParse({ ...businessAssetRateInput, valuationUnitPrice: 0 }).success).toBe(false);
  });

  it("事業用資産は金額の直接入力でも登録できる", () => {
    expect(positionInputSchema.safeParse({ side: "ASSET", category: "BUSINESS_ASSETS", name: "農業所得", originalAmount: 205103 }).success).toBe(true);
  });

  it("その他資産は金額の直接入力でも登録できる", () => {
    expect(positionInputSchema.safeParse({ side: "ASSET", category: "COLLECTIBLES", name: "美術品", originalAmount: 1500000 }).success).toBe(true);
  });

  it("貸付金は名称と残高だけで登録できる", () => {
    expect(positionInputSchema.safeParse({ side: "ASSET", category: "LOAN_RECEIVABLE", name: "役員貸付金", originalAmount: 5000000 }).success).toBe(true);
  });

  it("貸付・借入条件と負債固有の補足情報を正規化して保存する", () => {
    const data = parse({
      side: "LIABILITY",
      category: "LOAN_OTHER",
      name: "役員借入金",
      originalAmount: 5000000,
      assetDetails: {
        repaymentDueDate: "2030-03-31",
        interestRate: "1.5",
        collateral: "自宅",
        contractEndDate: "2029-12-31",
        paymentDueDate: "2027-01-31",
        relatedProperty: "本社ビル",
        returnTerms: "退去時に原状回復費を控除して返還",
        principalDebtor: "株式会社A",
        guaranteeExpiryDate: "2031-03-31",
      },
    });
    expect(data.assetDetails).toMatchObject({
      repaymentDueDate: "2030-03-31",
      interestRate: 1.5,
      collateral: "自宅",
      contractEndDate: "2029-12-31",
      paymentDueDate: "2027-01-31",
      relatedProperty: "本社ビル",
      returnTerms: "退去時に原状回復費を控除して返還",
      principalDebtor: "株式会社A",
      guaranteeExpiryDate: "2031-03-31",
    });
  });

  it("年利は0%以上100%以下に制限する", () => {
    const input = { side: "ASSET", category: "LOAN_RECEIVABLE", name: "貸付金", originalAmount: 100 };
    expect(positionInputSchema.safeParse({ ...input, assetDetails: { interestRate: 0 } }).success).toBe(true);
    expect(positionInputSchema.safeParse({ ...input, assetDetails: { interestRate: 100 } }).success).toBe(true);
    expect(positionInputSchema.safeParse({ ...input, assetDetails: { interestRate: 100.01 } }).success).toBe(false);
  });

  it("未入力の数値項目は null に正規化される", () => {
    const data = parse({ side: "ASSET", category: "DEPOSIT", name: "普通預金", originalAmount: 100, landArea: "" });
    expect(data.landArea).toBeNull();
    expect(data.ownershipNumerator).toBeNull();
    expect(data.fxRate).toBe(1);
  });
});

describe("受取人ごとの分数（benefitAllocations）", () => {
  const insuranceInput = (allocations: unknown) => ({
    side: "ASSET",
    category: "INSURANCE",
    name: "終身保険",
    originalAmount: 1000000,
    assetDetails: { deathBenefit: 30000000, benefitAllocations: allocations },
  });

  it("分数の合計が1なら受け付ける", () => {
    const data = parse(insuranceInput([
      { recipient: "山田 花子", numerator: 1, denominator: 2 },
      { recipient: "山田 一郎", numerator: 1, denominator: 2 },
    ]));
    expect(data.assetDetails.benefitAllocations).toHaveLength(2);
  });

  it("1/3 を3人分に割り振っても誤差で弾かれない", () => {
    const rows = ["A", "B", "C"].map((recipient) => ({ recipient, numerator: 1, denominator: 3 }));
    expect(positionInputSchema.safeParse(insuranceInput(rows)).success).toBe(true);
  });

  it("分数の合計が1でなければ拒否する", () => {
    const result = positionInputSchema.safeParse(insuranceInput([
      { recipient: "山田 花子", numerator: 1, denominator: 2 },
      { recipient: "山田 一郎", numerator: 1, denominator: 3 },
    ]));
    expect(result.success).toBe(false);
  });

  it("受取人が空の行は入力途中とみなして捨てる", () => {
    const data = parse(insuranceInput([
      { recipient: "山田 花子", numerator: 1, denominator: 1 },
      { recipient: "", numerator: 1, denominator: 1 },
    ]));
    expect(data.assetDetails.benefitAllocations).toEqual([{ recipient: "山田 花子", numerator: 1, denominator: 1 }]);
  });

  it("すべての行が空なら配列自体を持たせない（受取人未選択のまま登録できる）", () => {
    const data = parse(insuranceInput([{ recipient: "", numerator: 1, denominator: 1 }]));
    expect(data.assetDetails.benefitAllocations).toBeUndefined();
  });

  it("分母0や負の分子は拒否する", () => {
    expect(positionInputSchema.safeParse(insuranceInput([{ recipient: "A", numerator: 1, denominator: 0 }])).success).toBe(false);
    expect(positionInputSchema.safeParse(insuranceInput([{ recipient: "A", numerator: -1, denominator: 1 }])).success).toBe(false);
  });
});

describe("calculatedOwnershipShare", () => {
  it("持分は小数6桁に丸める", () => {
    expect(calculatedOwnershipShare(parse({ ...landRoadsideInput, ownershipNumerator: 1, ownershipDenominator: 3 }))).toBe(0.333333);
  });

  it("持分の入力がなければ null", () => {
    expect(calculatedOwnershipShare(parse({ side: "ASSET", category: "DEPOSIT", name: "普通預金", originalAmount: 1 }))).toBeNull();
  });
});

describe("normalizedValuationMethod", () => {
  const methodCases: Array<{ input: Record<string, unknown>; expected: string }> = [
    { input: stockInput, expected: "単価×株数・口数×調整率" },
    { input: unitRateInput, expected: "単価×調整率" },
    // 同じ UNIT_RATE でも事業用資産は「簿価×調整率」と出して、翌年の担当者が明細一覧の列だけで算出根拠を読めるようにする。
    { input: businessAssetRateInput, expected: "簿価×調整率" },
    { input: landRoadsideInput, expected: "路線価方式" },
    { input: landMultiplierInput, expected: "倍率方式" },
    { input: buildingInput, expected: "建物・固定資産税評価額方式" },
  ];

  it.each(methodCases)("算式に応じて $expected を返す", ({ input, expected }) => {
    expect(normalizedValuationMethod(parse(input))).toBe(expected);
  });

  // 算式を使わない明細は科目から決める。入力側が送ってきた文字列を使っていた頃は、
  // 経路によって同じ預金が「残高」と「手動入力」に割れていた。
  const manualCases: Array<{ category: string; expected: string }> = [
    { category: "DEPOSIT", expected: "残高" },
    { category: "INSURANCE", expected: "解約返戻金" },
    { category: "INSURANCE_RIGHTS", expected: "解約返戻金" },
    { category: "RETIREMENT_ALLOWANCE", expected: "解約手当金" },
    { category: "SECURITIES", expected: "直接入力" },
    { category: "BUSINESS_ASSETS", expected: "直接入力" },
    { category: "LOAN_HOME", expected: "借入残高" },
    { category: "LEASE_OBLIGATION", expected: "残高" },
    { category: "GUARANTEE", expected: "保証金額" },
  ];

  it.each(manualCases)("算式を使わない $category は科目から $expected を決める", ({ category, expected }) => {
    const side = ["LOAN_HOME", "LEASE_OBLIGATION", "GUARANTEE"].includes(category) ? "LIABILITY" : "ASSET";
    expect(normalizedValuationMethod(parse({ side, category, name: "明細", institution: "勤務先", originalAmount: 1 }))).toBe(expected);
  });

  it("入力側が送ってきた評価方法名は使わない", () => {
    const data = parse({ side: "ASSET", category: "DEPOSIT", name: "普通預金", originalAmount: 1, valuationMethod: "残高証明" });
    expect(normalizedValuationMethod(data)).toBe("残高");
  });
});

describe("liquidityForCategory", () => {
  it.each(["DEPOSIT", "SECURITIES", "INSURANCE", "INSURANCE_RIGHTS"] as const)("%s は換金性が高い", (category) => {
    expect(liquidityForCategory(category)).toBe("HIGH");
  });

  it.each(["LOAN_RECEIVABLE", "LOAN", "LOAN_HOME", "LOAN_BUSINESS"] as const)("%s は中位", (category) => {
    expect(liquidityForCategory(category)).toBe("MEDIUM");
  });

  it.each(["HOME_REAL_ESTATE", "PRIVATE_SHARES", "COLLECTIBLES", "GUARANTEE"] as const)("%s は低い", (category) => {
    expect(liquidityForCategory(category)).toBe("LOW");
  });
});
