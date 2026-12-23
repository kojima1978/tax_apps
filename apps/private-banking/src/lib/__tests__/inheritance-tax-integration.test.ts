import { describe, expect, it } from "vitest";
import type { Portfolio } from "@/lib/portfolio-view";
import { createInheritanceTaxRequest, inheritanceTaxStaleness } from "@/lib/inheritance-tax-integration";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";

const portfolio = {
  household: { id: 7, clientCode: "PB-000007", name: "山田 太郎", nameKana: "", birthDate: null, staffId: null, assignedStaff: "", currency: "JPY" },
  planning: {
    hasSpouse: true,
    heirRank: "rank1",
    heirCount: 2,
  },
  familyMembers: [
    { id: 101, name: "山田 花子", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" },
    { id: 102, name: "山田 一郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
    { id: 4, name: "山田 次郎", relationship: "SIBLING", acquisitionReason: "INHERITANCE", specialTaxAddition: true },
  ],
  snapshots: [{
    id: 18,
    label: "現在",
    asOfDate: "2026-12-31",
    fiscalYear: 2026,
    isCurrent: true,
    estimatedInheritanceTax: 0,
    otherTaxes: 0,
    successionCosts: 0,
    inheritanceTaxUpdatedAt: null,
    updatedAt: "2026-07-25T00:00:00.000Z",
    positions: [
      { side: "ASSET", valueJpy: 100_005_000 },
      { side: "LIABILITY", valueJpy: 20_000_000, includedInNetWorth: true },
      { side: "LIABILITY", valueJpy: 50_000_000, includedInNetWorth: false },
    ],
  }],
} as unknown as Portfolio;

describe("createInheritanceTaxRequest", () => {
  it("代襲相続では登録済みの税法上の持分を相続人順に渡し、均等割りの旧結果を再計算対象にする", () => {
    const familyMembers = [3, 3, 6, 6].map((denominator, index) => ({
      ...portfolio.familyMembers[1],
      id: index + 1,
      name: `相続人${index + 1}`,
      relationship: index < 2 ? "CHILD" as const : "GRANDCHILD" as const,
      taxShareNumerator: 1,
      taxShareDenominator: denominator,
    }));
    const represented: Portfolio = {
      ...portfolio,
      planning: { hasSpouse: false, heirRank: "rank1", heirCount: 4 },
      familyMembers,
    };
    const result = createInheritanceTaxRequest(represented, { useRepresentativeShares: true });
    expect(result.request.registeredLegalHeirShares).toEqual([1 / 3, 1 / 3, 1 / 6, 1 / 6]);
    const oldCalculation = { source: result.source } as InheritanceTaxCalculation;
    expect(inheritanceTaxStaleness(represented, represented.snapshots[0], oldCalculation)).toBe("changed");
    expect(() => createInheritanceTaxRequest({ ...represented, familyMembers: [
      { ...familyMembers[0], taxShareDenominator: null },
      ...familyMembers.slice(1),
    ] }, { useRepresentativeShares: true })).toThrow("税法上の法定相続分を登録");
  });

  it.each([0, 1034, 4999, 5000, 8966, 9999])("調整用の1万円未満は四捨五入せず切り捨てる（端数=%s円）", (fraction) => {
    const result = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...portfolio.snapshots[0], positions: [{ side: "ASSET", category: "DEPOSIT", valueJpy: 80_000_000 + fraction }] }] } as Portfolio);
    expect(result.source.estimatedNetEstateJpy).toBe(80_000_000 + fraction);
    expect(result.request.estateValueJpy).toBe(80_000_000);
  });

  it("葬儀関連費用を負債として一度だけ反映する", () => {
    const result = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...portfolio.snapshots[0], positions: [...portfolio.snapshots[0].positions, { side: "LIABILITY", category: "FUNERAL_EXPENSES", valueJpy: 1200000, includedInNetWorth: true }] }] } as Portfolio);
    expect(result.source.deductibleLiabilitiesJpy).toBe(21200000);
    expect(result.estimatedNetEstate).toBe(78805000);
  });
  it("外貨保険の保険金を円換算し、受取人別に税計算へ渡す", () => {
    const result = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...portfolio.snapshots[0], positions: [{ side: "ASSET", category: "INSURANCE", currency: "USD", originalAmount: 10000, valueJpy: 1500000, fxRate: 150, assetDetails: { deathBenefit: 100000, benefitAllocations: [{ recipient: "山田 花子", numerator: 2, denominator: 3 }, { recipient: "山田 一郎", numerator: 1, denominator: 3 }] } }] }] } as Portfolio);
    expect(result.request.lifeInsurance?.surrenderValueJpy).toBe(1500000);
    expect(result.request.lifeInsurance?.contracts.map((item) => item.deathBenefitJpy)).toEqual([10000000, 5000000]);
  });
  it("現在年度の純資産の1万円未満を切り捨ててAPIリクエストを作る", () => {
    const result = createInheritanceTaxRequest(portfolio);

    expect(result.snapshotId).toBe(18);
    expect(result.estimatedNetEstate).toBe(80_005_000);
    expect(result.source).toMatchObject({
      snapshotId: 18,
      fiscalYear: 2026,
      asOfDate: "2026-12-31",
      totalAssetsJpy: 100_005_000,
      deductibleLiabilitiesJpy: 20_000_000,
      estimatedNetEstateJpy: 80_005_000,
    });
    expect(result.request).toEqual({
      estateValueJpy: 80_000_000,
      familyComposition: { hasSpouse: true, selectedRank: "rank1", heirCount: 2 },
      spouseAcquisition: { mode: "legal" },
    });
  });

  it("すべての資産・負債が法定相続人へ割当済みなら実際の取得割合を渡す", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      familyMembers: [
        { id: 1, name: "山田 花子", relationship: "SPOUSE", acquisitionReason: "INHERITANCE", specialTaxAddition: false },
        { id: 2, name: "山田 一郎", relationship: "CHILD", acquisitionReason: "INHERITANCE", specialTaxAddition: false },
        { id: 3, name: "山田 二郎", relationship: "CHILD", acquisitionReason: "INHERITANCE", specialTaxAddition: true },
      ],
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          { side: "ASSET", category: "DEPOSIT", valueJpy: 100_000_000, assetDetails: {}, allocations: [
            { familyMemberId: 1, numerator: 1, denominator: 2 },
            { familyMemberId: 2, numerator: 1, denominator: 2 },
          ] },
          { side: "LIABILITY", category: "LOAN_OTHER", valueJpy: 20_000_000, includedInNetWorth: true, allocations: [
            { familyMemberId: 1, numerator: 1, denominator: 2 },
            { familyMemberId: 2, numerator: 1, denominator: 2 },
          ] },
        ],
      }],
    } as unknown as Portfolio);

    expect(result.acquisitionAllocationMode).toBe("ACTUAL");
    expect(result.request.actualAcquisitionShares).toEqual({ spouse: 0.5, heirs: [0.5, 0], others: [] });
    expect(result.request.specialTaxAdditionTargets).toEqual({ spouse: false, heirs: [false, true] });
  });

  it("法定相続人以外の取得者も実取得割合と2割加算対象として渡す", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      familyMembers: [
        { id: 1, name: "山田 花子", relationship: "SPOUSE", acquisitionReason: "INHERITANCE", specialTaxAddition: false },
        { id: 2, name: "山田 一郎", relationship: "CHILD", acquisitionReason: "INHERITANCE", specialTaxAddition: false },
        { id: 9, name: "友人 太郎", relationship: "OTHER", acquisitionReason: "BEQUEST", specialTaxAddition: true },
      ],
      snapshots: [{ ...portfolio.snapshots[0], positions: [{
        side: "ASSET", category: "DEPOSIT", valueJpy: 100_000_000, assetDetails: {}, allocations: [
          { familyMemberId: 1, numerator: 1, denominator: 2 },
          { familyMemberId: 9, numerator: 1, denominator: 2 },
        ],
      }] }],
    } as unknown as Portfolio);

    expect(result.acquisitionAllocationMode).toBe("ACTUAL");
    expect(result.request.actualAcquisitionShares).toEqual({
      spouse: 0.5,
      heirs: [0],
      others: [{ id: "9", label: "友人 太郎", share: 0.5, specialTaxAddition: true }],
    });
  });

  it("相続順位がnoneの場合は人数を0人にする", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      planning: { ...portfolio.planning, heirRank: "none", heirCount: 3 },
    });

    expect(result.request.familyComposition.heirCount).toBe(0);
  });

  it("生命保険の解約返戻金・死亡保険金・非課税枠対象をAPIへ渡す", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          {
            side: "ASSET",
            category: "INSURANCE",
            valueJpy: 10_000_000,
            fxRate: 1,
            assetDetails: { deathBenefit: 30_000_000, beneficiary: "山田 花子" },
          },
        ],
      }],
    } as Portfolio);

    expect(result.request.lifeInsurance).toEqual({
      surrenderValueJpy: 10_000_000,
      contracts: [{ deathBenefitJpy: 30_000_000, recipient: { kind: "spouse" } }],
    });
  });

  it("生命保険契約に関する権利は本来の相続財産として課税価格に残す", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          { side: "ASSET", category: "INSURANCE_RIGHTS", valueJpy: 10_000_000, fxRate: 1, assetDetails: { insuredPerson: "山田 花子" } },
        ],
      }],
    } as Portfolio);

    // 金融資産として集計され、みなし相続財産の契約一覧には入らない（非課税枠の対象外）。
    expect(result.source.financialAssetsJpy).toBe(10_000_000);
    // 科目の無い土台の資産だけがその他資産に残る（新しい科目が分類漏れで流れ込んでいない）。
    expect(result.source.otherAssetsJpy).toBe(100_005_000);
    expect(result.request.lifeInsurance).toBeUndefined();
    // 解約返戻金が差し引かれず、そのまま課税価格へ乗る（8,000万5,000円 + 1,000万円）。
    expect(result.request.estateValueJpy).toBe(90_000_000);
  });

  it("退職金の解約手当金・死亡退職金・非課税枠対象をAPIへ渡す", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          {
            side: "ASSET",
            category: "RETIREMENT_ALLOWANCE",
            valueJpy: 5_000_000,
            fxRate: 1,
            assetDetails: { retirementAllowance: 20_000_000, retirementRecipient: "山田 花子" },
          },
        ],
      }],
    } as Portfolio);

    expect(result.request.retirementAllowance).toEqual({
      surrenderValueJpy: 5_000_000,
      contracts: [{ deathBenefitJpy: 20_000_000, recipient: { kind: "spouse" } }],
    });
    // 退職金を持たない構成ではキー自体を送らない（生命保険と同じ扱い）。
    expect(createInheritanceTaxRequest(portfolio).request.retirementAllowance).toBeUndefined();
  });

  it("法定相続人以外の登録済み受取人を、法定相続分による概算でも個別に送る", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          // 第1順位（子）がいるので、兄弟姉妹は法定相続人にならない。
          { side: "ASSET", category: "INSURANCE", valueJpy: 1_000_000, fxRate: 1, assetDetails: { deathBenefit: 10_000_000, beneficiary: "山田 次郎" } },
          // 親族関係タブに登録の無い受取人も対象外。
          { side: "ASSET", category: "RETIREMENT_ALLOWANCE", valueJpy: 1_000_000, fxRate: 1, assetDetails: { retirementAllowance: 10_000_000, retirementRecipient: "友人 太郎" } },
        ],
      }],
    } as Portfolio);

    expect(result.request.actualAcquisitionShares).toBeUndefined();
    expect(result.request.lifeInsurance?.contracts).toEqual([{ deathBenefitJpy: 10_000_000, recipient: { kind: "namedOther", id: "4", label: "山田 次郎", specialTaxAddition: true } }]);
    expect(result.request.retirementAllowance?.contracts).toEqual([{ deathBenefitJpy: 10_000_000, recipient: { kind: "other" } }]);
    // 親族関係に登録の無い受取人だけを警告用に数える（登録済みの兄弟姉妹は数えない）。
    expect(result.unregisteredRecipientCount).toBe(1);
  });

  it("受取人が複数なら分数で割り振って受取人ごとの契約にする", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          {
            side: "ASSET",
            category: "INSURANCE",
            valueJpy: 10_000_000,
            fxRate: 1,
            assetDetails: {
              deathBenefit: 30_000_000,
              // 配偶者と子は法定相続人、兄弟姉妹は第1順位がいるので対象外。
              benefitAllocations: [
                { recipient: "山田 花子", numerator: 1, denominator: 2 },
                { recipient: "山田 一郎", numerator: 1, denominator: 4 },
                { recipient: "山田 次郎", numerator: 1, denominator: 4 },
              ],
            },
          },
        ],
      }],
    } as Portfolio);

    // 受取人は「配偶者・何番目の相続人・親族関係に登録のある相続人以外（namedOther）・それ以外」に解決して渡す。
    // index は親族関係タブの並び（配偶者を除く、選択中の順位の親族）に対応する。
    // 法定相続人でない兄弟姉妹も、登録済みなら氏名と2割加算の有無を付けて受取人ごとに計算させる。
    expect(result.request.lifeInsurance?.contracts).toEqual([
      { deathBenefitJpy: 15_000_000, recipient: { kind: "spouse" } },
      { deathBenefitJpy: 7_500_000, recipient: { kind: "heir", index: 0 } },
      { deathBenefitJpy: 7_500_000, recipient: { kind: "namedOther", id: "4", label: "山田 次郎", specialTaxAddition: true } },
    ]);
    // 登録済みの受取人だけなので未登録の警告は数えない。
    expect(result.unregisteredRecipientCount).toBe(0);
  });

  it("相続人が複数いる場合、受取人のindexは親族関係タブの並びに対応する", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      planning: { ...portfolio.planning, heirCount: 3 },
      familyMembers: [
        { id: 103, name: "山田 花子", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" },
        { id: 104, name: "山田 一郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
        { id: 105, name: "山田 二郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
        { id: 106, name: "山田 三郎", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
      ],
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          { side: "ASSET", category: "INSURANCE", valueJpy: 1_000_000, fxRate: 1, assetDetails: { deathBenefit: 10_000_000, beneficiary: "山田 三郎" } },
        ],
      }],
    } as unknown as Portfolio);

    // 配偶者は index に含めない。子の3人目なので index は 2。
    expect(result.request.lifeInsurance?.contracts).toEqual([{ deathBenefitJpy: 10_000_000, recipient: { kind: "heir", index: 2 } }]);
  });

  it("1万円単位で割り切れない分数でも、受取人ごとの合計は給付金と一致する", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          ...portfolio.snapshots[0].positions,
          {
            side: "ASSET",
            category: "RETIREMENT_ALLOWANCE",
            valueJpy: 1_000_000,
            fxRate: 1,
            assetDetails: {
              retirementAllowance: 10_000_000,
              benefitAllocations: [
                { recipient: "山田 花子", numerator: 1, denominator: 3 },
                { recipient: "山田 一郎", numerator: 1, denominator: 3 },
                { recipient: "山田 次郎", numerator: 1, denominator: 3 },
              ],
            },
          },
        ],
      }],
    } as Portfolio);

    const contracts = result.request.retirementAllowance!.contracts;
    expect(contracts.map((contract) => contract.deathBenefitJpy)).toEqual([3_340_000, 3_330_000, 3_330_000]);
    expect(contracts.reduce((sum, contract) => sum + contract.deathBenefitJpy, 0)).toBe(10_000_000);
  });

  it("小規模宅地等の特例を選択した宅地は減額して遺産額へ反映する", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          // 特定居住用（80%・限度330㎡）: 面積165㎡は限度内なので全額の80%減額 → 8,000万円
          { side: "ASSET", category: "HOME_REAL_ESTATE", valueJpy: 100_000_000, landArea: 165, assetDetails: { smallLotType: "RESIDENTIAL" } },
          { side: "LIABILITY", valueJpy: 20_000_000, includedInNetWorth: true },
        ],
      }],
    } as unknown as Portfolio);

    expect(result.source.smallLotReductionJpy).toBe(80_000_000);
    // 正味財産 8,000万 − 減額 8,000万 = 0
    expect(result.request.estateValueJpy).toBe(0);
  });

  it("限度面積を超える宅地は面積按分で減額する", () => {
    const result = createInheritanceTaxRequest({
      ...portfolio,
      snapshots: [{
        ...portfolio.snapshots[0],
        positions: [
          // 貸付事業用（50%・限度200㎡）: 面積400㎡は限度200㎡分のみ → 50% × (200/400) = 25%減額 → 2,500万円
          { side: "ASSET", category: "IDLE_REAL_ESTATE", valueJpy: 100_000_000, landArea: 400, assetDetails: { smallLotType: "RENTAL" } },
        ],
      }],
    } as unknown as Portfolio);

    expect(result.source.smallLotReductionJpy).toBe(25_000_000);
  });
});

