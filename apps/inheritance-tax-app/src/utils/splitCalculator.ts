import type {
  HeirComposition,
  HeirAcquisition,
  HeirType,
  SplitSimulationRow,
  SplitSimulationResult,
} from '../types';
import { SPOUSE_DEDUCTION_LIMIT } from '../constants';
import { getHeirInfo, getEffectiveHeirShares } from './heirUtils';
import { appliesInheritanceTaxSurcharge, getLegalShareRatios, calculateBasicDeduction, calculateLegalShareAmount, calculateTaxForShare } from './taxCore';

/**
 * 相続人構成から相続人ラベル一覧を生成
 */
export function buildHeirLabels(composition: HeirComposition): { label: string; type: HeirType }[] {
  const result: { label: string; type: HeirType }[] = [];

  if (composition.hasSpouse) {
    result.push({ label: '配偶者', type: 'spouse' });
  }

  const shares = getEffectiveHeirShares(composition);
  for (const share of shares) {
    result.push({ label: share.label, type: share.type });
  }

  return result;
}

/**
 * 法定相続分に基づく各相続人の取得額を計算
 */
export function calculateLegalAcquisitions(
  estateValue: number,
  composition: HeirComposition,
): number[] {
  const { rank } = getHeirInfo(composition);
  const { spouse: spouseRatio, others: othersRatio } = getLegalShareRatios(composition.hasSpouse, rank);
  const shares = getEffectiveHeirShares(composition);

  const result: number[] = [];
  if (composition.hasSpouse) {
    result.push(Math.floor(estateValue * spouseRatio));
  }
  for (const share of shares) {
    result.push(Math.floor(estateValue * othersRatio * share.ratio));
  }
  return result;
}

/**
 * 任意の取得額配分で各相続人の税額を計算
 *
 * 相続税の総額は法定相続分ベースで算出（固定）。
 * 取得額に応じて按分 → 2割加算 → 配偶者控除 → 最終税額を計算。
 */
export function calculateSplitTax(
  estateValue: number,
  composition: HeirComposition,
  acquisitions: number[],
): { totalTax: number; basicDeduction: number; taxableAmount: number; finalTaxes: number[] } {
  const { rank, totalHeirsCount } = getHeirInfo(composition);
  const basicDeduction = calculateBasicDeduction(totalHeirsCount);

  const taxableAmount = Math.max(0, estateValue - basicDeduction);

  if (taxableAmount === 0 || totalHeirsCount === 0) {
    return { totalTax: 0, basicDeduction, taxableAmount, finalTaxes: acquisitions.map(() => 0) };
  }

  // 法定相続分ベースで相続税の総額を算出
  const { spouse: spouseRatio, others: othersRatio } = getLegalShareRatios(composition.hasSpouse, rank);

  let totalTax = 0;
  if (spouseRatio > 0) {
    totalTax += calculateTaxForShare(calculateLegalShareAmount(taxableAmount, spouseRatio));
  }
  if (othersRatio > 0) {
    const shares = getEffectiveHeirShares(composition);
    for (const share of shares) {
      const shareAmount = calculateLegalShareAmount(taxableAmount, othersRatio * share.ratio);
      totalTax += calculateTaxForShare(shareAmount);
    }
  }

  // 按分税額の計算
  //   各人を切り捨てると合計が相続税の総額に満たず端数が出るため、不足分を
  //   小数部の大きい順（同点は取得額の多い順）に1万円ずつ配分して、合計を
  //   totalTax に一致させる（最大剰余法）。配分先は取得額が正の相続人のみ。
  const totalAcquisition = acquisitions.reduce((s, a) => s + a, 0);
  const denominator = totalAcquisition > 0 ? totalAcquisition : estateValue;

  const proportionalTaxes = acquisitions.map(() => 0);
  if (denominator > 0) {
    const fracs = acquisitions.map((a, i) => {
      const exact = totalTax * (a / denominator);
      proportionalTaxes[i] = Math.floor(exact);
      return { i, frac: Math.round((exact - proportionalTaxes[i]) * 1e9), acq: a };
    });
    let remainder = totalTax - proportionalTaxes.reduce((s, t) => s + t, 0);
    for (const f of fracs.filter(f => f.acq > 0).sort((x, y) => (y.frac - x.frac) || (y.acq - x.acq))) {
      if (remainder <= 0) break;
      proportionalTaxes[f.i] += 1;
      remainder -= 1;
    }
  }

  // 2割加算
  const heirLabels = buildHeirLabels(composition);
  const surcharges = acquisitions.map((_, index) => {
    const heir = heirLabels[index];
    return heir && appliesInheritanceTaxSurcharge(heir.type) ? Math.floor(proportionalTaxes[index] * 0.2) : 0;
  });

  // 配偶者控除
  const spouseDeductions = acquisitions.map(() => 0);
  if (composition.hasSpouse) {
    const spouseIdx = heirLabels.findIndex(h => h.type === 'spouse');
    if (spouseIdx >= 0) {
      const spouseAcq = acquisitions[spouseIdx];
      const legalShareOfEstate = Math.floor(estateValue * spouseRatio);
      const deductionLimit = Math.max(legalShareOfEstate, SPOUSE_DEDUCTION_LIMIT);
      const taxBeforeDeduction = proportionalTaxes[spouseIdx] + surcharges[spouseIdx];

      if (spouseAcq <= deductionLimit) {
        spouseDeductions[spouseIdx] = taxBeforeDeduction;
      } else {
        const calc = Math.floor(totalTax * (deductionLimit / denominator));
        spouseDeductions[spouseIdx] = Math.min(calc, taxBeforeDeduction);
      }
    }
  }

  // 最終税額
  const finalTaxes = acquisitions.map((_, i) =>
    Math.max(0, proportionalTaxes[i] + surcharges[i] - spouseDeductions[i])
  );

  return { totalTax, basicDeduction, taxableAmount, finalTaxes };
}

