import { parseIsoDate } from "./retirement-tax";

const NUMBER_FORMAT = new Intl.NumberFormat('ja-JP');

export function formatCurrency(num: number): string {
    return NUMBER_FORMAT.format(num);
}

export function formatYen(num: number): string {
    return `${NUMBER_FORMAT.format(num)}円`;
}

/**
 * 全角数字を半角に変換し、カンマを除去して数値文字列にする
 */
const normalizeNumberString = (val: string): string => {
    return val
        .replace(/[０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xFEE0))
        .replace(/,/g, "")
        .replace(/[^0-9]/g, "");
};

/**
 * 入力値をカンマ区切りにフォーマットする（フォーム入力用）
 */
export const formatInputValue = (val: string | number | null | undefined): string => {
    if (val === "" || val === null || val === undefined) return "";
    const str = normalizeNumberString(String(val));
    return str.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

/**
 * カンマ区切りフォーマット済み文字列を数値にパースする
 */
export const parseFormattedNumber = (val: string): number => {
    if (!val) return 0;
    const normalized = normalizeNumberString(val);
    const num = parseFloat(normalized);
    return isNaN(num) ? 0 : num;
};

/** 数字だけを取り出し、桁数を抑える（年数の欄） */
export const toDigits = (val: string, maxLength: number): string =>
    normalizeNumberString(val).slice(0, maxLength);

/** 小数の入力（倍率）。全角を半角へ直し、小数点は1つ・整数2桁・小数2桁まで */
export const formatDecimalInput = (val: string): string => {
    const [integer, ...rest] = val.replace(/[．。]/g, ".").split(".");
    const head = toDigits(integer, 2);
    return rest.length > 0 ? `${head || "0"}.${toDigits(rest.join(""), 2)}` : head;
};

const warekiFormat = (timeZone: string) =>
    new Intl.DateTimeFormat("ja-JP-u-ca-japanese", { dateStyle: "long", timeZone });

/** 「令和8年12月23日」（日本時間の暦日） */
export const formatWareki = (date: Date): string => warekiFormat("Asia/Tokyo").format(date);

/** "YYYY-MM-DD" を「令和8年12月23日」に。未入力・実在しない日は空文字 */
export const formatIsoDateWareki = (value: string): string => {
    const date = parseIsoDate(value);
    return date ? warekiFormat("UTC").format(date) : "";
};