it("贈与加算と年別税額をIDで集計し、B/S財産とは分けて受贈者別に渡す", () => {
  const data = { assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 102, regime: "CALENDAR" as const, giftValueJpy: 5_000_000, additionJpy: 4_000_000, note: "" }, { id: "00000000-0000-4000-8000-000000000003", name: "贈与株式", giftDate: "2025-02-01", familyMemberId: 102, regime: "CALENDAR" as const, giftValueJpy: 2_000_000, additionJpy: 1_000_000, note: "" }], taxes: [{ id: "00000000-0000-4000-8000-000000000002", familyMemberId: 102, year: 2025, regime: "CALENDAR" as const, taxCreditJpy: 400_000, note: "" }] };
  const result = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...portfolio.snapshots[0], giftAdjustments: data }] });
  expect(result.source.totalAssetsJpy).toBe(100_005_000);
  expect(result.request.estateValueJpy).toBe(80_000_000);
  expect(result.request.giftAdjustments).toEqual([{ recipient: { kind: "heir", index: 0 }, additionJpy: 5_000_000, calendarTaxCreditJpy: 400_000, settlementTaxCreditJpy: 0 }]);
  expect(() => createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...portfolio.snapshots[0], giftAdjustments: { ...data, assets: data.assets.map(row=>({...row,familyMemberId:999})), taxes: [] } }] })).toThrow();
});

