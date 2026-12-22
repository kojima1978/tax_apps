import type {
  HeirComposition,
  SpouseAcquisitionMode,
  GiftRecipient,
  GiftRecipientResult,
  GiftScenarioResult,
  CashGiftSimulationResult,
  DetailedTaxCalculationResult,
  HeirTaxBreakdown,
} from '../types';
import { SPECIAL_GIFT_TAX_BRACKETS, GENERAL_GIFT_TAX_BRACKETS, GIFT_TAX_BASIC_EXEMPTION } from '../constants';
import { calculateDetailedInheritanceTax } from './taxCalculator';
import { getBeneficiaryOptions } from './heirUtils';
import { roundMan } from './formatters';

export type GiftBreakdownTotals = {
  ownGift: number;
  relatedGift: number;
  totalGift: number;
  ownGiftTax: number;
  relatedGiftTax: number;
  totalGiftTax: number;
  ownNetGift: number;
  relatedNetGift: number;
  totalNetGift: number;
};

function createEmptyGiftBreakdownTotals(): GiftBreakdownTotals {
  return {
    ownGift: 0,
    relatedGift: 0,
    totalGift: 0,
    ownGiftTax: 0,
    relatedGiftTax: 0,
    totalGiftTax: 0,
    ownNetGift: 0,
    relatedNetGift: 0,
    totalNetGift: 0,
  };
}

const YEN_PER_MAN = 10_000;

/**
 * 基礎控除後の課税価格（1年分・1人分）。申告と同じく1,000円未満を切り捨てる。
 * @param annualAmount 年間贈与額（万円）
 * @returns 課税価格（円）
 */
function getTaxableGiftYen(annualAmount: number): number {
  const taxableYen = Math.round((annualAmount - GIFT_TAX_BASIC_EXEMPTION) * YEN_PER_MAN);
  return Math.max(0, Math.floor(taxableYen / 1_000) * 1_000);
}

/**
 * 贈与税を計算（1年分・1人分）。申告と同じく税額の100円未満を切り捨てる。
 * 浮動小数の誤差で100円ずれないよう、円の整数で計算してから万円へ戻す。
 * @param annualAmount 年間贈与額（万円）
 * @param taxType 贈与税率区分（デフォルト: 特例）
 * @returns 贈与税額（万円。100円単位なので小数2桁まで）
 */
export function calculateGiftTaxPerYear(annualAmount: number, taxType: 'special' | 'general' = 'special'): number {
  const brackets = taxType === 'general' ? GENERAL_GIFT_TAX_BRACKETS : SPECIAL_GIFT_TAX_BRACKETS;
  const taxableYen = getTaxableGiftYen(annualAmount);
  if (taxableYen <= 0) return 0;
  const bracket = brackets.find(b => taxableYen <= b.threshold * YEN_PER_MAN) ?? brackets[brackets.length - 1];
  const taxYen = (taxableYen / 100) * bracket.rate - bracket.deduction * YEN_PER_MAN;
  return Math.floor(taxYen / 100) * 100 / YEN_PER_MAN;
}

/**
 * 受取人1人分の贈与結果を計算
 */
export function calculateRecipientResult(recipient: GiftRecipient): GiftRecipientResult {
  const taxableAmountPerYear = getTaxableGiftYen(recipient.annualAmount) / YEN_PER_MAN;
  const giftTaxPerYear = calculateGiftTaxPerYear(recipient.annualAmount, recipient.taxType);
  const totalGift = recipient.annualAmount * recipient.years;
  const totalGiftTax = roundMan(giftTaxPerYear * recipient.years);
  return {
    id: recipient.id,
    heirId: recipient.heirId,
    heirLabel: recipient.heirLabel,
    annualAmount: recipient.annualAmount,
    years: recipient.years,
    taxableAmountPerYear,
    giftTaxPerYear,
    totalGift,
    totalGiftTax,
    netGift: roundMan(totalGift - totalGiftTax),
    isHeir: recipient.isHeir,
    taxType: recipient.taxType,
    sourceHeirId: recipient.sourceHeirId,
    sourceHeirLabel: recipient.sourceHeirLabel,
  };
}

/** 配偶者は一般贈与、子・孫は特例贈与として扱う */
export function getGiftTaxTypeForHeirId(heirId: string): GiftRecipient['taxType'] {
  return heirId === 'spouse' ? 'general' : 'special';
}

/**
 * 贈与対象の相続人を取得する。
 * 配偶者は相続順位にかかわらず対象とし、子・孫は第1順位の場合のみ対象とする。
 */
export function getGiftRecipientOptions(
  composition: HeirComposition,
): { id: string; label: string }[] {
  const options = getBeneficiaryOptions(composition);
  return composition.selectedRank === 'rank1'
    ? options
    : options.filter(opt => opt.id === 'spouse');
}

function isOwnGiftForBreakdown(r: GiftRecipientResult, b: HeirTaxBreakdown): boolean {
  if (!r.isHeir) return false;
  return (!!b.heirId && r.heirId === b.heirId) || r.heirLabel === b.label;
}

