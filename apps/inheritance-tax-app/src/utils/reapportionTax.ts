import type {
  HeirComposition,
  SpouseAcquisitionMode,
  HeirTaxBreakdown,
  DetailedTaxCalculationResult,
  SpouseDeductionDetail,
} from '../types';
import { SHARE_RATIOS, SPOUSE_DEDUCTION_LIMIT } from '../constants';
import { getHeirInfo } from './heirUtils';

/**
 * 相続税の按分を再計算する共通ユーティリティ。
 *
 * Insurance（受取人帰属モデル）と Gift（受贈者帰属モデル）で共通の
 * 按分ロジック（基本取得額計算 → 2割加算 → 配偶者控除 → 最終税額）を統合。
 *
 * @param taxResult 元の詳細税額計算結果
 * @param baseEstate 元の財産額
 * @param composition 相続人構成
 * @param spouseMode 配偶者取得割合モード
 * @param adjustAcquisitions 基本取得額計算後にモデル固有の調整を行うコールバック
 * @param getDenominator 按分計算の分母を返すコールバック
 */
export function reapportionTax(
  taxResult: DetailedTaxCalculationResult,
  baseEstate: number,
  composition: HeirComposition,
  spouseMode: SpouseAcquisitionMode,
  adjustAcquisitions: (breakdowns: HeirTaxBreakdown[]) => void,
  getDenominator: (breakdowns: HeirTaxBreakdown[]) => number,
  shouldApplySurcharge?: (breakdown: HeirTaxBreakdown) => boolean,
  calendarGiftCredit: (breakdown: HeirTaxBreakdown) => number = () => 0,
): DetailedTaxCalculationResult {
  const breakdowns = taxResult.heirBreakdowns.map(b => ({ ...b }));
  if (breakdowns.length === 0) return taxResult;

  const { rank } = getHeirInfo(composition);
  const hasSpouse = composition.hasSpouse;

  // 法定相続分の割合
  const ratios = hasSpouse && SHARE_RATIOS[rank]
    ? SHARE_RATIOS[rank]
    : hasSpouse ? { spouse: 1.0, others: 0 } : null;
  const spouseLegalRatio = ratios ? ratios.spouse : 0;

  const spouseIdx = breakdowns.findIndex(b => b.type === 'spouse');
  const otherIndices = breakdowns.map((_, i) => i).filter(i => i !== spouseIdx);

  // 1. 元の遺産ベースで各相続人の基本取得額を計算
  if (spouseIdx >= 0) {
    let spouseBase: number;
    if (spouseMode.mode === 'legal') {
      spouseBase = Math.floor(baseEstate * spouseLegalRatio);
    } else if (spouseMode.mode === 'limit160m') {
      spouseBase = Math.min(baseEstate, SPOUSE_DEDUCTION_LIMIT);
    } else {
      const customAmount = spouseMode.unit === 'percent'
        ? Math.floor(baseEstate * spouseMode.value / 100)
        : spouseMode.value;
      spouseBase = Math.min(customAmount, baseEstate);
    }
    breakdowns[spouseIdx].acquisitionAmount = spouseBase;

    const remaining = baseEstate - spouseBase;
    const othersLegalTotal = otherIndices.reduce((sum, idx) => sum + breakdowns[idx].legalShareRatio, 0);
    if (othersLegalTotal > 0) {
      for (const idx of otherIndices) {
        breakdowns[idx].acquisitionAmount = Math.floor(remaining * breakdowns[idx].legalShareRatio / othersLegalTotal);
      }
    }
  } else {
    const totalRatio = breakdowns.reduce((sum, b) => sum + b.legalShareRatio, 0);
    for (const b of breakdowns) {
      b.acquisitionAmount = totalRatio > 0
        ? Math.floor(baseEstate * b.legalShareRatio / totalRatio)
        : Math.floor(baseEstate / breakdowns.length);
    }
  }

  // 2. モデル固有の取得額調整（保険料控除+課税保険金 or 贈与額控除）
  adjustAcquisitions(breakdowns);

  // 3. 按分税額の再計算
  //    各人を切り捨てると合計が相続税の総額に満たず端数が出るため、不足分を
  //    小数部の大きい順（同点は取得額の多い順）に1万円ずつ配分して、合計を
  //    totalTax に一致させる（最大剰余法）。配分先は取得額が正の相続人のみ。
  const { totalTax } = taxResult;
  const denominator = getDenominator(breakdowns);
  if (denominator > 0) {
    const fracs = breakdowns.map(b => {
      const exact = totalTax * (b.acquisitionAmount / denominator);
      const floor = Math.floor(exact);
      b.proportionalTax = floor;
      return { b, frac: exact - floor };
    });
    let remainder = totalTax - breakdowns.reduce((s, b) => s + b.proportionalTax, 0);
    const order = fracs
      .filter(f => f.b.acquisitionAmount > 0)
      .sort((a, c) => (c.frac - a.frac) || (c.b.acquisitionAmount - a.b.acquisitionAmount));
    for (const f of order) {
      if (remainder <= 0) break;
      f.b.proportionalTax += 1;
      remainder -= 1;
    }
  } else {
    for (const b of breakdowns) b.proportionalTax = 0;
  }

  // 4. 2割加算（rank3）
  for (const b of breakdowns) {
    b.surchargeAmount = 0;
  }
  if (shouldApplySurcharge) {
    for (const b of breakdowns) {
      if (shouldApplySurcharge(b)) b.surchargeAmount = Math.floor(b.proportionalTax * 0.2);
    }
  } else if (rank === 3) {
    for (const idx of otherIndices) {
      breakdowns[idx].surchargeAmount = Math.floor(breakdowns[idx].proportionalTax * 0.2);
    }
  }

  // 5. 配偶者の税額軽減
  let spouseDeductionDetail: SpouseDeductionDetail | null = null;
  if (spouseIdx >= 0) {
    breakdowns[spouseIdx].spouseDeduction = 0;
    const spouse = breakdowns[spouseIdx];
    const legalShareOfEstate = Math.floor(denominator * spouseLegalRatio);
    const deductionLimit = Math.max(legalShareOfEstate, SPOUSE_DEDUCTION_LIMIT);
    const taxBeforeDeduction = Math.max(0, spouse.proportionalTax + spouse.surchargeAmount - calendarGiftCredit(spouse));

    let actualDeduction: number;
    if (spouse.acquisitionAmount <= deductionLimit) {
      actualDeduction = taxBeforeDeduction;
    } else {
      actualDeduction = Math.floor(totalTax * (deductionLimit / denominator));
      actualDeduction = Math.min(actualDeduction, taxBeforeDeduction);
    }

    spouse.spouseDeduction = actualDeduction;
    spouseDeductionDetail = {
      acquisitionAmount: spouse.acquisitionAmount,
      legalShareAmount: legalShareOfEstate,
      limit160m: SPOUSE_DEDUCTION_LIMIT,
      deductionLimit,
      taxBeforeDeduction,
      actualDeduction,
    };
  }

  // 6. 最終税額
  for (const b of breakdowns) {
    b.finalTax = Math.max(0, b.proportionalTax + b.surchargeAmount - calendarGiftCredit(b) - b.spouseDeduction);
  }

  const totalFinalTax = breakdowns.reduce((sum, b) => sum + b.finalTax, 0);
  const effectiveTaxRate = denominator > 0 ? (taxResult.totalTax / denominator) * 100 : 0;

  return {
    ...taxResult,
    heirBreakdowns: breakdowns,
    spouseDeductionDetail,
    totalFinalTax,
    effectiveTaxRate,
  };
}
