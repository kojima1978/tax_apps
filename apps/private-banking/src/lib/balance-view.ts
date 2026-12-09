import { giftAdjustmentsOf, type GiftAdjustments } from "@/lib/gift-adjustments";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import {
  type BalanceScenario,
  type Position,
  deemedBenefitJpy,
  deemedConfig,
  hasDeemedBenefit,
  totals,
} from "@/lib/portfolio-view";

export type SuccessionAssets = ReturnType<typeof successionAssetTotals>;
export type LoanBreakdown = ReturnType<typeof loanBreakdownTotals>;
export type BalanceView = ReturnType<typeof buildBalanceView>;

type BsItem = { label: string; value: number };
/** 貸借対照表の区画1つ。`items` がある区画は小分類つき、無い区画は補足文（caption）つきで描く。 */
export type BsAccount = { key: string; label: string; value: number; tone: string; items?: BsItem[]; caption?: string; captionClassName?: string };
export type BsSide = "asset" | "funding";

/** これ未満の面積比の区画は中身を出さない（micro-account）。 */
export const MICRO_AREA_RATIO = 0.02;
/** これ未満の面積比の区画は、科目名も読めないので中身を畳み、必ず表の下へ注記する（compact-account）。 */
export const SMALL_AREA_RATIO = 0.04;
/** これ未満の面積比の区画は、字と余白を詰めて描く（dense-account）。 */
export const DENSE_AREA_RATIO = 0.22;

/** 印刷の区画エリアの高さ(px)。全体図は145mm固定、内訳は次ページに分ける。 */
export const PRINT_AREA_HEIGHT = 477;

/**
 * 印刷で、小分類つきの区画の科目名・金額と内訳が全部読めるのに要る高さ(px)。globals.css の印刷側の実測値
 * （下の余白は削れても字は切れないので含めない）。
 * 詰めない区画: 上余白3 ＋ 見出し20 ＋ 内訳の枠4（上余白2・罫線1・上余白1）＋ 下罫線2 ＋ 1行15px。
 * dense-account: 上余白2 ＋ 見出しと内訳の枠 16.5 ＋ 1行11.5px。4行以上は更に詰まる `:has(... nth-child(4))` で 15.5 ＋ 1行12px。
 */
function printRequiredHeight(ratio: number, itemCount: number) {
  if (ratio >= DENSE_AREA_RATIO) return 29 + itemCount * 15;
  return itemCount >= 4 ? 17.5 + itemCount * 12 : 18.5 + itemCount * 11.5;
}

/** 表の下へ注記する区画。番号・通り道（lane）は画面と印刷で別々に振る（どちらかで注記が要らなければ null）。 */
type BsCalloutTarget = { key: string; side: BsSide; label: string; value: number; tone: string; items: BsItem[]; anchor: number; ratio: number };
export type BsCalloutPlace = { no: number; lane: number; lanes: number };
export type BsCallout = Omit<BsCalloutTarget, "ratio"> & { screen: BsCalloutPlace | null; print: BsCalloutPlace | null };

function calloutTargets(side: BsSide, accounts: ReadonlyArray<BsAccount>, areaTotal: number): BsCalloutTarget[] {
  let offset = 0;
  return accounts.map((account) => {
    const ratio = Math.abs(account.value) / Math.max(areaTotal, 1);
    // 番号の印を置く高さは区画の縦方向の中央。区画は上から金額比の高さで積んでいる。
    const anchor = (offset + ratio / 2) * 100;
    offset += ratio;
    return { key: account.key, side, label: account.label, value: account.value, tone: account.tone, items: account.items ?? [], anchor, ratio };
  });
}

/** 注記の要る区画に、資産側からの通し番号と、同じ側での何本目か（矢印の通り道）を振る。 */
function placeCallouts(targets: ReadonlyArray<BsCalloutTarget>, needsNote: (target: BsCalloutTarget) => boolean) {
  const picked = targets.filter(needsNote);
  return new Map(picked.map((target, index) => {
    const sameSide = picked.filter((other) => other.side === target.side);
    return [target.key, { no: index + 1, lane: sameSide.indexOf(target), lanes: sameSide.length }] as const;
  }));
}

/**
 * 表の下へ注記する区画を、画面と印刷で別々に決める。注記に回すのは B/S の中で字が読めないものだけ
 * （ユーザー指定「表示範囲の関係で文字表示ができないものだけ・なるべく B/S 内に」）。
 * - 面積比 4% 未満の区画は科目名も出せないので、どちらでも注記する
 * - 小分類つきの区画は、内訳まで出し切れないときだけ注記する。画面は描いた区画が実際にはみ出しているか
 *   （`screenClipped`。ウィンドウの高さで変わるので描画後に測る）、印刷は紙の上の高さ（固定）で計算する
 */