function isSourcedGiftForBreakdown(r: GiftRecipientResult, b: HeirTaxBreakdown): boolean {
  if (r.isHeir) return false;
  return (!!b.heirId && r.sourceHeirId === b.heirId) || r.sourceHeirLabel === b.label;
}

export function getGiftBreakdownTotals(
  recipientResults: GiftRecipientResult[],
  breakdown: HeirTaxBreakdown | undefined,
): GiftBreakdownTotals {
  const totals = createEmptyGiftBreakdownTotals();
  if (!breakdown) return totals;

  for (const recipient of recipientResults) {
    if (isOwnGiftForBreakdown(recipient, breakdown)) {
      totals.ownGift += recipient.totalGift;
      totals.ownGiftTax += recipient.totalGiftTax;
      totals.ownNetGift += recipient.netGift;
    } else if (isSourcedGiftForBreakdown(recipient, breakdown)) {
      totals.relatedGift += recipient.totalGift;
      totals.relatedGiftTax += recipient.totalGiftTax;
      totals.relatedNetGift += recipient.netGift;
    }
  }

  totals.totalGift = totals.ownGift + totals.relatedGift;
  totals.totalGiftTax = totals.ownGiftTax + totals.relatedGiftTax;
  totals.totalNetGift = totals.ownNetGift + totals.relatedNetGift;
  return totals;
}

/**
 * 相続人別の税引後取得額を算出（贈与シミュレーション用）
 */
export function getGiftHeirNetProceeds(
  scenario: GiftScenarioResult,
  heirIndex: number,
  recipientResults: GiftRecipientResult[],
): number {
  const taxBreakdown = scenario.taxResult.heirBreakdowns[heirIndex];
  if (!taxBreakdown) return 0;
  const giftTotals = getGiftBreakdownTotals(recipientResults, taxBreakdown);
  return taxBreakdown.acquisitionAmount - taxBreakdown.finalTax + giftTotals.ownNetGift;
}

function assignFinalTaxByAcquisition(
  breakdowns: HeirTaxBreakdown[],
  indices: number[],
  taxPool: number,
) {
  const denominator = indices.reduce((s, idx) => s + breakdowns[idx].acquisitionAmount, 0);
  let assigned = 0;

  indices.forEach((idx, order) => {
    const isLast = order === indices.length - 1;
    const finalTax = denominator > 0
      ? (isLast ? taxPool - assigned : Math.floor(taxPool * (breakdowns[idx].acquisitionAmount / denominator)))
      : 0;
    breakdowns[idx].proportionalTax = finalTax;
    breakdowns[idx].surchargeAmount = 0;
    breakdowns[idx].spouseDeduction = 0;
    breakdowns[idx].finalTax = finalTax;
    assigned += finalTax;
  });
}

/** 受贈者帰属モデルで税の按分を再計算 */
function reapportionForGiftModel(
  taxResult: DetailedTaxCalculationResult,
  currentBreakdowns: HeirTaxBreakdown[],
  recipientResults: GiftRecipientResult[],
): DetailedTaxCalculationResult {
  const breakdowns = taxResult.heirBreakdowns.map((b, i) => ({
    ...b,
    acquisitionAmount: currentBreakdowns[i]?.acquisitionAmount ?? b.acquisitionAmount,
  }));

  for (const b of breakdowns) {
    const giftTotals = getGiftBreakdownTotals(recipientResults, b);
    b.acquisitionAmount = Math.max(0, b.acquisitionAmount - giftTotals.totalGift);
  }

  const spouseIdx = breakdowns.findIndex(b => b.type === 'spouse');
  const nonSpouseIndices = breakdowns.map((_, i) => i).filter(i => i !== spouseIdx);
  const spouseTax = spouseIdx >= 0 ? taxResult.heirBreakdowns[spouseIdx]?.finalTax ?? 0 : 0;
  const distributableTax = Math.max(0, taxResult.totalFinalTax - spouseTax);

  for (const b of breakdowns) {
    b.proportionalTax = 0;
    b.surchargeAmount = 0;
    b.spouseDeduction = 0;
    b.finalTax = 0;
  }

  if (spouseIdx >= 0) {
    breakdowns[spouseIdx].finalTax = spouseTax;
    assignFinalTaxByAcquisition(breakdowns, nonSpouseIndices, distributableTax);
  } else {
    assignFinalTaxByAcquisition(breakdowns, breakdowns.map((_, i) => i), taxResult.totalFinalTax);
  }

  return {
    ...taxResult,
    heirBreakdowns: breakdowns,
    totalFinalTax: breakdowns.reduce((s, b) => s + b.finalTax, 0),
  };
}

/**
 * 現金贈与シミュレーション
 *
 * 現状（贈与なし）と提案（贈与あり）の2シナリオを比較し、
 * 相続税・贈与税の合計と財産額の増減を算出する。
 */
