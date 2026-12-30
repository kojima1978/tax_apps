import { describe, expect, it } from "vitest";
import { balanceCallouts, buildBalanceView, loanBreakdownTotals, successionAssetTotals } from "@/lib/balance-view";
import { type Position, type Snapshot, totals, trendValues } from "@/lib/portfolio-view";

const asset = (category: string, valueJpy: number, assetDetails: Position["assetDetails"] = null) =>
  ({ side: "ASSET", category, valueJpy, currency: "JPY", fxRate: 1, includedInNetWorth: true, assetDetails } as Position);
const liability = (category: string, valueJpy: number, includedInNetWorth = true) =>
  ({ side: "LIABILITY", category, valueJpy, currency: "JPY", fxRate: 1, includedInNetWorth, assetDetails: null } as Position);

it("葬儀関連費用は借入金に混ぜず、その他負債の内訳・年度比較・純資産へ反映する", () => {
  const positions = [asset("DEPOSIT", 10000000), liability("FUNERAL_EXPENSES", 1200000)];
  const breakdown = loanBreakdownTotals(positions);
  expect(breakdown).toMatchObject({ funeralExpenses: 1200000, borrowings: 0, otherLiabilities: 1200000 });
  expect(totals(positions).netWorth).toBe(8800000);
  const view = buildBalanceView({ scenario: "without-tax", summary: totals(positions), successionAssets: successionAssetTotals(positions), loanBreakdown: breakdown, estimatedInheritanceTax: 0, otherTaxes: 0, successionCosts: 0 });
  expect(view.subtotals.otherLiabilities).toEqual([{ label: "葬儀関連費用", value: 1200000 }]);
  expect(trendValues({ positions, estimatedInheritanceTax: 0, otherTaxes: 0 } as Snapshot)).toMatchObject({ funeralExpenses: 1200000, borrowings: 0, otherLiabilities: 1200000, liabilities: 1200000 });
});

describe("successionAssetTotals", () => {
  it("科目を中分類（金融資産・保険資産・不動産・事業関連資産）へ合算する", () => {
    const result = successionAssetTotals([
      asset("DEPOSIT", 10_000_000),
      asset("SECURITIES", 5_000_000),
      asset("HOME_REAL_ESTATE", 30_000_000),
      asset("IDLE_REAL_ESTATE", 4_000_000),
      asset("PRIVATE_SHARES", 20_000_000),
      asset("LOAN_RECEIVABLE", 1_000_000),
    ]);
    expect(result.financial).toBe(15_000_000);
    expect(result.realEstate).toBe(34_000_000);
    expect(result.business).toBe(21_000_000);
  });

  it("事業用不動産は不動産の合計に入り、B/Sの小分類にも出る", () => {
    const positions = [asset("REAL_ESTATE", 30_000_000), asset("BUSINESS_REAL_ESTATE", 20_000_000)];
    const successionAssets = successionAssetTotals(positions);
    expect(successionAssets.businessRealEstate).toBe(20_000_000);
    expect(successionAssets.realEstate).toBe(50_000_000);

    const result = buildBalanceView({
      scenario: "without-tax", summary: totals(positions), successionAssets,
      loanBreakdown: loanBreakdownTotals(positions), estimatedInheritanceTax: 0, otherTaxes: 0, successionCosts: 0,
    });
    const realEstate = result.assetAccounts.find((account) => account.key === "realEstate")!;
    expect(realEstate.value).toBe(50_000_000);
    expect(realEstate.items?.map((item) => item.label)).toEqual(["収益不動産", "事業用不動産"]);
  });

  it("生命保険・退職金は解約返戻金と死亡給付金の両方を持つ", () => {
    const result = successionAssetTotals([
      asset("INSURANCE", 5_000_000, { deathBenefit: 30_000_000 }),
      asset("RETIREMENT_ALLOWANCE", 2_000_000, { retirementAllowance: 10_000_000 }),
    ]);
    expect(result.insurance).toBe(5_000_000);
    expect(result.insuranceDeathBenefit).toBe(30_000_000);
    expect(result.retirementAllowance).toBe(2_000_000);
    expect(result.retirementDeathBenefit).toBe(10_000_000);
    expect(result.deemedBenefitMissingCount).toBe(0);
  });

  it("生命保険契約に関する権利は金融資産に入り、みなし相続財産としては数えない", () => {
    const result = successionAssetTotals([
      asset("DEPOSIT", 10_000_000),
      asset("INSURANCE_RIGHTS", 3_000_000, { insuredPerson: "山田 花子" }),
    ]);
    expect(result.insuranceRights).toBe(3_000_000);
    expect(result.insurance).toBe(0);
    expect(result.financial).toBe(13_000_000);
    // 保険事故が起きていないので、死亡給付金の未入力としても数えない。
    expect(result.deemedBenefitMissingCount).toBe(0);
  });

  it("死亡給付金が未入力のみなし相続財産を数える", () => {
    const result = successionAssetTotals([
      asset("INSURANCE", 5_000_000, { deathBenefit: 30_000_000 }),
      asset("INSURANCE", 1_000_000, null),
      asset("RETIREMENT_ALLOWANCE", 2_000_000, null),
    ]);
    expect(result.deemedBenefitMissingCount).toBe(2);
  });

  it("死亡保険金0円は空欄と区別して入力済みとして扱う", () => {
    const result = successionAssetTotals([
      asset("INSURANCE", 0, { deathBenefit: 0 }),
      asset("INSURANCE", 1_000_000, {}),
    ]);
    expect(result.insuranceDeathBenefit).toBe(0);
    expect(result.insurance).toBe(1_000_000);
    expect(result.deemedBenefitMissingCount).toBe(1);
  });

  it("負債と、分類の無い資産は「その他資産」へ回す", () => {
    const result = successionAssetTotals([
      asset("COLLECTIBLES", 3_000_000),
      liability("LOAN_HOME", 50_000_000),
    ]);
    expect(result.otherAssets).toBe(3_000_000);
    expect(result.financial + result.realEstate + result.business).toBe(0);
  });
});

