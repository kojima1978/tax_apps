import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";

/**
 * 相続税の速算表（相続税法16条）。税額 ＝ 法定相続分に応ずる取得金額 × 税率 − 控除額。
 * 計算そのものは相続税シミュレーターの API が行い、ここは計算過程を見せるために
 * 各人の法定取得額がどの段に当たるかを引くだけに使う。
 */
export const INHERITANCE_TAX_BRACKETS = [
  { upToJpy: 10_000_000, ratePercent: 10, deductionJpy: 0 },
  { upToJpy: 30_000_000, ratePercent: 15, deductionJpy: 500_000 },
  { upToJpy: 50_000_000, ratePercent: 20, deductionJpy: 2_000_000 },
  { upToJpy: 100_000_000, ratePercent: 30, deductionJpy: 7_000_000 },
  { upToJpy: 200_000_000, ratePercent: 40, deductionJpy: 17_000_000 },
  { upToJpy: 300_000_000, ratePercent: 45, deductionJpy: 27_000_000 },
  { upToJpy: 600_000_000, ratePercent: 50, deductionJpy: 42_000_000 },
  { upToJpy: Number.POSITIVE_INFINITY, ratePercent: 55, deductionJpy: 72_000_000 },
] as const;

export type InheritanceTaxBracket = (typeof INHERITANCE_TAX_BRACKETS)[number];

/** 法定取得額が当たる速算表の段（境目の金額はその段に含める＝「以下」）。 */
export function inheritanceTaxBracket(amountJpy: number): InheritanceTaxBracket {
  return INHERITANCE_TAX_BRACKETS.find((bracket) => amountJpy <= bracket.upToJpy) ?? INHERITANCE_TAX_BRACKETS[INHERITANCE_TAX_BRACKETS.length - 1];
}

/** 法定相続分を分数で書く（0.25 → 1/4、1/6 → 1/6）。分数にならない値は％で返す。 */
export function legalShareFraction(ratio: number): string {
  if (ratio >= 1) return "1/1";
  for (let denominator = 2; denominator <= 240; denominator += 1) {
    const numerator = Math.round(ratio * denominator);
    if (numerator > 0 && Math.abs(ratio * denominator - numerator) < 1e-9) return `${numerator}/${denominator}`;
  }
  return `${(ratio * 100).toFixed(2)}%`;
}

export type LegalShareTaxRow = {
  label: string;
  /** 家族情報の人（氏名）なら true。印刷で敬称を付けるかどうかに使う。 */
  named: boolean;
  share: string;
  legalShareAmountJpy: number;
  ratePercent: number;
  deductionJpy: number;
  taxJpy: number;
};

/**
 * 「相続税の総額」の計算過程。法定相続分のある相続人ごとに、法定取得額・税率・控除額・税額を並べる。
 * 税額は API が計算した値をそのまま使い（合計は相続税の総額と一致する）、税率と控除額は
 * 法定取得額から速算表で引く。法定相続分の無い人（受遺者など）は総額の計算に出てこないので載せない。
 */
export function legalShareTaxRows(calculation: Pick<InheritanceTaxCalculation, "heirs">): LegalShareTaxRow[] {
  return calculation.heirs
    .filter((heir) => heir.legalShareRatio > 0)
    .map((heir) => {
      const bracket = inheritanceTaxBracket(heir.legalShareAmountJpy);
      return {
        label: heir.label,
        named: heir.id !== null,
        share: legalShareFraction(heir.legalShareRatio),
        legalShareAmountJpy: heir.legalShareAmountJpy,
        ratePercent: bracket.ratePercent,
        deductionJpy: bracket.deductionJpy,
        taxJpy: heir.taxOnLegalShareJpy,
      };
    });
}
