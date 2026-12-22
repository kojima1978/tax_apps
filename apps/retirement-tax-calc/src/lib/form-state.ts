import {
    calcServiceYears,
    OFFICER_PRESETS,
    PATTERN_COUNT,
    type CalcRetirementTaxParams,
    type RetirementType,
} from "./retirement-tax";
import { DEFAULT_YEAR } from "./tax-rates";
import { parseFormattedNumber } from "./utils";

export type ServiceYearsMode = "direct" | "date";

/** 入力欄の状態（金額・年数・倍率は打ったままの文字列で持つ） */
export type FormState = {
    amounts: string[];
    /** 役員退職金の限度額を出すか */
    isOfficer: boolean;
    monthlyComp: string;
    multiplier: string;
    /** 選んでいる役職（倍率を手で直したら空） */
    preset: string;
    yearsMode: ServiceYearsMode;
    directYears: string;
    startDate: string;
    endDate: string;
    retirementType: RetirementType;
    isDisability: boolean;
    taxYear: string;
};

export const INITIAL_FORM: FormState = {
    amounts: Array<string>(PATTERN_COUNT).fill(""),
    isOfficer: false,
    monthlyComp: "",
    multiplier: OFFICER_PRESETS[0].multiplier.toFixed(1),
    preset: OFFICER_PRESETS[0].label,
    yearsMode: "direct",
    directYears: "",
    startDate: "",
    endDate: "",
    retirementType: "general",
    isDisability: false,
    taxYear: DEFAULT_YEAR,
};

/** 勤続年数の上限。日付の年を打ち間違えたとき（0202年など）に桁違いの年数で計算しない */
const MAX_SERVICE_YEARS = 99;

/** 計算に使う勤続年数。まだ決まらない・入力が正しくないときは 0 */
export const resolveServiceYears = (form: FormState): number => {
    const years = form.yearsMode === "direct"
        ? parseFormattedNumber(form.directYears)
        : calcServiceYears(form.startDate, form.endDate);
    return years <= MAX_SERVICE_YEARS ? years : 0;
};

export type FormErrors = { amounts?: string; years?: string };

/** 日付が2つとも入っているのに年数にならないときの理由（入力の途中でも出してよいもの） */
export const dateRangeError = (form: FormState): string | undefined => {
    if (form.yearsMode !== "date" || !form.startDate || !form.endDate) return undefined;
    if (resolveServiceYears(form) > 0) return undefined;
    return form.endDate < form.startDate
        ? "退職日が勤続開始日より前になっています"
        : "日付の年を確認してください（勤続年数が99年を超えています）";
};

/** 計算できない理由を欄ごとに返す（空なら計算できる） */
export const validateForm = (form: FormState): FormErrors => {
    const errors: FormErrors = {};
    if (!form.amounts.some((a) => parseFormattedNumber(a) > 0)) {
        errors.amounts = "退職金支給額を1つ以上入力してください";
    }
    if (resolveServiceYears(form) <= 0) {
        errors.years = form.yearsMode === "direct"
            ? "勤続年数を1年以上で入力してください"
            : dateRangeError(form) ?? "勤続開始日と退職日を入力してください";
    }
    return errors;
};

/** 計算の入力（金額の無い案は null）。税額に関わらない欄（役員の限度額など）は含めない */
export const buildCalcParams = (form: FormState): (CalcRetirementTaxParams | null)[] => {
    const serviceYears = resolveServiceYears(form);
    return form.amounts.map((text) => {
        const amount = parseFormattedNumber(text);
        if (amount <= 0) return null;
        return {
            amount,
            serviceYears,
            retirementType: form.retirementType,
            isDisability: form.isDisability,
            taxYear: form.taxYear,
        };
    });
};

/** 計算したときの入力と今の入力を比べるための控え。元の値へ戻せば同じ文字列になる */
export const calcSignature = (form: FormState): string => JSON.stringify(buildCalcParams(form));

/**
 * 区分と勤続年数の食い違いの注意（計算は止めない）。
 * 5年以下かどうかは役員等・短期の勤続年数で見るので、全体の勤続年数だけでは決められない。
 */
export const retirementTypeNotice = (form: FormState): string | undefined =>
    form.retirementType !== "general" && resolveServiceYears(form) > 5
        ? "この区分は勤続5年以下の場合に使います。勤続年数が5年を超えているので、区分を確認してください。"
        : undefined;