describe("loanBreakdownTotals", () => {
  it("借入金を種類別に分け、B/S外の個人保証は含めない", () => {
    const result = loanBreakdownTotals([
      liability("LOAN_HOME", 20_000_000),
      liability("LOAN_INVESTMENT_PROPERTY", 30_000_000),
      liability("LOAN_SECURITIES", 4_000_000),
      liability("LOAN_BUSINESS", 6_000_000),
      liability("LOAN_OTHER", 1_000_000),
      liability("GUARANTEE", 90_000_000, false),
      asset("DEPOSIT", 10_000_000),
    ]);
    expect(result).toMatchObject({ home: 20_000_000, investmentProperty: 30_000_000, securities: 4_000_000, business: 6_000_000, other: 1_000_000, borrowings: 61_000_000, otherLiabilities: 0 });
  });

  it("リース債務・未払金・預り敷金は借入金に含めず、その他負債へ分ける", () => {
    const result = loanBreakdownTotals([
      liability("LOAN_OTHER", 1_000_000),
      liability("LEASE_OBLIGATION", 2_000_000),
      liability("ACCOUNTS_PAYABLE", 300_000),
      liability("DEPOSITS_RECEIVED", 5_000_000),
    ]);
    expect(result).toMatchObject({ other: 1_000_000, borrowings: 1_000_000, leaseObligations: 2_000_000, accountsPayable: 300_000, depositsReceived: 5_000_000, otherLiabilities: 7_300_000 });
  });
});