export function balanceCallouts(view: Pick<BalanceView, "assetAccounts" | "fundingAccounts" | "displayedAssetTotal" | "fundingAreaTotal">, screenClipped: ReadonlySet<string>): BsCallout[] {
  const targets = [...calloutTargets("asset", view.assetAccounts, view.displayedAssetTotal), ...calloutTargets("funding", view.fundingAccounts, view.fundingAreaTotal)];
  const small = (target: BsCalloutTarget) => target.ratio < SMALL_AREA_RATIO;
  const screen = placeCallouts(targets, (target) => small(target) || screenClipped.has(target.key));
  const printAt = (areaHeight: number) => placeCallouts(targets, (target) => small(target) || (target.items.length > 0 && target.ratio * areaHeight < printRequiredHeight(target.ratio, target.items.length)));
  const print = printAt(PRINT_AREA_HEIGHT);
  return targets.filter((target) => screen.has(target.key) || print.has(target.key)).map(({ ratio: _ratio, ...target }) => ({
    ...target,
    screen: screen.get(target.key) ?? null,
    print: print.get(target.key) ?? null,
  }));
}

/** 中分類（金融資産・保険資産・不動産・事業関連資産）ごとの資産集計。貸借対照表の区画はこの数値で高さを決める。 */
export function successionAssetTotals(positions: Position[]) {
  let deposits = 0, securities = 0, insurance = 0, insuranceDeathBenefit = 0, insuranceRights = 0, retirementAllowance = 0, retirementDeathBenefit = 0, deemedBenefitMissingCount = 0, privateShares = 0, businessAssets = 0, loanReceivables = 0;
  let homeRealEstate = 0, incomeRealEstate = 0, businessRealEstate = 0, idleRealEstate = 0, otherRealEstate = 0, otherAssets = 0;
  for (const position of positions) {
    if (position.side !== "ASSET") continue;
    if (position.category === "DEPOSIT") deposits += position.valueJpy;
    else if (position.category === "SECURITIES") securities += position.valueJpy;
    // 生命保険と退職金はB/Sに解約返戻金（解約手当金）が載り、税金ありB/Sでは死亡給付金に置き換える。
    else if (deemedConfig(position)) {
      const benefitJpy = deemedBenefitJpy(position);
      if (!hasDeemedBenefit(position)) deemedBenefitMissingCount += 1;
      if (position.category === "INSURANCE") { insurance += position.valueJpy; insuranceDeathBenefit += benefitJpy; }
      else { retirementAllowance += position.valueJpy; retirementDeathBenefit += benefitJpy; }
    }
    // 生命保険契約に関する権利は保険事故が起きていないので置き換えが無い。税金ありB/Sでも解約返戻金のまま残す。
    else if (position.category === "INSURANCE_RIGHTS") insuranceRights += position.valueJpy;
    else if (position.category === "PRIVATE_SHARES") privateShares += position.valueJpy;
    else if (position.category === "BUSINESS_ASSETS") businessAssets += position.valueJpy;
    else if (position.category === "LOAN_RECEIVABLE") loanReceivables += position.valueJpy;
    else if (position.category === "HOME_REAL_ESTATE") homeRealEstate += position.valueJpy;
    else if (position.category === "REAL_ESTATE") incomeRealEstate += position.valueJpy;
    else if (position.category === "BUSINESS_REAL_ESTATE") businessRealEstate += position.valueJpy;
    else if (position.category === "IDLE_REAL_ESTATE") idleRealEstate += position.valueJpy;
    else if (position.category === "OTHER_REAL_ESTATE") otherRealEstate += position.valueJpy;
    else otherAssets += position.valueJpy;
  }
  return {
    financial: deposits + securities + insurance + insuranceRights + retirementAllowance,
    deposits, securities, insurance, insuranceDeathBenefit, insuranceRights, retirementAllowance, retirementDeathBenefit, deemedBenefitMissingCount,
    business: privateShares + businessAssets + loanReceivables,
    privateShares, businessAssets, loanReceivables,
    realEstate: homeRealEstate + incomeRealEstate + businessRealEstate + idleRealEstate + otherRealEstate,
    homeRealEstate, incomeRealEstate, businessRealEstate, idleRealEstate, otherRealEstate, otherAssets,
  };
}