export function calculateCashGiftSimulation(
  estateValue: number,
  composition: HeirComposition,
  recipients: GiftRecipient[],
  spouseMode: SpouseAcquisitionMode,
): CashGiftSimulationResult {
  const recipientResults = recipients.map(calculateRecipientResult);
  const totalGifts = recipientResults.reduce((s, r) => s + r.totalGift, 0);
  const totalGiftTax = roundMan(recipientResults.reduce((s, r) => s + r.totalGiftTax, 0));

  // 現状: 贈与なし
  const currentTax = calculateDetailedInheritanceTax(estateValue, composition, spouseMode);
  const current: GiftScenarioResult = {
    label: '現状',
    estateValue,
    taxResult: currentTax,
    totalNetProceeds: estateValue - currentTax.totalFinalTax,
  };

  // 提案: 贈与あり → 遺産が減少
  const reducedEstate = Math.max(0, estateValue - totalGifts);
  const baseTaxResult = calculateDetailedInheritanceTax(reducedEstate, composition, spouseMode);
  // 受贈者帰属モデル: 贈与額を受贈者の取得額から直接控除して按分を再計算
  const proposedTax = reapportionForGiftModel(
    baseTaxResult, currentTax.heirBreakdowns, recipientResults,
  );
  const proposed: GiftScenarioResult = {
    label: '提案',
    estateValue: reducedEstate,
    taxResult: proposedTax,
    totalNetProceeds: roundMan(estateValue - proposedTax.totalFinalTax - totalGiftTax),
  };

  const inheritanceTaxSaving = currentTax.totalFinalTax - proposedTax.totalFinalTax;
  const netProceedsDiff = roundMan(proposed.totalNetProceeds - current.totalNetProceeds);

  // 相続分を超えた贈与が発生している相続人を検出
  const overAllocatedHeirs = currentTax.heirBreakdowns
    .filter(b => getGiftBreakdownTotals(recipientResults, b).totalGift > b.acquisitionAmount)
    .map(b => b.label);

  return {
    current,
    proposed,
    recipientResults,
    totalGifts,
    totalGiftTax,
    inheritanceTaxSaving,
    netProceedsDiff,
    baseEstate: estateValue,
    overAllocatedHeirs,
  };
}

/**
 * 受取人ごとに最適な年間贈与額を算出する（座標降下法）
 *
 * 同じ贈与年数の受取人は同一の年間贈与額を割り当てる（年数でグループ化）。
 * 2フェーズ探索（粗い100万円刻み → 精密10万円刻み）× 座標降下法で収束させる。
 */
export function optimizeGiftAmounts(
  estateValue: number,
  composition: HeirComposition,
  recipients: GiftRecipient[],
  spouseMode: SpouseAcquisitionMode,
): GiftRecipient[] {
  if (recipients.length === 0 || estateValue <= 0) return recipients;

  const optimized = recipients.map(r => ({ ...r }));
  const COARSE = 100;
  const FINE = 10;
  const PER_PERSON_CAP = 5000;

  // 年数でグループ化（同じ年数の受取人は同じ贈与額にする）
  const yearGroups = new Map<number, number[]>();
  for (let i = 0; i < optimized.length; i++) {
    const { years } = optimized[i];
    if (years <= 0) continue;
    const group = yearGroups.get(years);
    if (group) group.push(i);
    else yearGroups.set(years, [i]);
  }

  for (let iter = 0; iter < 3; iter++) {
    let changed = false;

    for (const [years, indices] of yearGroups) {
      const indexSet = new Set(indices);
      const groupSize = indices.length;

      const otherTotal = optimized
        .filter((_, j) => !indexSet.has(j))
        .reduce((s, r) => s + r.annualAmount * r.years, 0);

      const maxAmount = Math.min(
        Math.floor(Math.max(0, estateValue - otherTotal) / (groupSize * years)),
        PER_PERSON_CAP,
      );

      // Phase 1: 粗い探索（100万円刻み）
      let coarseBest = 0;
      let coarseBestNet = -Infinity;
      for (let a = 0; a <= maxAmount; a += COARSE) {
        const test = optimized.map((r, j) => indexSet.has(j) ? { ...r, annualAmount: a } : r);
        const net = calculateCashGiftSimulation(estateValue, composition, test, spouseMode).proposed.totalNetProceeds;
        if (net > coarseBestNet) { coarseBestNet = net; coarseBest = a; }
      }

      // Phase 2: 精密探索（10万円刻み、粗いピーク ±100万）
      const fineStart = Math.max(0, coarseBest - COARSE);
      const fineEnd = Math.min(maxAmount, coarseBest + COARSE);
      let bestAmount = coarseBest;
      let bestNet = coarseBestNet;
      for (let a = fineStart; a <= fineEnd; a += FINE) {
        const test = optimized.map((r, j) => indexSet.has(j) ? { ...r, annualAmount: a } : r);
        const net = calculateCashGiftSimulation(estateValue, composition, test, spouseMode).proposed.totalNetProceeds;
        if (net > bestNet) { bestNet = net; bestAmount = a; }
      }

      for (const idx of indices) {
        if (bestAmount !== optimized[idx].annualAmount) {
          optimized[idx].annualAmount = bestAmount;
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  return optimized;
}
