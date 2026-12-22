import { TAX_RATES, type TaxRateYear } from "./tax-rates";

/** 退職区分 */
export type RetirementType = "general" | "officer" | "short_term";

/** 退職区分一覧 */
export const RETIREMENT_TYPES: RetirementType[] = ["general", "officer", "short_term"];

/** 退職区分ラベル */
export const RETIREMENT_TYPE_LABELS: Record<RetirementType, string> = {
    general: "一般退職手当等",
    officer: "特定役員退職手当等（勤続5年以下）",
    short_term: "短期退職手当等（勤続5年以下）",
};

/** パターン数 */
export const PATTERN_COUNT = 3;

/** パターン比較ラベル */
export const PATTERN_LABELS = ["案①", "案②", "案③"] as const;

/** 功績倍率プリセット */
type OfficerPreset = {
    label: string;
    multiplier: number;
};

export const OFFICER_PRESETS: OfficerPreset[] = [
    { label: "社長", multiplier: 3.0 },
    { label: "専務取締役", multiplier: 2.5 },
    { label: "常務取締役", multiplier: 2.5 },
    { label: "取締役", multiplier: 2.0 },
    { label: "監査役", multiplier: 2.0 },
];

/** 計算結果 */
export type RetirementTaxResult = {
    /** 勤続年数 */
    serviceYears: number;
    /** 退職金支給額 */
    amount: number;
    /** 退職所得控除額 */
    deduction: number;
    /** 課税退職所得金額（1,000円未満切捨て） */
    taxableIncome: number;
    /** 所得税額（100円未満切捨て） */
    incomeTax: number;
    /** 復興特別所得税額（1円未満切捨て） */
    reconstructionTax: number;
    /** 防衛特別所得税額（1円未満切捨て。令和8年以前は 0） */
    defenseTax: number;
    /** 住民税額（100円未満切捨て） */
    residentTax: number;
    /** 住民税内訳: 市民税 */
    municipalTax: number;
    /** 住民税内訳: 県民税 */
    prefecturalTax: number;
    /** 税額合計 */
    totalTax: number;
    /** 手取額 */
    netAmount: number;
    /** 退職区分 */
    retirementType: RetirementType;
    /** 障害者退職 */
    isDisability: boolean;
    /** 適用税率年度 */
    taxYear: string;
};

/** 1日のミリ秒 */
const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" を UTC の日付として読む（実在しない日は null）。時刻帯で日がずれないようにする */
export const parseIsoDate = (value: string): Date | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

/**
 * 勤続年数を算出（1年未満切上げ）
 *
 * 勤続期間は勤続開始日から退職日までで、退職日も1日として数える。
 * 4月1日入社なら翌年3月31日の退職でちょうど1年、4月1日の退職は1年と1日なので2年。
 * 以前は退職日を数えておらず、応当日に退職すると1年少なく出ていた
 * （入社日と同じ日の退職も 0 年で、計算できない扱いになっていた）。
 */
export const calcServiceYears = (startDate: string, endDate: string): number => {
    const start = parseIsoDate(startDate);
    const end = parseIsoDate(endDate);
    if (!start || !end || end < start) return 0;

    // 退職日の翌日（ここを含まない期間にすると、応当日との比較だけで済む）
    const endExclusive = new Date(end.getTime() + DAY_MS);
    const anniversary = (years: number) =>
        new Date(Date.UTC(start.getUTCFullYear() + years, start.getUTCMonth(), start.getUTCDate()));

    let years = endExclusive.getUTCFullYear() - start.getUTCFullYear();
    if (anniversary(years) > endExclusive) years--;
    // 端数がある場合は切り上げ
    if (anniversary(years) < endExclusive) years++;

    return Math.max(years, 1);
};

/**
 * 退職所得控除額を算出
 */
const calcDeduction = (years: number, isDisability: boolean): number => {
    if (years <= 0) return 0;

    let deduction: number;
    if (years <= 20) {
        deduction = 400_000 * years;
        // 最低80万円
        deduction = Math.max(deduction, 800_000);
    } else {
        deduction = 8_000_000 + 700_000 * (years - 20);
    }

    if (isDisability) {
        deduction += 1_000_000;
    }

    return deduction;
};

/**
 * 課税退職所得金額を算出（1,000円未満切捨て）
 */
const calcTaxableIncome = (
    amount: number,
    deduction: number,
    type: RetirementType,
): number => {
    const diff = Math.max(amount - deduction, 0);

    let taxableIncome: number;

    switch (type) {
        case "general":
            // 一般: (支給額 - 控除額) × 1/2
            taxableIncome = diff / 2;
            break;
        case "officer":
            // 特定役員: (支給額 - 控除額) ※1/2なし
            taxableIncome = diff;
            break;
        case "short_term":
            // 短期: 300万円以下は1/2、超過部分は1/2なし
            if (diff <= 3_000_000) {
                taxableIncome = diff / 2;
            } else {
                taxableIncome = 1_500_000 + (amount - (3_000_000 + deduction));
            }
            break;
    }

    // 1,000円未満切捨て
    return Math.floor(taxableIncome / 1000) * 1000;
};

