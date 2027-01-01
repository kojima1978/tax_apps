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

/** 取得金額のうち、1つの税率の段に入る部分。 */
export type ProgressiveTaxSlice = {
  /** INHERITANCE_TAX_BRACKETS の何段目か（0始まり）。段の色はこれで決める。 */
  level: number;
  fromJpy: number;
  /** この段に入った金額（段の幅ではなく、実際に入った分）。 */
  amountJpy: number;
  ratePercent: number;
  taxJpy: number;
};

/** 取得金額を下の段から順に分け、段ごとの税額を出す。税額の合計は速算表の結果と同じになる。 */
export function progressiveTaxSlices(amountJpy: number): ProgressiveTaxSlice[] {
  return INHERITANCE_TAX_BRACKETS.flatMap((bracket, level) => {
    const fromJpy = level === 0 ? 0 : INHERITANCE_TAX_BRACKETS[level - 1].upToJpy;
    const inBracket = Math.min(amountJpy, bracket.upToJpy) - fromJpy;
    return inBracket > 0
      ? [{ level, fromJpy, amountJpy: inBracket, ratePercent: bracket.ratePercent, taxJpy: Math.round(inBracket * bracket.ratePercent / 100) }]
      : [];
  });
}

/** この人数までは相続人1人に棒1本。超えたら取得金額が同じ人を1本にまとめる（A4 横1枚・1024px の画面に収めるため）。 */
export const PROGRESSIVE_TAX_MAX_COLUMNS = 5;

export type ProgressiveTaxColumn = {
  label: string;
  named: boolean;
  /** この棒が表す人数。2人以上なら金額は1人あたり。 */
  people: number;
  share: string;
  legalShareAmountJpy: number;
  slices: ProgressiveTaxSlice[];
  taxJpy: number;
};

/** 超過累進税率の縦グラフの棒。相続税の総額の計算に出てくる相続人（法定相続分のある人）だけを並べる。 */
export function progressiveTaxColumns(calculation: Pick<InheritanceTaxCalculation, "heirs">): ProgressiveTaxColumn[] {
  const columns = legalShareTaxRows(calculation).map((row): ProgressiveTaxColumn => ({
    label: row.label,
    named: row.named,
    people: 1,
    share: row.share,
    legalShareAmountJpy: row.legalShareAmountJpy,
    slices: progressiveTaxSlices(row.legalShareAmountJpy),
    taxJpy: row.taxJpy,
  }));
  if (columns.length <= PROGRESSIVE_TAX_MAX_COLUMNS) return columns;
  const groups = new Map<string, ProgressiveTaxColumn>();
  for (const column of columns) {
    const key = `${column.share}:${column.legalShareAmountJpy}:${column.taxJpy}`;
    const group = groups.get(key);
    if (group) group.people += 1;
    else groups.set(key, column);
  }
  return [...groups.values()];
}

/**
 * 棒の横に置く説明の縦位置（下端からの px）。段の中央を基本に、狭い段では重ならないよう間を空ける。
 * 下から順に押し上げ、上にはみ出した分は上から押し下げる。
 */
export function spreadLabels(centers: number[], minGap: number, height: number): number[] {
  const placed = [...centers];
  for (let index = 0; index < placed.length; index += 1) {
    placed[index] = Math.max(placed[index], index === 0 ? minGap / 2 : placed[index - 1] + minGap);
  }
  for (let index = placed.length - 1; index >= 0; index -= 1) {
    placed[index] = Math.min(placed[index], index === placed.length - 1 ? height - minGap / 2 : placed[index + 1] - minGap);
  }
  return placed;
}
