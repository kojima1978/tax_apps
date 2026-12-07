import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import { benefitMember, migrateLegacyBenefitDetails } from "@/lib/benefit-recipients";
import { legalHeirMemberRoster } from "@/lib/family";
import { businessCategories, deemedAllocations, deemedBenefit, financialCategories, realEstateCategories, splitBenefit, type Portfolio } from "@/lib/portfolio-view";

const JPY_PER_MAN_YEN = 10_000;
type DeemedRecipient =
  | { kind: "spouse" }
  | { kind: "heir"; index: number }
  | { kind: "other" }
  | { kind: "namedOther"; id: string; label: string; specialTaxAddition: boolean };
// 小規模宅地等の特例（概算）：宅地区分ごとの減額割合と限度面積。限度面積を超える分は面積按分で減額する。
const smallLotRules: Record<string, { rate: number; capSqm: number }> = {
  RESIDENTIAL: { rate: 0.8, capSqm: 330 },
  BUSINESS: { rate: 0.8, capSqm: 400 },
  RENTAL: { rate: 0.5, capSqm: 200 },
};

export function createInheritanceTaxRequest(portfolio: Portfolio) {
  const current = portfolio.snapshots.find((snapshot) => snapshot.isCurrent);
  if (!current) throw new Error("CURRENT_SNAPSHOT_NOT_FOUND");
  // 非課税枠は法定相続人が受け取る分にだけ適用され、みなし相続財産は遺産分割の対象外で
  // 受取人へ直接帰属する。どちらも受取人の親族IDで判定する（旧氏名は一意に一致する場合だけ解決）。
  const memberRoster = legalHeirMemberRoster(portfolio.familyMembers ?? []);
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
      const smallLotRule = smallLotRules[position.assetDetails?.smallLotType ?? ""];
      let positionSmallLotReduction = 0;
      if (smallLotRule && realEstateCategories.includes(position.category)) {
        const area = position.landArea ?? 0;
        const coveredRatio = area > 0 ? Math.min(1, smallLotRule.capSqm / area) : 1;
        positionSmallLotReduction = position.valueJpy * smallLotRule.rate * coveredRatio;
        smallLotReductionRaw += positionSmallLotReduction;
      }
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
  return {
    snapshotId: current.id,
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
    },
    request: {
      ...(giftByMember.size ? { giftAdjustments: [...giftByMember.values()] } : {}),
      estateValueJpy: Math.round(estateAfterSmallLot / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN,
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
    },
  };
}
