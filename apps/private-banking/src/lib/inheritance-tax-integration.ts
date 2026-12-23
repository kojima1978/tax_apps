import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import { estimateSmallLotReduction } from "@/lib/small-lot-valuation";
import { benefitMember, migrateLegacyBenefitDetails } from "@/lib/benefit-recipients";
import { legalHeirMemberRoster, legalShareFor, type FamilyMember } from "@/lib/family";
import { businessCategories, deemedAllocations, deemedBenefit, financialCategories, realEstateCategories, splitBenefit, type Portfolio, type Snapshot } from "@/lib/portfolio-view";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";

const JPY_PER_MAN_YEN = 10_000;
type DeemedRecipient =
  | { kind: "spouse" }
  | { kind: "heir"; index: number }
  | { kind: "other" }
  | { kind: "namedOther"; id: string; label: string; specialTaxAddition: boolean };

/** 計算サービスが旧い版で、渡した法定相続分を無視したとき（応答に registeredLegalHeirSharesApplied が無い）の案内。 */
export const LEGAL_SHARES_UNSUPPORTED_MESSAGE = "相続税計算サービスが登録済みの法定相続分に対応していません。サービスを更新してください。";

export class InvalidRepresentativeSharesError extends Error {
  constructor() {
    super("代襲相続人を含むため、親族関係で相続人全員の税法上の法定相続分を登録し、合計が1になることを確認してください。");
  }
}

function registeredLegalHeirShares(roster: { spouse: FamilyMember | null; heirs: FamilyMember[] }, planning: Portfolio["planning"]) {
  const { spouse, heirs } = roster;
  // 親族登録には被代襲者ごとの枝がないため、続柄と人数から持分を推測しない。
  if (!heirs.some((member) => member.relationship === "GRANDCHILD" || member.relationship === "NIECE_NEPHEW")) return undefined;
  if (heirs.length !== planning.heirCount || Boolean(spouse) !== planning.hasSpouse) throw new InvalidRepresentativeSharesError();

  const readShare = ({ taxShareNumerator, taxShareDenominator }: FamilyMember) => {
    if (!taxShareNumerator || !taxShareDenominator || taxShareNumerator < 0 || taxShareDenominator < taxShareNumerator) {
      throw new InvalidRepresentativeSharesError();
    }
    return taxShareNumerator / taxShareDenominator;
  };
  const heirsShares = heirs.map(readShare);
  const spouseShare = spouse ? readShare(spouse) : 0;
  const statutorySpouseShare = spouse ? legalShareFor(spouse, [spouse, ...heirs]) : null;
  const expectedSpouseShare = statutorySpouseShare ? statutorySpouseShare.numerator / statutorySpouseShare.denominator : 0;
  if (Math.abs(spouseShare - expectedSpouseShare) > 1e-9
    || Math.abs(heirsShares.reduce((total, ratio) => total + ratio, spouseShare) - 1) > 1e-9) {
    throw new InvalidRepresentativeSharesError();
  }
  return heirsShares;
}

