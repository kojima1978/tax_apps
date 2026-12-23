import type { TaxResults, TransactionType } from './real-estate-tax';
import { calculateBuildingDeduction } from './real-estate-tax';
import { floorTo, formatYen } from './utils';

// 地方税法73条の14～15の2、73条の24、附則11条・11条の2、20条の4の2。
// 令和8年12月時点の成立法。令和9年度改正大綱の延長は未反映。
export const ACQUISITION_MIN_DATE = '2023-04-01';
export const ACQUISITION_MAX_DATE = '2029-03-31';
export const ACQUISITION_RELIEF_END = '2027-03-31';
const THRESHOLD_CHANGE = '2026-04-01';
export type HousingRelief = 'none' | 'new' | 'used';
export type Share = { n: number; d: number };
export type AcquisitionResults = TaxResults & { resLandAcq: number; otherLandAcq: number; buildingDeduction: number };
export type AcquisitionBreakdownInput = {
    includeLand: boolean;
    includeBuilding: boolean;
    resLandValuation: number;
    otherLandValuation: number;
    resLandArea: number;
    buildingValuation: number;
    buildingArea: number;
    transactionType: TransactionType;
    landTransactionType?: TransactionType;
    buildingTransactionType?: TransactionType;
    landAcquisitionDate: string;
    buildingAcquisitionDate: string;
    buildingDate: string;
    isResidential: boolean;
    isLongLifeQuality: boolean;
    /** 確認済みの住宅特例区分。中古は自己居住・耐震証明等も確認する。 */
    housingRelief: HousingRelief;
    seismicCertified: boolean;
    /** 40㎡下限の例外（R8前の戸建以外賃貸等）、R8以降の地域例外は50㎡下限 */
    areaMinimumOverride: 'normal' | '40' | '50';
    /** 土地の取得時期・所有・住宅の軽減要件を別途確認済み。 */
    landReliefTarget: 'none' | 'residential' | 'other';
    otherLandArea: number;
    /** 建物を計算対象としないときの軽減対象住宅 */
    relatedHousingArea: number;
    relatedHousingShare: Share;
    separateLandUnits: boolean;
    landShare: Share;
    buildingShare: Share;
};

export function validDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const d = new Date(date + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}
export const supportedAcquisitionDate = (date: string) =>
    validDate(date) && date >= ACQUISITION_MIN_DATE && date <= ACQUISITION_MAX_DATE;
export const validShare = ({ n, d }: Share) =>
    Number.isSafeInteger(n) && Number.isSafeInteger(d) && n > 0 && n <= d;
export const parseAcquisitionShare = (n: string, d: string): Share => ({
    n: /^\d+$/.test(n) ? Number(n) : NaN,
    d: /^\d+$/.test(d) ? Number(d) : NaN,
});
const shareValue = (value: number, share: Share) => Number(BigInt(Math.round(value * 2)) * BigInt(share.n) / (2n * BigInt(share.d)));
const rate = (date: string, residential: boolean) => residential && date <= ACQUISITION_RELIEF_END ? 3 : 4;
const threshold = (date: string, type: 'land' | 'built' | 'other') =>
    date < THRESHOLD_CHANGE ? { land: 100000, built: 230000, other: 120000 }[type]
        : { land: 160000, built: 660000, other: 340000 }[type];

export function housingDeduction(input: AcquisitionBreakdownInput): number {
    const { housingRelief, isResidential, buildingDate, buildingAcquisitionDate: date, buildingArea, areaMinimumOverride } = input;
    const type = input.buildingTransactionType ?? input.transactionType;
    if (!isResidential || type === 'inheritance' || housingRelief === 'none') return 0;
    if (!supportedAcquisitionDate(date)) throw new Error('建物の取得日を正しく入力してください。');
    if (type === 'new_build' && housingRelief !== 'new') throw new Error('新築の場合は新築住宅の軽減を選択してください。');
    const min = housingRelief === 'new' && areaMinimumOverride === '40' && date < THRESHOLD_CHANGE ? 40
        : housingRelief === 'new' && areaMinimumOverride === '50' && date >= THRESHOLD_CHANGE ? 50
        : date < THRESHOLD_CHANGE ? 50 : 40;
    if (!Number.isFinite(buildingArea) || buildingArea < min || buildingArea > 240)
        throw new Error('住宅控除の床面積要件（' + min + '～240㎡）を満たしていません。軽減区分を確認してください。');
    if (housingRelief === 'new') {
        if (type !== 'new_build' && (!validDate(buildingDate) || buildingDate > date)) throw new Error('新築未使用住宅の完成年月日を正しく入力してください。');
        return input.isLongLifeQuality ? 13000000 : 12000000;
    }
    if (!validDate(buildingDate) || buildingDate > date) throw new Error('中古住宅の建築年月日を正しく入力してください。');
    if (buildingDate < '1982-01-01' && !input.seismicCertified) throw new Error('旧耐震住宅は取得日前2年以内の耐震基準適合証明等の確認が必要です。');
    return calculateBuildingDeduction(buildingDate, 'purchase', true).deduction;
}

