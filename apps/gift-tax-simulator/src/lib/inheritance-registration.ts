// 措法84条の2の2第2項（令和8年4月時点）、法務局「相続登記の登録免許税の免税措置」。
// 全国・100万円以下の制度が適用される令和4年4月以降のみを対象とする。
import { formatYen, parseFormattedNumber } from './utils';

export const INHERITANCE_REGISTRATION_MIN_DATE = '2022-04-01';
export const INHERITANCE_REGISTRATION_EXEMPTION_END = '2027-03-31';
export const INHERITANCE_LAND_MAX_VALUE = 10_000_000_000;
export const INHERITANCE_LAND_LIMIT = 1_000_000;

export function isSupportedInheritanceRegistrationDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < INHERITANCE_REGISTRATION_MIN_DATE) return false;
    const parsed = new Date(date + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export type InheritanceShare = { n: number; d: number };
export type InheritanceLandParcel = { valuation: number; share: InheritanceShare };
export type InheritanceParcelDraft = { valuation: string; numerator: string; denominator: string };
export const emptyInheritanceParcel = (): InheritanceParcelDraft => ({ valuation: '', numerator: '1', denominator: '1' });

export const parseInheritanceShare = (n: string, d: string): InheritanceShare => ({
    n: /^\d+$/.test(n) ? Number(n) : NaN,
    d: /^\d+$/.test(d) ? Number(d) : NaN,
});
export const validInheritanceShare = ({ n, d }: InheritanceShare) =>
    Number.isSafeInteger(n) && Number.isSafeInteger(d) && n >= 1 && n <= d;

export const parseInheritanceParcels = (drafts: InheritanceParcelDraft[]): InheritanceLandParcel[] =>
    drafts.map(row => ({
        valuation: parseFormattedNumber(row.valuation),
        share: parseInheritanceShare(row.numerator, row.denominator),
    }));

export function inheritanceParcelError(parcels: InheritanceLandParcel[]): string | null {
    if (!parcels.length) return '相続する土地を1筆以上入力してください。';
    for (const [index, parcel] of parcels.entries()) {
        if (!Number.isSafeInteger(parcel.valuation) || parcel.valuation < 1 || parcel.valuation > INHERITANCE_LAND_MAX_VALUE)
            return `土地${index + 1}筆目の全体評価額（1円～100億円）を入力してください。`;
        if (!validInheritanceShare(parcel.share))
            return `土地${index + 1}筆目の取得持分は正の整数（分子≦分母）で入力してください。`;
    }
    return null;
}

// 課税価格の端数処理は申請単位で行う。持分の掛け算・100万円判定も整数比で厳密に行う。
type Fraction = { n: bigint; d: bigint };
const zero: Fraction = { n: 0n, d: 1n };
const gcd = (a: bigint, b: bigint): bigint => b === 0n ? a : gcd(b, a % b);
function add(a: Fraction, b: Fraction): Fraction {
    const n = a.n * b.d + b.n * a.d, d = a.d * b.d;
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
}
function valueWithShare(valuation: number, share: InheritanceShare): Fraction {
    return { n: BigInt(valuation) * BigInt(share.n), d: BigInt(share.d) };
}
const floorBase = (value: Fraction) => value.n === 0n ? 0 : Math.max(1000, Number(value.n / (value.d * 1000n) * 1000n));
const taxFromBase = (base: number) => Math.max(1000, Math.floor(base / 1000 * 4 / 100) * 100);
const shareDisplay = (value: Fraction): string => formatYen(Number(value.n / value.d)) + (value.n % value.d ? '＋1円未満' : '');

export function calculateInheritanceRegistration(
    parcels: InheritanceLandParcel[], date: string,
    sameApplicationBuilding?: { valuation: number; share: InheritanceShare },
): { landTax: number; buildingTax?: number; landLines: string[]; buildingLines?: string[] } {
    if (!isSupportedInheritanceRegistrationDate(date)) throw new Error('相続する土地の登記予定日（2022年4月1日以降）を入力してください。');
    const error = inheritanceParcelError(parcels);
    if (error) throw new Error(error);

    const reliefAvailable = date <= INHERITANCE_REGISTRATION_EXEMPTION_END;
    const landLines = [`土地登記予定日: ${date}（個人の相続による移転、1申請）`];
    let taxable = zero;
    let taxableCount = 0;
    parcels.forEach((parcel, index) => {
        const value = valueWithShare(parcel.valuation, parcel.share);
        const exempt = reliefAvailable && value.n <= BigInt(INHERITANCE_LAND_LIMIT) * value.d;
        const share = parcel.share;
        landLines.push(`${index + 1}筆目: ${formatYen(parcel.valuation)} × ${share.n}/${share.d} = ${shareDisplay(value)} → ${exempt ? '免税' : '課税'}`);
        if (!exempt) {
            taxable = add(taxable, value);
            taxableCount++;
        }
    });
    if (reliefAvailable) landLines.push('措法84条の2の2第2項: 持分相当価額100万円以下の土地は免税');
    else landLines.push('免税期限（令和9年3月31日）後のため本則');

    const landBase = floorBase(taxable);
    if (!taxableCount) landLines.push('全筆免税: 土地の登録免許税 0円（最低税額なし）');
    if (sameApplicationBuilding) {
        const { valuation, share } = sameApplicationBuilding;
        if (!Number.isSafeInteger(valuation) || valuation <= 0 || valuation > INHERITANCE_LAND_MAX_VALUE || !validInheritanceShare(share))
            throw new Error('同一申請の建物評価額・取得持分を正しく入力してください。');
        const buildingValue = valueWithShare(valuation, share);
        const combinedBase = floorBase(add(taxable, buildingValue));
        const total = taxFromBase(combinedBase);
        // 内訳は便宜上、土地に最低税額を掛けず、建物側で合計との差額を表示する。
        const landTax = Math.floor(landBase / 1000 * 4 / 100) * 100;
        if (taxableCount) landLines.push(`土地課税価格の合計: ${shareDisplay(taxable)}（建物と同一申請）`);
        const buildingTax = total - landTax;
        const buildingLines = [
            `建物: ${formatYen(valuation)} × ${share.n}/${share.d} = ${shareDisplay(buildingValue)}`,
            `同一申請の課税価格: 土地・建物合計 → ${formatYen(combinedBase)}（千円未満切捨・課税価格最低1,000円）`,
            `合計税額: 0.4％（百円未満切捨・最低1,000円）= ${formatYen(total)}`,
            `内訳は便宜配分: 土地 ${formatYen(landTax)}、建物 ${formatYen(buildingTax)}`,
        ];
        return { landTax, buildingTax, landLines, buildingLines };
    }
    const landTax = taxableCount ? taxFromBase(landBase) : 0;
    if (taxableCount) {
        landLines.push(`課税土地合計: ${shareDisplay(taxable)} → ${formatYen(landBase)}（千円未満切捨・課税価格最低1,000円）`);
        landLines.push(`税額: 0.4％（百円未満切捨・最低1,000円）= ${formatYen(landTax)}`);
    }
    return { landTax, landLines };
}