/** 負債の内訳（借入金とその他負債）。個人保証はB/S外なので含めない（`totals` 側で分けている）。 */
export function loanBreakdownTotals(positions: Position[]) {
  let home = 0, investmentProperty = 0, securities = 0, business = 0, other = 0;
  let leaseObligations = 0, accountsPayable = 0, funeralExpenses = 0, depositsReceived = 0;
  for (const position of positions) {
    if (position.side !== "LIABILITY" || !position.includedInNetWorth) continue;
    if (position.category === "LOAN_HOME") home += position.valueJpy;
    else if (position.category === "LOAN_INVESTMENT_PROPERTY") investmentProperty += position.valueJpy;
    else if (position.category === "LOAN_SECURITIES") securities += position.valueJpy;
    else if (position.category === "LOAN_BUSINESS") business += position.valueJpy;
    else if (position.category === "LEASE_OBLIGATION") leaseObligations += position.valueJpy;
    else if (position.category === "ACCOUNTS_PAYABLE") accountsPayable += position.valueJpy;
    else if (position.category === "FUNERAL_EXPENSES") funeralExpenses += position.valueJpy;
    else if (position.category === "DEPOSITS_RECEIVED") depositsReceived += position.valueJpy;
    else other += position.valueJpy;
  }
  return {
    home, investmentProperty, securities, business, other, borrowings: home + investmentProperty + securities + business + other,
    leaseObligations, accountsPayable, funeralExpenses, depositsReceived, otherLiabilities: leaseObligations + accountsPayable + funeralExpenses + depositsReceived,
  };
}

/**
 * 貸借対照表1枚分の表示値。「税金なし（現在価値）」と「税金あり（相続時予測）」では
 * 保険・退職金の金額と税金区画の有無だけが変わるので、シナリオを引数にして同じ式から作る。
 */
