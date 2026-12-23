import { TABLE_CONFIG } from '../constants';
import type { HeirComposition, TaxCalculationResult } from '../types';
import { calculateInheritanceTax } from './taxCalculator';

/** 早見表の1行。2次相続は配偶者がいるときだけ（同じ遺産額で配偶者を除いた構成による独立計算）。 */
export interface TaxTableRow {
  primary: TaxCalculationResult;
  secondary: TaxCalculationResult | null;
}

/** 早見表の遺産額の列（万円）。from から to まで step 刻み。 */
export function taxTableValues(fromManYen: number, toManYen: number, stepManYen: number = TABLE_CONFIG.STEP): number[] {
  const values: number[] = [];
  for (let value = fromManYen; value <= toManYen; value += stepManYen) values.push(value);
  return values;
}

/**
 * 早見表の行。画面の早見表（/table）と、ほかのアプリへ早見表の一部を渡す API の両方がここだけを使う。
 * 別々に組むと、同じ条件なのに画面と他アプリの印刷で数字が食い違いうる。
 * registeredLegalHeirShares（配偶者以外の法定相続分）を渡すと、2次相続は配偶者を除いて合計1に直した割合で計算する。
 */
export function buildTaxTableRows(
  composition: HeirComposition,
  valuesManYen: readonly number[],
  registeredLegalHeirShares?: readonly number[],
): TaxTableRow[] {
  const noSpouseComposition: HeirComposition = { ...composition, hasSpouse: false };
  const sharesTotal = registeredLegalHeirShares?.reduce((sum, ratio) => sum + ratio, 0) ?? 1;
  const noSpouseShares = registeredLegalHeirShares?.map((ratio) => ratio / sharesTotal);
  return valuesManYen.map((value) => ({
    primary: calculateInheritanceTax(value, composition, registeredLegalHeirShares),
    secondary: composition.hasSpouse ? calculateInheritanceTax(value, noSpouseComposition, noSpouseShares) : null,
  }));
}