/**
 * 所得税額を算出（100円未満切捨て）
 */
const calcIncomeTax = (taxableIncome: number, rates: TaxRateYear): number => {
    if (taxableIncome <= 0) return 0;

    const bracket = rates.brackets.find((b) => taxableIncome <= b.limit);
    if (!bracket) return 0;

    const tax = taxableIncome * bracket.rate - bracket.deduction;
    // 100円未満切捨て
    return Math.floor(Math.max(tax, 0) / 100) * 100;
};

/**
 * 税額 × 率 の1円未満切捨て
 *
 * 率を小数のまま掛けると、0.011 のように2進数でわずかに小さく表される率では
 * ちょうど整数になるはずの積が 252.999… になり、1円少なく切り捨てる
 * （所得税額 23,000円の令和9年の復興特別所得税が 253円でなく 252円になっていた）。
 * 率を十万分率の整数に直し、整数同士で掛けてから割る。
 */
const floorByRate = (base: number, rate: number): number =>
    Math.floor((base * Math.round(rate * 100_000)) / 100_000);

/**
 * 復興特別所得税額を算出（1円未満切捨て）
 */
const calcReconstructionTax = (incomeTax: number, rates: TaxRateYear): number => {
    return floorByRate(incomeTax, rates.reconstructionTaxRate);
};

/**
 * 防衛特別所得税額を算出（1円未満切捨て。令和9年以後）
 *
 * 所得税額は100円単位なので 1% は必ず整数になり、復興分と別々に切り捨てても
 * 合計は「所得税額 × 2.1%」を一度に切り捨てた額と一致する。
 */
const calcDefenseTax = (incomeTax: number, rates: TaxRateYear): number => {
    return floorByRate(incomeTax, rates.defenseTaxRate);
};

/**
 * 住民税額を算出（100円未満切捨て）
 */
const calcResidentTax = (
    taxableIncome: number,
    rates: TaxRateYear,
): { total: number; municipal: number; prefectural: number } => {
    if (taxableIncome <= 0) return { total: 0, municipal: 0, prefectural: 0 };

    const municipal = Math.floor((taxableIncome * rates.municipalTaxRate) / 100) * 100;
    const prefectural = Math.floor((taxableIncome * rates.prefecturalTaxRate) / 100) * 100;

    return {
        total: municipal + prefectural,
        municipal,
        prefectural,
    };
};

/**
 * 役員退職金限度額を算出（1円未満切捨て）
 *
 * 倍率を小数のまま掛けると 70万円 × 2.3 × 30年 が 48,299,999.99999999 になり、
 * 「案①に反映」で小数点が落ちて 4,829,999,999,999,999円 が欄へ入っていた。
 * 倍率（小数2桁まで）を整数に直し、整数同士で掛けてから割る。
 */
export const calcOfficerLimit = (
    monthlyCompensation: number,
    multiplier: number,
    years: number,
): number => {
    return Math.floor((monthlyCompensation * Math.round(multiplier * 100) * years) / 100);
};

/** メイン計算関数のパラメータ */
export type CalcRetirementTaxParams = {
    amount: number;
    serviceYears: number;
    retirementType: RetirementType;
    isDisability: boolean;
    taxYear: string;
};

/**
 * 退職金税額一括計算（メイン関数）
 */
export const calcRetirementTax = (params: CalcRetirementTaxParams): RetirementTaxResult => {
    const { amount, serviceYears, retirementType, isDisability, taxYear } = params;
    const rates = TAX_RATES[taxYear];

    const deduction = calcDeduction(serviceYears, isDisability);
    const taxableIncome = calcTaxableIncome(amount, deduction, retirementType);
    const incomeTax = calcIncomeTax(taxableIncome, rates);
    const reconstructionTax = calcReconstructionTax(incomeTax, rates);
    const defenseTax = calcDefenseTax(incomeTax, rates);
    const resident = calcResidentTax(taxableIncome, rates);
    const totalTax = incomeTax + reconstructionTax + defenseTax + resident.total;

    return {
        serviceYears,
        amount,
        deduction,
        taxableIncome,
        incomeTax,
        reconstructionTax,
        defenseTax,
        residentTax: resident.total,
        municipalTax: resident.municipal,
        prefecturalTax: resident.prefectural,
        totalTax,
        netAmount: amount - totalTax,
        retirementType,
        isDisability,
        taxYear,
    };
};

/**
 * 実効税率を算出（表示用文字列）
 */
export const calcEffectiveTaxRate = (amount: number, totalTax: number): string => {
    return amount > 0 ? ((totalTax / amount) * 100).toFixed(2) : "0.00";
};