describe("buildBalanceView", () => {
  const positions = [
    asset("DEPOSIT", 40_000_000),
    asset("HOME_REAL_ESTATE", 60_000_000),
    asset("INSURANCE", 10_000_000, { deathBenefit: 50_000_000 }),
    liability("LOAN_HOME", 30_000_000),
    liability("GUARANTEE", 100_000_000, false),
  ];
  const view = (scenario: "without-tax" | "with-tax", overrides: { estimatedInheritanceTax?: number; otherTaxes?: number; successionCosts?: number } = {}) => buildBalanceView({
    scenario,
    summary: totals(positions),
    successionAssets: successionAssetTotals(positions),
    loanBreakdown: loanBreakdownTotals(positions),
    estimatedInheritanceTax: 12_000_000,
    otherTaxes: 3_000_000,
    successionCosts: 5_000_000,
    ...overrides,
  });

  it("税金なしでは解約返戻金のまま、税金・承継関連費用を引かない", () => {
    const result = view("without-tax");
    expect(result.taxIncluded).toBe(false);
    expect(result.displayedAssets.insurance).toBe(10_000_000);
    expect(result.displayedAssetTotal).toBe(110_000_000);
    expect(result.displayedTaxes).toBe(0);
    expect(result.displayedSuccessionCosts).toBe(0);
    expect(result.displayedNetWorth).toBe(80_000_000);
  });

  it("税金ありでは死亡保険金に置き換え、税金と承継関連費用を差し引く", () => {
    const result = view("with-tax");
    expect(result.displayedAssets.insurance).toBe(50_000_000);
    expect(result.displayedAssetTotal).toBe(150_000_000);
    expect(result.displayedTaxes).toBe(15_000_000);
    expect(result.displayedSuccessionCosts).toBe(5_000_000);
    expect(result.displayedNetWorth).toBe(100_000_000);
  });

  it("負債・純資産側の面積合計が資産合計と一致する", () => {
    for (const scenario of ["without-tax", "with-tax"] as const) {
      const result = view(scenario);
      expect(result.fundingAreaTotal).toBe(result.displayedAssetTotal);
    }
  });

  it("小分類は0円の行を落とし、税金ありでは保険のラベルを死亡保険金に変える", () => {
    expect(view("without-tax").subtotals.financial.map((item) => item.label)).toEqual(["預金", "生命保険（解約返戻金）"]);
    expect(view("with-tax").subtotals.financial.map((item) => item.label)).toEqual(["預金", "生命保険（死亡保険金）"]);
  });

  it("生命保険契約に関する権利は税金ありでも解約返戻金のまま残す", () => {
    const rightsPositions = [asset("DEPOSIT", 40_000_000), asset("INSURANCE_RIGHTS", 10_000_000, { insuredPerson: "山田 花子" })];
    const rightsView = (scenario: "without-tax" | "with-tax") => buildBalanceView({
      scenario, summary: totals(rightsPositions), successionAssets: successionAssetTotals(rightsPositions),
      loanBreakdown: loanBreakdownTotals(rightsPositions), estimatedInheritanceTax: 0, otherTaxes: 0, successionCosts: 0,
    });
    for (const scenario of ["without-tax", "with-tax"] as const) {
      const result = rightsView(scenario);
      expect(result.displayedAssets.insuranceRights).toBe(10_000_000);
      expect(result.displayedAssets.financial).toBe(50_000_000);
      expect(result.displayedAssetTotal).toBe(50_000_000);
      // どちらのシナリオでも同じ評価額なので、科目名に括弧書きを付けない。
      expect(result.subtotals.financial.map((item) => item.label)).toEqual(["預金", "生命保険契約に関する権利"]);
    }
  });

  const callouts = (result: ReturnType<typeof view>) => balanceCallouts(result);

  it("面積比4%未満の区画には番号の印を付け、内訳は次ページへ回す", () => {
    // 承継関連費用 500万円 ÷ 1億5,000万円 = 3.3%。番号の印は税金（10%）・借入金（20%）の下に積まれた区画の中央に置く。
    const costs = callouts(view("with-tax")).find((callout) => callout.key === "successionCosts")!;
    expect(costs).toMatchObject({ side: "funding", tone: "forecast-account", value: 5_000_000, items: [] });
    expect(costs.anchor).toBeCloseTo((0.1 + 0.2 + 5 / 150 / 2) * 100);
    // 拡大後は税金の内訳が枠内に収まるので、印が付くのは承継関連費用だけ。
    expect(costs.no).toBe(1);
  });

  it("内訳が読めない区画だけ番号の印を付ける（判定は紙の上の高さ）", () => {
    // 税金1,100万円は拡大後の区画エリア477pxでも内訳2行に必要な41.5pxに届かない。
    const taxes = callouts(view("with-tax", { estimatedInheritanceTax: 8_000_000 })).find((callout) => callout.key === "taxes")!;
    expect(taxes).toMatchObject({ side: "funding", value: 11_000_000, no: 1 });
    expect(taxes.items.map((item) => item.label)).toEqual(["相続税", "その他税金"]);

    // 税金300万円（2%）は面積も小さいので、どちらの理由でも印が付く。
    const result = callouts(view("with-tax", { estimatedInheritanceTax: 2_000_000, otherTaxes: 1_000_000 }));
    expect(result.map((callout) => callout.label)).toEqual(["税金", "承継関連費用"]);
    expect(result.map((callout) => callout.no)).toEqual([1, 2]);
    expect(result.map((callout) => callout.lane)).toEqual([0, 0]);
    expect(result[0].items.map((item) => item.label)).toEqual(["相続税", "その他税金"]);
    // 金融資産（60%）と借入金（20%・字を詰めた1行）は枠内に収まるので、表の中に出したまま。
    expect(result.some((callout) => callout.label === "金融資産・保険資産" || callout.label === "借入金")).toBe(false);
  });

  it("薄い区画が続いて印が重なるときは、後の番号を外側へずらす", () => {
    const thin = (key: string, value: number) => ({ key, label: key, value, tone: "" });
    const result = balanceCallouts({ assetAccounts: [thin("a", 2), thin("b", 98)], fundingAccounts: [thin("c", 2), thin("d", 1), thin("e", 1), thin("f", 90), thin("g", 3), thin("h", 3)], displayedAssetTotal: 100, fundingAreaTotal: 100 });
    expect(result.map((callout) => [callout.key, callout.no, callout.lane])).toEqual([["a", 1, 0], ["c", 2, 0], ["d", 3, 1], ["e", 4, 2], ["g", 5, 0], ["h", 6, 1]]);
  });

  it("印刷で内訳が収まるかは全体図の固定高さと密度クラスの寸法で判定する", () => {
    // 字を詰めた区画（4〜22%）は小分類2行に41.5px要る。拡大後は1,700万円の内訳が収まる。
    expect(callouts(view("with-tax", { estimatedInheritanceTax: 14_000_000 })).some((callout) => callout.key === "taxes")).toBe(false);
    // 1,250万円（8.3%）は39.75pxで届かず、次ページの内訳へ回す。
    expect(callouts(view("with-tax", { estimatedInheritanceTax: 9_500_000 })).find((callout) => callout.key === "taxes")?.no).toBe(1);
    // 22%以上は字を詰めないが、小分類2行の59pxは477pxで十分取れるので、印は付かない。
    expect(callouts(view("with-tax", { estimatedInheritanceTax: 30_000_000, otherTaxes: 3_000_000 })).some((callout) => callout.key === "taxes")).toBe(false);
  });

  it("その他負債は借入金と別の区画にし、登録が無ければ区画を出さない", () => {
    expect(view("without-tax").fundingAccounts.map((account) => account.label)).toEqual(["借入金", "純資産"]);
    const withOther = [...positions, liability("DEPOSITS_RECEIVED", 10_000_000)];
    const result = buildBalanceView({
      scenario: "without-tax", summary: totals(withOther), successionAssets: successionAssetTotals(withOther), loanBreakdown: loanBreakdownTotals(withOther),
      estimatedInheritanceTax: 0, otherTaxes: 0, successionCosts: 0,
    });
    expect(result.fundingAccounts.filter((account) => account.items).map(({ label, value, items }) => ({ label, value, items }))).toEqual([
      { label: "借入金", value: 30_000_000, items: [{ label: "住宅ローン", value: 30_000_000 }] },
      { label: "その他負債", value: 10_000_000, items: [{ label: "預り敷金・保証金", value: 10_000_000 }] },
    ]);
    expect(result.displayedNetWorth).toBe(70_000_000);
  });
});