export function validateAcquisitionInput(input: AcquisitionBreakdownInput): string | null {
    if ([input.resLandValuation, input.otherLandValuation, input.buildingValuation].some(v => !Number.isSafeInteger(v) || v < 0 || v > 10000000000)) return '評価額は0～100億円の整数で入力してください。';
    const lt = input.landTransactionType ?? input.transactionType;
    const bt = input.buildingTransactionType ?? input.transactionType;
    if (input.includeLand && input.resLandValuation <= 0 && input.otherLandValuation <= 0) return '選択した土地の評価額を入力してください。';
    if (input.includeBuilding && input.buildingValuation <= 0) return '選択した建物の評価額を入力してください。';
    const land = input.includeLand && (input.resLandValuation > 0 || input.otherLandValuation > 0) && lt !== 'inheritance';
    const building = input.includeBuilding && input.buildingValuation > 0 && bt !== 'inheritance';
    if (land && !supportedAcquisitionDate(input.landAcquisitionDate)) return '土地の取得日（2023年4月1日～2029年3月31日）を入力してください。';
    if (building && !supportedAcquisitionDate(input.buildingAcquisitionDate)) return '建物の取得日（2023年4月1日～2029年3月31日）を入力してください。';
    if (land && !validShare(input.landShare) || building && !validShare(input.buildingShare)) return '取得持分は正の整数で、分子≦分母としてください。';
    if (land && input.resLandValuation > 0 && input.otherLandValuation > 0 && !input.separateLandUnits)
        return '土地2区分の免税点を個別判定できるか確認してください。隣接地等の合算が必要な場合は県税事務所へ確認してください。';
    try { if (building) housingDeduction(input); } catch (e) { return (e as Error).message; }
    if (land && input.landReliefTarget !== 'none') {
        const isRes = input.landReliefTarget === 'residential';
        if ((isRes ? input.resLandValuation : input.otherLandValuation) <= 0) return '住宅用地の軽減対象の評価額を入力してください。';
        const area = isRes ? input.resLandArea : input.otherLandArea;
        if (!Number.isFinite(area) || area < 0.01) return '軽減対象土地の全体面積を入力してください。';
        if (input.includeBuilding) {
            if (!building || !input.isResidential || input.housingRelief === 'none')
                return '住宅用地の軽減には、対象住宅の軽減要件を確認してください。';
            const landDate = input.landAcquisitionDate, houseDate = input.buildingAcquisitionDate;
            // 通常の取得者自身による取得。例外は本試算の対象外。
            const anniversary = (date: string, years: number) => {
                const d = new Date(date + 'T00:00:00Z'); const month = d.getUTCMonth();
                d.setUTCFullYear(d.getUTCFullYear() + years);
                if (d.getUTCMonth() !== month) d.setUTCDate(0);
                return d.toISOString().slice(0, 10);
            };
            const years = input.housingRelief === 'new' && landDate <= '2028-03-31' ? 3 : input.housingRelief === 'new' ? 2 : 1;
            const houseTiming = input.housingRelief === 'new' && bt !== 'new_build' ? input.buildingDate : houseDate;
            if (houseTiming > anniversary(landDate, years) || landDate > anniversary(houseTiming, 1) || (input.housingRelief === 'new' && bt !== 'new_build' && houseDate > anniversary(houseTiming, 1)))
                return '住宅用地の通常の取得期限を満たしません。特例・例外は県税事務所へ確認してください。';
        } else if (!validShare(input.relatedHousingShare) || !Number.isFinite(input.relatedHousingArea) || input.relatedHousingArea < 40 || input.relatedHousingArea > 240) {
            return '軽減対象住宅の全体床面積（40～240㎡）と取得持分を入力してください。';
        }
    }
    return null;
}