export function createInheritanceTaxRequest(portfolio: Portfolio, { useRepresentativeShares = false } = {}) {
  const current = portfolio.snapshots.find((snapshot) => snapshot.isCurrent);
  if (!current) throw new Error("CURRENT_SNAPSHOT_NOT_FOUND");
  // 非課税枠は法定相続人が受け取る分にだけ適用され、みなし相続財産は遺産分割の対象外で
  // 受取人へ直接帰属する。どちらも受取人の親族IDで判定する（旧氏名は一意に一致する場合だけ解決）。
  const memberRoster = legalHeirMemberRoster(portfolio.familyMembers ?? []);
  const registeredShares = useRepresentativeShares ? registeredLegalHeirShares(memberRoster, portfolio.planning) : undefined;
  const legalMemberOrder = [...(memberRoster.spouse ? [memberRoster.spouse] : []), ...memberRoster.heirs];
  const legalIds = new Set(legalMemberOrder.flatMap((member) => member.id ? [member.id] : []));
  const otherRecipients = (portfolio.familyMembers ?? []).filter((member) => member.id && !legalIds.has(member.id));
  const recipientOrder = [...legalMemberOrder, ...otherRecipients];
  const recipientIndexById = new Map(recipientOrder.flatMap((member, index) => member.id ? [[member.id, index] as const] : []));
  const resolveRecipient = (allocation: { recipient: string; familyMemberId?: number }): DeemedRecipient => {
    const member = benefitMember(allocation, portfolio.familyMembers ?? []);
    if (!member) return { kind: "other" };
    if (member === memberRoster.spouse) return { kind: "spouse" };
    const index = memberRoster.heirs.findIndex((heir) => heir === member);
    if (index >= 0) return { kind: "heir", index };
    const other = otherRecipients.find((item) => item.id === member.id);
    return other ? { kind: "namedOther", id: String(other.id), label: other.name, specialTaxAddition: other.specialTaxAddition } : { kind: "other" };
  };
  // 受取人が親族関係タブに無い（未選択・登録前の自由入力）と非課税枠が黙って0になるので、件数を数えて警告に使う。
  let unregisteredRecipientCount = 0;

  let assets = 0;
  let liabilities = 0;
  let financialAssetsJpy = 0;
  let realEstateJpy = 0;
  let businessAssetsJpy = 0;
  let otherAssetsJpy = 0;
  let insuranceSurrenderValueJpy = 0;
  let smallLotReductionRaw = 0;
  const netAcquisitionByRecipient = recipientOrder.map(() => 0);
  let unassignedPositionCount = 0;
  let nonHeirAllocationCount = 0;
  const insuranceContracts: Array<{ deathBenefitJpy: number; recipient: DeemedRecipient }> = [];
  let retirementSurrenderValueJpy = 0;
  const retirementContracts: Array<{ deathBenefitJpy: number; recipient: DeemedRecipient }> = [];
  for (const position of current.positions) {
    if (position.side === "ASSET") {
      assets += position.valueJpy;
      if (financialCategories.includes(position.category)) financialAssetsJpy += position.valueJpy;
      else if (realEstateCategories.includes(position.category)) realEstateJpy += position.valueJpy;
      else if (businessCategories.includes(position.category)) businessAssetsJpy += position.valueJpy;
      else otherAssetsJpy += position.valueJpy;
      const positionSmallLotReduction = estimateSmallLotReduction(position) ?? 0;
      smallLotReductionRaw += positionSmallLotReduction;
      // 死亡退職金も生命保険と同じ扱い。B/Sには解約手当金が載り、死亡時はそれが死亡退職金に置き換わる。
      // 受取人が複数なら、給付金を分数で割り振って受取人ごとに契約1件として積む（非課税枠の判定が受取人ごとのため）。
      if (position.category === "INSURANCE" || position.category === "RETIREMENT_ALLOWANCE") {
        const isInsurance = position.category === "INSURANCE";
        if (isInsurance) insuranceSurrenderValueJpy += position.valueJpy;
        else retirementSurrenderValueJpy += position.valueJpy;
        const totalBenefitJpy = Math.round((deemedBenefit(position) * position.fxRate) / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN;
        const allocations = deemedAllocations({ ...position, assetDetails: migrateLegacyBenefitDetails(position.assetDetails ?? {}, position.category, portfolio.familyMembers ?? []) });
        const benefitsJpy = splitBenefit(totalBenefitJpy, allocations, JPY_PER_MAN_YEN);
        allocations.forEach((allocation, index) => {
          const deathBenefitJpy = benefitsJpy[index];
          const contract = { deathBenefitJpy, recipient: resolveRecipient(allocation) };
          if (deathBenefitJpy > 0 && contract.recipient.kind === "other") unregisteredRecipientCount += 1;
          if (isInsurance) insuranceContracts.push(contract);
          else retirementContracts.push(contract);
        });
      } else {
        const allocations = position.allocations ?? [];
        if (allocations.length === 0) unassignedPositionCount += 1;
        for (const allocation of allocations) {
          const index = recipientIndexById.get(allocation.familyMemberId);
          if (index === undefined) nonHeirAllocationCount += 1;
          else netAcquisitionByRecipient[index] += (position.valueJpy - positionSmallLotReduction) * allocation.numerator / allocation.denominator;
        }
      }
    }
    else if (position.side === "LIABILITY" && position.includedInNetWorth) {
      liabilities += position.valueJpy;
      const allocations = position.allocations ?? [];
      if (allocations.length === 0) unassignedPositionCount += 1;
      for (const allocation of allocations) {
        const index = recipientIndexById.get(allocation.familyMemberId);
        if (index === undefined) nonHeirAllocationCount += 1;
        else netAcquisitionByRecipient[index] -= position.valueJpy * allocation.numerator / allocation.denominator;
      }
    }
  }

  const gifts = giftAdjustmentsOf(current.giftAdjustments);
  const giftByMember = new Map<number, { recipient: DeemedRecipient; additionJpy: number; calendarTaxCreditJpy: number; settlementTaxCreditJpy: number }>();
  const giftRow = (id: number) => {
    if (!recipientIndexById.has(id)) throw new Error("GIFT_RECIPIENT_NOT_FOUND");
    if (!giftByMember.has(id)) giftByMember.set(id, { recipient: resolveRecipient({ familyMemberId: id, recipient: "" }), additionJpy: 0, calendarTaxCreditJpy: 0, settlementTaxCreditJpy: 0 });
    return giftByMember.get(id)!;
  };
  gifts.assets.forEach((gift) => { giftRow(gift.familyMemberId).additionJpy += gift.additionJpy; });
  gifts.taxes.forEach((tax) => { const row = giftRow(tax.familyMemberId); if (tax.regime === "CALENDAR") row.calendarTaxCreditJpy += tax.taxCreditJpy; else row.settlementTaxCreditJpy += tax.taxCreditJpy; });
  const estimatedNetEstate = Math.max(0, assets - liabilities);
  const smallLotReductionJpy = Math.round(smallLotReductionRaw);
  const estateAfterSmallLot = Math.max(0, estimatedNetEstate - smallLotReductionJpy);
  const nonNegativeAcquisitions = netAcquisitionByRecipient.map((amount) => Math.max(0, amount));
  const negativeAcquisitionCount = netAcquisitionByRecipient.filter((amount) => amount < 0).length;
  const acquisitionTotal = nonNegativeAcquisitions.reduce((sum, amount) => sum + amount, 0);
  const useActualAcquisitions = unassignedPositionCount === 0 && nonHeirAllocationCount === 0 && negativeAcquisitionCount === 0 && recipientOrder.length > 0 && acquisitionTotal > 0;
  const actualShares = nonNegativeAcquisitions.map((amount) => amount / acquisitionTotal);
  const request = {
    ...(giftByMember.size ? { giftAdjustments: [...giftByMember.values()] } : {}),
    ...(registeredShares ? { registeredLegalHeirShares: registeredShares } : {}),
    estateValueJpy: Math.floor(estateAfterSmallLot / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN,
    familyComposition: {
      hasSpouse: portfolio.planning.hasSpouse,
      selectedRank: portfolio.planning.heirRank,
      heirCount: portfolio.planning.heirRank === "none" ? 0 : portfolio.planning.heirCount,
    },
    spouseAcquisition: { mode: "legal" as const },
    ...(useActualAcquisitions ? { actualAcquisitionShares: {
      spouse: memberRoster.spouse ? actualShares[0] : 0,
      heirs: actualShares.slice(memberRoster.spouse ? 1 : 0, legalMemberOrder.length),
      others: otherRecipients.map((member, index) => ({
        id: String(member.id),
        label: member.name,
        share: actualShares[legalMemberOrder.length + index],
        specialTaxAddition: member.specialTaxAddition,
      })),
    }, specialTaxAdditionTargets: {
      spouse: memberRoster.spouse?.specialTaxAddition ?? false,
      heirs: memberRoster.heirs.map((member) => member.specialTaxAddition),
    } } : {}),
    ...(insuranceContracts.length > 0 ? {
      lifeInsurance: {
        surrenderValueJpy: Math.round(insuranceSurrenderValueJpy / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN,
        contracts: insuranceContracts,
      },
    } : {}),
    ...(retirementContracts.length > 0 ? {
      retirementAllowance: {
        surrenderValueJpy: Math.round(retirementSurrenderValueJpy / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN,
        contracts: retirementContracts,
      },
    } : {}),
  };
  return {
    snapshotId: current.id,
    registeredHeirNames: registeredShares ? legalMemberOrder.map((member) => member.name.trim()) : undefined,
    estimatedNetEstate,
    unregisteredRecipientCount,
    unassignedPositionCount,
    nonHeirAllocationCount,
    negativeAcquisitionCount,
    acquisitionAllocationMode: useActualAcquisitions ? "ACTUAL" as const : "LEGAL" as const,
    source: {
      snapshotId: current.id,
      fiscalYear: current.fiscalYear,
      asOfDate: current.asOfDate,
      financialAssetsJpy,
      realEstateJpy,
      businessAssetsJpy,
      otherAssetsJpy,
      totalAssetsJpy: assets,
      deductibleLiabilitiesJpy: liabilities,
      estimatedNetEstateJpy: estimatedNetEstate,
      smallLotReductionJpy,
      giftAdjustmentsSignature: JSON.stringify(gifts),
      requestSignature: inheritanceTaxRequestSignature(request),
    },
    request,
  };
}

/**
 * 計算サービスへ送る入力を文字列にしたもの。計算時に source へ控え、今の入力と比べて再計算の要否を決める。
 * 入力そのものを比べるので、並び替え・メモ・今後の方針・所在など税額に効かない編集では変わらない。
 */
export function inheritanceTaxRequestSignature(request: unknown) {
  return JSON.stringify(request);
}

/**
 * 保存済みの概算が今の登録内容と合っているか。顧客一覧の「相続税の再計算が必要」と
 * 概算画面の注意の両方がこれ1本を見る（以前は一覧だけ更新日時で比べていて、
 * 税額に効かない編集でも再計算を求めていた）。
 * - fresh: 計算時と入力が同じ
 * - changed: 明細・家族・贈与のどれかが計算の入力を変えた
 * - rounding: 端数処理の変更前に保存した旧い計算（入力の控えが無い計算だけ起きる）
 */
export type InheritanceTaxStaleness = "fresh" | "changed" | "rounding";
export function inheritanceTaxStaleness(
  portfolio: Pick<Portfolio, "planning" | "familyMembers">,
  snapshot: Snapshot,
  calculation: InheritanceTaxCalculation,
): InheritanceTaxStaleness {
  let integration;
  try {
    integration = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...snapshot, isCurrent: true }] } as Portfolio, { useRepresentativeShares: true });
  } catch {
    // 贈与の受取人が親族から外れたなど、今の内容では計算の入力を組めない。計算時から変わっている。
    return "changed";
  }
  if (integration.request.registeredLegalHeirShares && !calculation.registeredLegalHeirSharesApplied) return "changed";
  if (calculation.source.requestSignature !== undefined) {
    return calculation.source.requestSignature === integration.source.requestSignature ? "fresh" : "changed";
  }
  // 入力の控えが無い旧い計算は、B/S の合計・家族構成・贈与記録で比べる（更新日時は見ない）。
  const smallLotReduction = calculation.source.smallLotReductionJpy ?? 0;
  const estateBeforeCalculationUnit = calculation.source.estimatedNetEstateJpy - smallLotReduction;
  if (estateBeforeCalculationUnit >= 0 && calculation.inputEstateValueJpy > estateBeforeCalculationUnit) return "rounding";
  const { familyComposition } = integration.request;
  const familyChanged = calculation.familyComposition.hasSpouse !== familyComposition.hasSpouse
    || calculation.familyComposition.selectedRank !== familyComposition.selectedRank
    || calculation.familyComposition.heirCount !== familyComposition.heirCount;
  const balanceChanged = integration.source.totalAssetsJpy !== calculation.source.totalAssetsJpy
    || integration.source.deductibleLiabilitiesJpy !== calculation.source.deductibleLiabilitiesJpy;
  const giftChanged = calculation.source.giftAdjustmentsSignature !== undefined && calculation.source.giftAdjustmentsSignature !== integration.source.giftAdjustmentsSignature;
  return familyChanged || balanceChanged || giftChanged ? "changed" : "fresh";
}