/**
 * シミュレーション表を生成
 *
 * 各相続人の基準取得額と増減額/行を元に、上下 rowCount 行のシナリオを生成。
 * 自動調整対象の相続人は、他の増減分を吸収して合計 = 遺産総額を維持。
 * 取得額がマイナスになる行は除外。
 */
export function generateSplitSimulation(
  estateValue: number,
  composition: HeirComposition,
  heirAcquisitions: HeirAcquisition[],
  rowCount: number,
): SplitSimulationResult {
  const { totalTax, basicDeduction, taxableAmount } = calculateSplitTax(
    estateValue,
    composition,
    heirAcquisitions.map(h => h.amount),
  );

  const heirLabels = heirAcquisitions.map(h => h.label);
  const rows: SplitSimulationRow[] = [];

  for (let n = rowCount; n >= -rowCount; n--) {
    const acquisitions = heirAcquisitions.map(h => {
      if (h.isAutoAdjust) return 0; // 後で計算
      return h.amount + h.step * n;
    });

    // 自動調整対象の取得額 = 遺産総額 - 他の合計
    const autoIdx = heirAcquisitions.findIndex(h => h.isAutoAdjust);
    if (autoIdx >= 0) {
      const othersTotal = acquisitions.reduce((s, a, i) => i === autoIdx ? s : s + a, 0);
      acquisitions[autoIdx] = estateValue - othersTotal;
    }

    // 誰かの取得額がマイナスなら除外
    if (acquisitions.some(a => a < 0)) continue;

    const { finalTaxes } = calculateSplitTax(estateValue, composition, acquisitions);

    rows.push({
      rowIndex: n,
      acquisitions,
      finalTaxes,
      totalFinalTax: finalTaxes.reduce((s, t) => s + t, 0),
      isBase: n === 0,
    });
  }

  // 法定相続分による分割行
  const legalAcquisitions = calculateLegalAcquisitions(estateValue, composition);
  const { finalTaxes: legalTaxes } = calculateSplitTax(estateValue, composition, legalAcquisitions);
  const legalRow: SplitSimulationRow = {
    rowIndex: 0,
    acquisitions: legalAcquisitions,
    finalTaxes: legalTaxes,
    totalFinalTax: legalTaxes.reduce((s, t) => s + t, 0),
    isBase: false,
  };

  return {
    estateValue,
    basicDeduction,
    taxableAmount,
    totalTax,
    heirLabels,
    legalRow,
    rows,
  };
}