function calculateUnit(base: number, taxRate: number, exemption: number, reduction: number, lines: string[]): number {
    if (base < exemption) {
        lines.push('免税点: ' + formatYen(base) + ' ＜ ' + formatYen(exemption) + ' → 0円');
        return 0;
    }
    const roundedBase = floorTo(base, 1000);
    const original = roundedBase / 1000 * taxRate * 10;
    const tax = floorTo(Math.max(0, original - reduction), 100);
    lines.push('課税標準（千円未満切捨）: ' + formatYen(roundedBase) + ' × ' + taxRate + '% = ' + formatYen(original));
    if (reduction > 0) lines.push('住宅用地減額: ' + formatYen(Math.min(reduction, original)));
    lines.push('納付税額（百円未満切捨）: ' + formatYen(tax));
    return tax;
}

export function calculateAcquisitionBreakdown(input: AcquisitionBreakdownInput): AcquisitionResults {
    const error = validateAcquisitionInput(input);
    if (error) throw new Error(error);
    const lt = input.landTransactionType ?? input.transactionType, bt = input.buildingTransactionType ?? input.transactionType;
    const landLines: string[] = [], buildingLines: string[] = [];
    function landTax(value: number, residential: boolean, area: number): number {
        if (!input.includeLand || value <= 0) return 0;
        landLines.push(residential ? '【宅地等（宅地・宅地比準土地）】' : '【その他の土地】');
        if (lt === 'inheritance') { landLines.push('相続のため非課税'); return 0; }
        const date = input.landAcquisitionDate, taxRate = rate(date, true);
        const preShare = value * (residential && date <= ACQUISITION_RELIEF_END ? 0.5 : 1);
        const base = shareValue(preShare, input.landShare);
        landLines.push('取得日: ' + date + '　評価額: ' + formatYen(value) + ' → 持分・特例後: ' + formatYen(base));
        let reduction = 0;
        if (input.landReliefTarget === (residential ? 'residential' : 'other')) {
            const houseArea = input.includeBuilding ? input.buildingArea : input.relatedHousingArea;
            const houseShare = input.includeBuilding ? input.buildingShare : input.relatedHousingShare;
            const cappedArea = Math.min(houseArea * 2, 200);
            const areaReduction = Number(BigInt(Math.round(preShare * 2)) * BigInt(Math.round(cappedArea * 100)) * BigInt(houseShare.n) * BigInt(taxRate) / (2n * BigInt(Math.round(area * 100)) * BigInt(houseShare.d) * 100n));
            reduction = Math.max(1500000 * taxRate / 100, areaReduction);
            landLines.push('住宅軽減（確認済）: ' + formatYen(preShare / area) + '/㎡（表示丸め）× ' + cappedArea + '㎡ × ' + houseShare.n + '/' + houseShare.d + ' × ' + taxRate + '% = ' + formatYen(areaReduction));
            landLines.push('最低減額 ' + formatYen(1500000 * taxRate / 100) + ' と比較');
        }
        return calculateUnit(base, taxRate, threshold(date, 'land'), reduction, landLines);
    }
    const resLandAcq = landTax(input.resLandValuation, true, input.resLandArea);
    const otherLandAcq = landTax(input.otherLandValuation, false, input.otherLandArea);
    let bldgAcq = 0, buildingDeduction = 0;
    if (input.includeBuilding && input.buildingValuation > 0) {
        if (bt === 'inheritance') buildingLines.push('相続のため非課税');
        else {
            buildingDeduction = housingDeduction(input);
            const base = shareValue(Math.max(0, input.buildingValuation - buildingDeduction), input.buildingShare);
            buildingLines.push('取得日: ' + input.buildingAcquisitionDate + '　評価額: ' + formatYen(input.buildingValuation));
            buildingLines.push('住宅控除: ' + formatYen(buildingDeduction) + ' → 持分適用後: ' + formatYen(base));
            bldgAcq = calculateUnit(base, rate(input.buildingAcquisitionDate, input.isResidential), threshold(input.buildingAcquisitionDate, bt === 'new_build' ? 'built' : 'other'), 0, buildingLines);
        }
    }
    const landAcq = resLandAcq + otherLandAcq, total = landAcq + bldgAcq;
    return { resLandAcq, otherLandAcq, buildingDeduction, landAcq, bldgAcq, landReg: 0, bldgReg: 0, totalAcq: total, totalReg: 0, total, process: { landAcq: landLines, bldgAcq: buildingLines, landReg: [], bldgReg: [] } };
}