export function buildBalanceView({ scenario, summary, successionAssets, loanBreakdown, estimatedInheritanceTax, otherTaxes, successionCosts, giftAdjustments, giftCalculation }: {
  scenario: BalanceScenario;
  summary: ReturnType<typeof totals>;
  successionAssets: SuccessionAssets;
  loanBreakdown: LoanBreakdown;
  estimatedInheritanceTax: number;
  otherTaxes: number;
  successionCosts: number;
  giftAdjustments?: GiftAdjustments;
  giftCalculation?: InheritanceTaxCalculation | null;
}) {
  const taxIncluded = scenario === "with-tax";
  const giftData = giftAdjustmentsOf(giftAdjustments);
  const hasGifts = giftData.assets.length > 0 || giftData.taxes.length > 0;
  const giftsCalculated = giftCalculation?.giftAdjustmentsApplied === true && giftCalculation.source.giftAdjustmentsSignature === JSON.stringify(giftData);
  const giftTaxAdjustments = taxIncluded && hasGifts ? {
    additionJpy: giftData.assets.reduce((sum,row)=>sum+row.additionJpy,0),
    registeredTaxCreditJpy: giftData.taxes.reduce((sum,row)=>sum+row.taxCreditJpy,0),
    calendarCreditJpy: giftsCalculated ? giftCalculation?.calendarGiftCreditJpy ?? 0 : null,
    settlementCreditJpy: giftsCalculated ? giftCalculation?.settlementGiftCreditJpy ?? 0 : null,
    refundJpy: giftsCalculated ? giftCalculation?.giftTaxRefundJpy ?? 0 : null,
    calculated: giftsCalculated,
  } : null;

  const displayedInsurance = taxIncluded ? successionAssets.insuranceDeathBenefit : successionAssets.insurance;
  const displayedRetirement = taxIncluded ? successionAssets.retirementDeathBenefit : successionAssets.retirementAllowance;
  const displayedAssets = {
    ...successionAssets,
    insurance: displayedInsurance,
    retirementAllowance: displayedRetirement,
    financial: successionAssets.deposits + successionAssets.securities + displayedInsurance + successionAssets.insuranceRights + displayedRetirement,
  };
  const heldAssetTotal = summary.assets - successionAssets.insurance - successionAssets.retirementAllowance + displayedInsurance + displayedRetirement;
  // 税金ありB/Sだけ、登録済みの加算対象額を贈与済みの独立区画として含める。
  const giftAdditionJpy = giftTaxAdjustments?.additionJpy ?? 0;
  const displayedAssetTotal = heldAssetTotal + giftAdditionJpy;
  const displayedTaxes = taxIncluded ? estimatedInheritanceTax + otherTaxes : 0;
  const displayedSuccessionCosts = taxIncluded ? successionCosts : 0;
  const forecastAdjustments = displayedTaxes + displayedSuccessionCosts;
  const displayedNetWorth = displayedAssetTotal - summary.liabilities - forecastAdjustments;
  const fundingAreaTotal = summary.liabilities + forecastAdjustments + Math.abs(displayedNetWorth);
  // 小分類は枠内描画と枠外注記の両方から使うので、JSX に直書きせずデータで持つ。
  const nonZero = (items: { label: string; value: number }[]) => items.filter((item) => item.value !== 0);
  const subtotals = {
    financial: nonZero([
      { label: "預金", value: displayedAssets.deposits },
      { label: "有価証券", value: displayedAssets.securities },
      { label: `生命保険${taxIncluded ? "（死亡保険金）" : "（解約返戻金）"}`, value: displayedAssets.insurance },
      // 契約に関する権利はどちらのシナリオでも解約返戻金相当額なので、科目名に括弧書きを付けない。
      { label: "生命保険契約に関する権利", value: displayedAssets.insuranceRights },
      { label: `退職金${taxIncluded ? "（死亡退職金）" : "（解約手当金）"}`, value: displayedAssets.retirementAllowance },
    ]),
    realEstate: nonZero([
      { label: "居宅", value: displayedAssets.homeRealEstate },
      { label: "収益不動産", value: displayedAssets.incomeRealEstate },
      { label: "事業用不動産", value: displayedAssets.businessRealEstate },
      { label: "遊休不動産", value: displayedAssets.idleRealEstate },
      { label: "その他不動産", value: displayedAssets.otherRealEstate },
    ]),
    business: nonZero([
      { label: "自社株", value: displayedAssets.privateShares },
      { label: "事業用資産", value: displayedAssets.businessAssets },
      { label: "貸付金", value: displayedAssets.loanReceivables },
    ]),
    gifts: taxIncluded ? [
      { label: "暦年課税の加算分", value: giftData.assets.filter(row => row.regime === "CALENDAR").reduce((sum, row) => sum + row.additionJpy, 0) },
      { label: "相続時精算課税の加算分", value: giftData.assets.filter(row => row.regime === "SETTLEMENT").reduce((sum, row) => sum + row.additionJpy, 0) },
    ] : [],
    taxes: nonZero([
      { label: "相続税", value: estimatedInheritanceTax },
      { label: "その他税金", value: otherTaxes },
    ]),
    loans: nonZero([
      { label: "住宅ローン", value: loanBreakdown.home },
      { label: "不動産投資ローン", value: loanBreakdown.investmentProperty },
      { label: "証券担保ローン", value: loanBreakdown.securities },
      { label: "事業用借入", value: loanBreakdown.business },
      { label: "その他借入金", value: loanBreakdown.other },
    ]),
    otherLiabilities: nonZero([
      { label: "リース債務", value: loanBreakdown.leaseObligations },
      { label: "未払金", value: loanBreakdown.accountsPayable },
      { label: "葬儀関連費用", value: loanBreakdown.funeralExpenses },
      { label: "預り敷金・保証金", value: loanBreakdown.depositsReceived },
    ]),
  };
  const nonZeroAccount = (account: BsAccount) => account.value !== 0;
  // 区画は上から積む順に並べる。借入金とその他負債は区画を分ける（0円の区画は出さない）。
  const assetAccounts: BsAccount[] = [
    { key: "financial", label: "金融資産・保険資産", value: displayedAssets.financial, tone: "financial-account", items: subtotals.financial },
    { key: "realEstate", label: "不動産", value: displayedAssets.realEstate, tone: "real-estate-account", items: subtotals.realEstate },
    { key: "business", label: "事業関連資産", value: displayedAssets.business, tone: "business-account", items: subtotals.business },
    { key: "otherAssets", label: "その他資産", value: displayedAssets.otherAssets, tone: "other-account" },
    { key: "giftAddition", label: "生前贈与加算額（贈与済み）", value: giftAdditionJpy, tone: "gift-account", items: subtotals.gifts, caption: "登録済みの加算対象額・分割対象外" },
  ].filter(nonZeroAccount);
  const fundingAccounts: BsAccount[] = [
    { key: "taxes", label: "税金", value: displayedTaxes, tone: "tax-account", items: subtotals.taxes },
    { key: "loans", label: "借入金", value: loanBreakdown.borrowings, tone: "liability-account", items: subtotals.loans },
    { key: "otherLiabilities", label: "その他負債", value: loanBreakdown.otherLiabilities, tone: "liability-account", items: subtotals.otherLiabilities },
    { key: "successionCosts", label: "承継関連費用", value: displayedSuccessionCosts, tone: "forecast-account", caption: "承継時の諸費用", captionClassName: "bs-subcategories" },
    { key: "netWorth", label: giftAdditionJpy > 0 ? "純資産（贈与加算後）" : "純資産", value: displayedNetWorth, tone: "net-assets", caption: taxIncluded ? "資産 − 負債 − 税金等" : "資産 − 負債" },
  ].filter(nonZeroAccount);
  return { giftTaxAdjustments, giftAdditionJpy, heldAssetTotal, taxIncluded, assetAccounts, fundingAccounts, displayedAssets, displayedAssetTotal, displayedTaxes, displayedSuccessionCosts, forecastAdjustments, displayedNetWorth, fundingAreaTotal, subtotals };
}