it("税金ありだけに贈与加算区画を含め、登録贈与額・税額を重ねて加減算しない", () => {
  const positions = [asset("DEPOSIT", 10_000_000)];
  const data = { assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 10, regime: "CALENDAR" as "CALENDAR" | "SETTLEMENT", giftValueJpy: 5_000_000, additionJpy: 4_000_000, note: "" }], taxes: [] };
  data.assets.push({ ...data.assets[0], id: "00000000-0000-4000-8000-000000000002", familyMemberId: 20, regime: "SETTLEMENT", giftValueJpy: 3_000_000, additionJpy: 2_000_000 });
  const input = { summary: totals(positions), successionAssets: successionAssetTotals(positions), loanBreakdown: loanBreakdownTotals(positions), estimatedInheritanceTax: 100_000, otherTaxes: 0, successionCosts: 0, giftAdjustments: data };
  const before = buildBalanceView({ ...input, scenario: "without-tax" });
  const after = buildBalanceView({ ...input, scenario: "with-tax" });
  expect(before.giftTaxAdjustments).toBeNull();
  expect(after.giftTaxAdjustments).toMatchObject({ additionJpy: 6_000_000, calculated: false, calendarCreditJpy: null });
  expect(before.displayedAssetTotal).toBe(10_000_000);
  expect(after.heldAssetTotal).toBe(10_000_000);
  expect(after.displayedAssetTotal).toBe(16_000_000);
  expect(after.assetAccounts.find(account=>account.key === "giftAddition")?.value).toBe(6_000_000);
  expect(before.assetAccounts.some(account=>account.key === "giftAddition")).toBe(false);
  expect(after.subtotals.gifts).toEqual([{ label: "暦年課税の加算分", value: 4_000_000 }, { label: "相続時精算課税の加算分", value: 2_000_000 }]);
  expect(before.subtotals.gifts).toEqual([]);
  expect(after.fundingAreaTotal).toBe(after.displayedAssetTotal);
  expect(after.assetAccounts.reduce((sum,account)=>sum+account.value,0)).toBe(after.displayedAssetTotal);
  expect(after.fundingAccounts.reduce((sum,account)=>sum+account.value,0)).toBe(after.displayedAssetTotal);
  expect(totals(positions).assets).toBe(10_000_000);
  expect(after.displayedNetWorth).toBe(15_900_000);
  expect(after.displayedTaxes).toBe(100_000);
  expect(after.fundingAccounts.find(account=>account.key === "netWorth")?.label).toBe("純資産");
});