describe("inheritanceTaxStaleness（再計算が要るか）", () => {
  const snapshot = { ...portfolio.snapshots[0], positions: [
    { id: 1, side: "ASSET", category: "DEPOSIT", valueJpy: 80_000_000, sortOrder: 0, note: "", updatedAt: "2026-07-25T00:00:00.000Z", allocations: [] },
    { id: 2, side: "ASSET", category: "RETIREMENT_ALLOWANCE", currency: "USD", originalAmount: 1000, fxRate: 150, valueJpy: 150_000, sortOrder: 1, assetDetails: { retirementAllowance: 20_000, benefitAllocations: [{ recipient: "山田 一郎", familyMemberId: 102, numerator: 1, denominator: 1 }] }, allocations: [] },
  ] } as unknown as Portfolio["snapshots"][number];
  const calculated = (target = snapshot) => {
    const { source, request } = createInheritanceTaxRequest({ ...portfolio, snapshots: [target] } as Portfolio);
    return { source, familyComposition: request.familyComposition, inputEstateValueJpy: request.estateValueJpy } as unknown as InheritanceTaxCalculation;
  };
  const staleness = (target: typeof snapshot, calculation = calculated(), planning = portfolio.planning) => inheritanceTaxStaleness({ planning, familyMembers: portfolio.familyMembers }, target, calculation);

  it("計算直後と、並び替え・メモ・更新日時だけの変更では再計算を求めない", () => {
    expect(staleness(snapshot)).toBe("fresh");
    const touched = { ...snapshot, updatedAt: "2026-12-15T00:00:00.000Z", positions: [...snapshot.positions].reverse().map((position) => ({ ...position, note: "面談メモ", updatedAt: "2026-12-15T00:00:00.000Z" })) };
    expect(staleness(touched)).toBe("fresh");
  });

  it("評価額・死亡退職金・受取人・レート・家族構成のどれかが変われば再計算を求める", () => {
    const [deposit, retirement] = snapshot.positions;
    expect(staleness({ ...snapshot, positions: [{ ...deposit, valueJpy: 90_000_000 }, retirement] })).toBe("changed");
    expect(staleness({ ...snapshot, positions: [deposit, { ...retirement, assetDetails: { ...retirement.assetDetails, retirementAllowance: 30_000 } }] })).toBe("changed");
    expect(staleness({ ...snapshot, positions: [deposit, { ...retirement, assetDetails: { ...retirement.assetDetails, benefitAllocations: [{ recipient: "山田 花子", familyMemberId: 101, numerator: 1, denominator: 1 }] } }] })).toBe("changed");
    expect(staleness({ ...snapshot, positions: [deposit, { ...retirement, fxRate: 140 }] })).toBe("changed");
    expect(staleness(snapshot, calculated(), { ...portfolio.planning, heirCount: 3 })).toBe("changed");
  });

  it("入力の控えが無い旧い計算は、合計・家族構成で比べて日時では判定しない", () => {
    const { requestSignature: _omit, ...legacySource } = calculated().source;
    const legacy = { ...calculated(), source: legacySource } as InheritanceTaxCalculation;
    expect(staleness({ ...snapshot, positions: [...snapshot.positions].reverse() }, legacy)).toBe("fresh");
    expect(staleness({ ...snapshot, positions: [{ ...snapshot.positions[0], valueJpy: 1 }, snapshot.positions[1]] }, legacy)).toBe("changed");
  });
});
