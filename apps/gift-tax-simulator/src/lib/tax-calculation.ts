import { floorTo } from './utils';

export type TaxRate = {
    limit: number;
    rate: number;
    deduction: number;
};

export type GiftType = 'general' | 'special';

export const GIFT_TYPE_OPTIONS: { value: GiftType; label: string; description: string }[] = [
    { value: 'special', label: '特例贈与', description: '父母・祖父母から18歳以上の子・孫へ' },
    { value: 'general', label: '一般贈与', description: '夫婦間・兄弟間・未成年の子へなど' },
];

export type CalculationDetail = {
    giftAmount: number;
    basicDeduction: number;
    taxableAmount: number;
    rate: number;
    deduction: number;
    tax: number;
    bracketIndex: number;
};

export type CalculationResult = {
    name: string;
    div: number;
    oneTimeAmount: number;
    oneTimeTax: number;
    totalTax: number;
    effectiveRate: number;
    detail: CalculationDetail;
};

// 基礎控除 110万円
export const BASIC_DEDUCTION = 1_100_000;

// 一般贈与税率表（国税庁の速算表に基づく）
export const GENERAL_RATES: TaxRate[] = [
    { limit: 2_000_000, rate: 0.10, deduction: 0 },
    { limit: 3_000_000, rate: 0.15, deduction: 100_000 },
    { limit: 4_000_000, rate: 0.20, deduction: 250_000 },
    { limit: 6_000_000, rate: 0.30, deduction: 650_000 },
    { limit: 10_000_000, rate: 0.40, deduction: 1_250_000 },
    { limit: 15_000_000, rate: 0.45, deduction: 1_750_000 },
    { limit: 30_000_000, rate: 0.50, deduction: 2_500_000 },
    { limit: Infinity, rate: 0.55, deduction: 4_000_000 },
];

// 特例贈与税率表（国税庁の速算表に基づく）
export const SPECIAL_RATES: TaxRate[] = [
    { limit: 2_000_000, rate: 0.10, deduction: 0 },
    { limit: 4_000_000, rate: 0.15, deduction: 100_000 },
    { limit: 6_000_000, rate: 0.20, deduction: 300_000 },
    { limit: 10_000_000, rate: 0.30, deduction: 900_000 },
    { limit: 15_000_000, rate: 0.40, deduction: 1_900_000 },
    { limit: 30_000_000, rate: 0.45, deduction: 2_650_000 },
    { limit: 45_000_000, rate: 0.50, deduction: 4_150_000 },
    { limit: Infinity, rate: 0.55, deduction: 6_400_000 },
];

// 分割パターン
export const PATTERNS = [
    { name: '一括贈与', div: 1 },
    { name: '2年分割', div: 2 },
    { name: '4年分割', div: 4 },
] as const;

// パターン別カラー（濃緑→緑→明緑）
export const PATTERN_COLORS = ['#166534', '#16a34a', '#4ade80'] as const;

/**
 * 1回（＝1年分の申告）あたりの計算詳細を取得。
 * 端数は申告書と同じく、課税価格の1,000円未満と税額の100円未満を切り捨てる。
 */
export const calcTaxDetail = (amount: number, type: GiftType): CalculationDetail => {
    const taxable = floorTo(amount - BASIC_DEDUCTION, 1000);
    if (taxable <= 0) {
        return {
            giftAmount: amount,
            basicDeduction: BASIC_DEDUCTION,
            taxableAmount: 0,
            rate: 0,
            deduction: 0,
            tax: 0,
            bracketIndex: -1,
        };
    }

    const rates = type === 'special' ? SPECIAL_RATES : GENERAL_RATES;
    const bracketIndex = rates.findIndex((r) => taxable <= r.limit);
    const bracket = rates[bracketIndex]; // 末尾が Infinity なので必ずヒット

    // 率は百分率の整数にして掛ける（小数のまま掛けると誤差で100円落ちることがある）
    const tax = floorTo((taxable / 100) * Math.round(bracket.rate * 100) - bracket.deduction, 100);

    return {
        giftAmount: amount,
        basicDeduction: BASIC_DEDUCTION,
        taxableAmount: taxable,
        rate: bracket.rate,
        deduction: bracket.deduction,
        tax,
        bracketIndex,
    };
};

/**
 * 1回あたりの税額を計算
 */
export const calcTaxOneTime = (amount: number, type: GiftType): number => {
    return calcTaxDetail(amount, type).tax;
};

/**
 * 最も税額が低い案の位置（同額なら先に出る＝分割の少ない方）。
 * 先頭（分割しない案）がすでに0円なら、分割で得をする案は無いので -1。
 */
export const findOptimalIndex = (rows: { totalTax: number }[]): number => {
    if (!rows.length || rows[0].totalTax === 0) return -1;
    return rows.reduce((best, row, index) => (row.totalTax < rows[best].totalTax ? index : best), 0);
};

export type YearComparisonResult = {
    years: number;
    oneTimeAmount: number;
    oneTimeTax: number;
    totalTax: number;
    effectiveRate: number;
    taxFree: boolean;
    optimal: boolean;
};

const MAX_YEARS = 10;

/**
 * 分割年数ごとの税額を一覧で取得（1〜10年）
 */
export const calculateYearComparison = (amount: number, type: GiftType): YearComparisonResult[] => {
    const rows: YearComparisonResult[] = [];

    for (let years = 1; years <= MAX_YEARS; years++) {
        const oneTimeAmount = Math.floor(amount / years);
        const oneTimeTax = calcTaxOneTime(oneTimeAmount, type);
        const totalTax = oneTimeTax * years;
        rows.push({
            years,
            oneTimeAmount,
            oneTimeTax,
            totalTax,
            effectiveRate: amount > 0 ? totalTax / amount : 0,
            taxFree: oneTimeTax === 0,
            optimal: false,
        });
    }

    const optimalIndex = findOptimalIndex(rows);
    return rows.map((row, index) => ({ ...row, optimal: index === optimalIndex }));
};

/**
 * 全パターンの計算結果を取得
 */
export const calculateAllPatterns = (amount: number, type: GiftType): CalculationResult[] => {
    return PATTERNS.map((pattern) => {
        const oneTimeAmount = Math.floor(amount / pattern.div);
        const detail = calcTaxDetail(oneTimeAmount, type);
        const totalTax = detail.tax * pattern.div;
        const effectiveRate = oneTimeAmount > 0 ? detail.tax / oneTimeAmount : 0;

        return {
            name: pattern.name,
            div: pattern.div,
            oneTimeAmount,
            oneTimeTax: detail.tax,
            totalTax,
            effectiveRate,
            detail,
        };
    });
};
