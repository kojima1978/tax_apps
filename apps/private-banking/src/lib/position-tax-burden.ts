import { giftAdjustmentsOf, type GiftAsset } from "@/lib/gift-adjustments";
import { isBenefitLegalHeir, type BenefitMember } from "@/lib/benefit-recipients";
import {
  type DeemedCategory,
  type Position,
  type Snapshot,
  deemedAllocations,
  deemedBenefit,
  deemedConfig,
  deemedInheritanceCategories,
  splitBenefit,
} from "@/lib/portfolio-view";

const JPY_PER_MAN_YEN = 10_000;

/** 相続税計算と一覧で共有する課税対象額。給付金で未計算の場合は null。 */
export function buildPositionTaxableValue(snapshot: Snapshot, legalHeirNames: ReadonlySet<string>, familyMembers: BenefitMember[] = []) {
  const assets = snapshot.positions.filter((p) => p.side === "ASSET");
  const calculation = snapshot.inheritanceTaxCalculation;
  const benefitJpy = (position: Position) => Math.round((deemedBenefit(position) * position.fxRate) / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN;
  // 受取人が複数のときは分数で割り振り、法定相続人が受け取る分だけを非課税枠の対象にする。
  const heirBenefitJpy = (position: Position) => {
    const allocations = deemedAllocations(position);
    const benefits = splitBenefit(benefitJpy(position), allocations, JPY_PER_MAN_YEN);
    return allocations.reduce((sum, allocation, index) => isBenefitLegalHeir(allocation, familyMembers, legalHeirNames) ? sum + benefits[index] : sum, 0);
  };
  // 非課税枠は生命保険と死亡退職金で別枠なので、按分率も区分ごとに求める。
  const nonTaxableAmounts: Record<DeemedCategory, number> = {
    INSURANCE: calculation?.insuranceNonTaxableAmountJpy ?? 0,
    RETIREMENT_ALLOWANCE: calculation?.retirementNonTaxableAmountJpy ?? 0,
  };
  const nonTaxableRates = new Map((Object.keys(deemedInheritanceCategories) as DeemedCategory[]).map((category) => {
    const heirBenefit = calculation ? assets.filter((p) => p.category === category).reduce((sum, p) => sum + heirBenefitJpy(p), 0) : 0;
    return [category, heirBenefit > 0 ? Math.min(nonTaxableAmounts[category], heirBenefit) / heirBenefit : 0];
  }));
  const taxableValue = (position: Position) => {
    if (!deemedConfig(position)) return position.valueJpy;
    if (!calculation) return null;
    const rate = nonTaxableRates.get(position.category as DeemedCategory) ?? 0;
    return benefitJpy(position) - Math.round(heirBenefitJpy(position) * rate);
  };
  return taxableValue;
}

/** 受贈者・贈与年・課税方式ごとの、分割対象外の贈与参考行。 */
export type GiftTaxReference = { key: string; familyMemberId: number; regime: GiftAsset["regime"]; year: number; additionJpy: number; registeredGiftTaxJpy: number | null; taxJpy: number | null };

/**
 * 控除・2割加算前の基準税額を、保有明細と贈与へ同じ率で参考按分する。
 * 保険・退職金は非課税枠控除後の死亡給付金、負債は負の金額を基準にする。
 * 個別の納付税額とは区別し、手入力時は想定相続税を用いる。
 */
function taxBurdenLedger(snapshot: Snapshot, legalHeirNames: ReadonlySet<string>, familyMembers: BenefitMember[]) {
  const giftData = giftAdjustmentsOf(snapshot.giftAdjustments);
  const groups = new Map<string, GiftTaxReference>();
  for (const gift of giftData.assets) {
    const year = Number(gift.giftDate.slice(0, 4));
    const key = `${gift.familyMemberId}-${year}-${gift.regime}`;
    if (!groups.has(key)) groups.set(key, { key, familyMemberId: gift.familyMemberId, regime: gift.regime, year, additionJpy: 0, registeredGiftTaxJpy: null, taxJpy: null });
    groups.get(key)!.additionJpy += gift.additionJpy;
  }
  for (const tax of giftData.taxes) {
    const row = groups.get(`${tax.familyMemberId}-${tax.year}-${tax.regime}`)!;
    row.registeredGiftTaxJpy = (row.registeredGiftTaxJpy ?? 0) + tax.taxCreditJpy;
  }
  const memberOrder = new Map(familyMembers.map((member,index) => [member.id,index]));
  const gifts = [...groups.values()].sort((a,b) => (memberOrder.get(a.familyMemberId) ?? Number.MAX_SAFE_INTEGER) - (memberOrder.get(b.familyMemberId) ?? Number.MAX_SAFE_INTEGER) || a.familyMemberId - b.familyMemberId || b.year - a.year || a.regime.localeCompare(b.regime));
  const calculation = snapshot.inheritanceTaxCalculation;
  const registeredGiftAddition = gifts.reduce((sum,row) => sum + row.additionJpy, 0);
  const giftAddition = calculation?.giftAdditionJpy ?? (calculation ? 0 : registeredGiftAddition);
  const signature = calculation?.source?.giftAdjustmentsSignature;
  const staleGifts = Boolean(calculation && (signature !== undefined ? signature !== JSON.stringify(giftData) : giftAddition !== registeredGiftAddition));
  const taxable = buildPositionTaxableValue(snapshot, legalHeirNames, familyMembers);
  const bases = snapshot.positions.filter(position => position.side === "ASSET" || position.includedInNetWorth).map(position => ({
    key: `position-${position.id}`,
    basis: (position.side === "ASSET" ? 1 : -1) * (taxable(position) ?? position.valueJpy),
  }));
  const entries = [...bases, ...gifts.map(row => ({key:`gift-${row.key}`,basis:row.additionJpy}))];
  const netEstate = entries.reduce((sum,row) => sum + row.basis, 0);
  const total = calculation?.totalTaxBeforeDeductionsJpy ?? snapshot.estimatedInheritanceTax;
  const taxes = new Map<string, number>();
  if (!staleGifts && netEstate > 0 && total > 0) {
    const exact = entries.map((row,index) => ({...row,index,raw:row.basis * total / netEstate}));
    // 負債も含め符号付きで切り下げ、端数の大きい順に1円ずつ戻す。
    // 全明細＋贈与の差引が、必ず控除・加算前の基準税額と一致する。
    exact.forEach(row => taxes.set(row.key, Math.floor(row.raw)));
    const remainder = Math.round(total - [...taxes.values()].reduce((sum,value) => sum + value,0));
    const ranked = exact.filter(row => row.basis !== 0).sort((a,b) => (b.raw-Math.floor(b.raw)) - (a.raw-Math.floor(a.raw)) || a.index-b.index);
    for (let index=0; index<remainder; index+=1) {
      const key = ranked[index % ranked.length].key;
      taxes.set(key, taxes.get(key)!+1);
    }
    gifts.forEach(row => { row.taxJpy = taxes.get(`gift-${row.key}`) ?? null; });
  }
  return {gifts,taxes};
}

export function buildPositionTaxBurden(snapshot: Snapshot, legalHeirNames: ReadonlySet<string>, familyMembers: BenefitMember[] = []) {
  const {taxes} = taxBurdenLedger(snapshot,legalHeirNames,familyMembers);
  return (position: Position) => taxes.get(`position-${position.id}`) ?? null;
}

export function buildGiftTaxReferenceRows(snapshot: Snapshot, legalHeirNames: ReadonlySet<string>, familyMembers: BenefitMember[] = []) {
  return taxBurdenLedger(snapshot,legalHeirNames,familyMembers).gifts;
}
