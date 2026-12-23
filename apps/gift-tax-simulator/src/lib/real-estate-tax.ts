// 不動産税計算ロジック
// 不動産取得税と登録免許税の計算

import { floorTo, formatYen } from './utils';

export type TransactionType = 'purchase' | 'new_build' | 'inheritance' | 'gift';
export type LandType = 'residential' | 'other';

// 措法72条1項：令和5・8年度改正で軽減期限を延長。令和8年4月1日現在の法令。
export const LAND_SALE_REGISTRATION_MIN_DATE = '2023-04-01';
export const LAND_SALE_REGISTRATION_RELIEF_END = '2029-03-31';
export const isLandSale = (type: TransactionType): boolean => type === 'purchase' || type === 'new_build';

export const isSupportedLandRegistrationDate = (date: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < LAND_SALE_REGISTRATION_MIN_DATE) return false;
    const parsed = new Date(date + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

export const landRegistrationDateError = (type: TransactionType, hasLand: boolean, date: string): string | null =>
    hasLand && isLandSale(type) && !isSupportedLandRegistrationDate(date)
        ? '土地売買の登記予定日（2023年4月1日以降）を正しく入力してください。'
        : null;

export const landSaleRegistrationRate = (date: string): { rate: number; note: string } => {
    if (!isSupportedLandRegistrationDate(date)) throw new Error('土地売買の登記予定日が未入力または対象外です。');
    return date <= LAND_SALE_REGISTRATION_RELIEF_END
        ? { rate: 0.015, note: '売買・措法72条1項（令和11年3月31日まで）' }
        : { rate: 0.02, note: '売買・軽減期限後の本則（現行法）' };
};

export const TRANSACTION_OPTIONS: { value: TransactionType; label: string }[] = [
    { value: 'purchase', label: '売買 (購入)' },
    { value: 'new_build', label: '新築 (建物の保存登記)' },
    { value: 'inheritance', label: '相続' },
    { value: 'gift', label: '贈与' },
];

export interface TaxResults {
    total: number;
    landAcq: number;
    landReg: number;
    bldgAcq: number;
    bldgReg: number;
    totalAcq: number;
    totalReg: number;
    process: {
        landAcq: string[];
        landReg: string[];
        bldgAcq: string[];
        bldgReg: string[];
    };
}

export interface RealEstateTaxInput {
    includeLand: boolean;
    includeBuilding: boolean;
    landValuation: number;
    buildingValuation: number;
    transactionType: TransactionType;
    /** 土地・建物で登記原因が異なる場合に指定。未指定時は transactionType を共用する。 */
    landTransactionType?: TransactionType;
    buildingTransactionType?: TransactionType;
    /** 土地売買の登記予定日（取得日・建築日とは別）。 */
    landRegistrationDate?: string;
    /** 不動産取得税だけを出す場合、登記税は計算しない。 */
    acquisitionOnly?: boolean;
    landType: LandType;
    landArea: number;
    buildingArea: number;
    isResidential: boolean;
    hasHousingCertificate: boolean;
    acquisitionDeduction: number;
    isLongLifeQuality?: boolean;
    landShare?: { n: number; d: number };
    buildingShare?: { n: number; d: number };
}


// 和暦取得
export const getWareki = (year: number): string => {
    if (year >= 2019) return `令和${year - 2018}年`;
    if (year >= 1989) return `平成${year - 1988}年`;
    if (year >= 1926) return `昭和${year - 1925}年`;
    if (year >= 1912) return `大正${year - 1911}年`;
    return `明治${year - 1867}年`;
};

// 元号 → 元年の前年（西暦 = base + 和暦年）。判定は長い綴りから順に行う
const ERA_BASES: { keys: string[]; base: number }[] = [
    { keys: ['令和', 'れいわ', 'reiwa', 'r'], base: 2018 },
    { keys: ['平成', 'へいせい', 'heisei', 'h'], base: 1988 },
    { keys: ['昭和', 'しょうわ', 'showa', 's'], base: 1925 },
    { keys: ['大正', 'たいしょう', 'taisho', 't'], base: 1911 },
    { keys: ['明治', 'めいじ', 'meiji', 'm'], base: 1867 },
];

/**
 * 「1985」「昭和60」「S60」「昭和元」のいずれの打ち方でも西暦年に解決する。
 *
 * 登記簿や固定資産税評価証明書は和暦表記なので、西暦への変換を
 * 担当者にやらせないための入口。解決できなければ null を返す。
 */
export const parseYearInput = (raw: string): number | null => {
    const text = raw
        .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xFEE0))
        .replace(/\s/g, '')
        .replace(/年$/, '')
        .toLowerCase();
    if (!text) return null;

    if (/^\d{3,4}$/.test(text)) return Number(text);

    for (const { keys, base } of ERA_BASES) {
        for (const key of keys) {
            if (!text.startsWith(key)) continue;
            const rest = text.slice(key.length) === '元' ? '1' : text.slice(key.length);
            if (!/^\d{1,2}$/.test(rest)) continue;
            return base + Number(rest);
        }
    }
    return null;
};

// 建築年月日による控除額閾値（新しい順）
const BUILDING_DEDUCTION_THRESHOLDS = [
    { since: new Date('1997-04-01'), deduction: 12_000_000, message: '1997年4月1日以降 (1,200万円控除)' },
    { since: new Date('1989-04-01'), deduction: 10_000_000, message: '1989年4月1日～ (1,000万円控除)' },
    { since: new Date('1985-07-01'), deduction: 4_500_000, message: '1985年7月1日～ (450万円控除)' },
    { since: new Date('1981-07-01'), deduction: 4_200_000, message: '1981年7月1日～ (420万円控除)' },
    { since: new Date('1976-01-01'), deduction: 3_500_000, message: '1976年1月1日～ (350万円控除)' },
    { since: new Date('1973-01-01'), deduction: 2_300_000, message: '1973年1月1日～ (230万円控除)' },
    { since: new Date('1964-01-01'), deduction: 1_500_000, message: '1964年1月1日～ (150万円控除)' },
    { since: new Date('1954-07-01'), deduction: 1_000_000, message: '1954年7月1日～ (100万円控除)' },
];

// 建築年月日から控除額を計算
export const calculateBuildingDeduction = (
    buildingDate: string,
    transactionType: TransactionType,
    isResidential: boolean,
    isLongLifeQuality = false,
): { deduction: number; message: string } => {
    if (!isResidential) {
        return { deduction: 0, message: '住宅用ではないため控除なし' };
    }
    if (transactionType === 'new_build') {
        return isLongLifeQuality
            ? { deduction: 13_000_000, message: '認定長期優良住宅 (1,300万円控除)' }
            : { deduction: 12_000_000, message: '新築住宅 (原則1,200万円控除)' };
    }
    if (!buildingDate) {
        return { deduction: 0, message: '建築年月日を指定すると自動判定します' };
    }

    const date = new Date(buildingDate);
    const match = BUILDING_DEDUCTION_THRESHOLDS.find(t => date >= t.since);
    return match ?? { deduction: 0, message: '1954年6月30日以前 (控除なし)' };
};

// 不動産税計算メイン関数
export const calculateRealEstateTax = (input: RealEstateTaxInput): TaxResults => {
    const {
        includeLand,
        includeBuilding,
        landValuation,
        buildingValuation,
        transactionType,
        landType,
        landArea,
        buildingArea,
        isResidential,
        hasHousingCertificate,
        acquisitionDeduction,
    } = input;
    const landTransactionType = input.landTransactionType ?? transactionType;
    const buildingTransactionType = input.buildingTransactionType ?? transactionType;

    const lN = input.landShare?.n ?? 1;
    const lD = input.landShare?.d ?? 1;
    const bN = input.buildingShare?.n ?? 1;
    const bD = input.buildingShare?.d ?? 1;
    const hasLandShare = lN !== lD;
    const hasBldgShare = bN !== bD;

    const result: TaxResults = {
        landAcq: 0,
        landReg: 0,
        bldgAcq: 0,
        bldgReg: 0,
        totalAcq: 0,
        totalReg: 0,
        total: 0,
        process: { landAcq: [], landReg: [], bldgAcq: [], bldgReg: [] },
    };

    // --- 土地の計算 ---
    if (includeLand && landValuation > 0) {
        // 不動産取得税
        if (landTransactionType === 'inheritance') {
            result.landAcq = 0;
            result.process.landAcq.push('相続のため不動産取得税は非課税 (0円)');
        } else {
            // 持ち分適用前の課税標準（Q14軽減の単価計算用）
            const landAcqBasePreShare = landType === 'residential'
                ? Math.floor(landValuation / 2)
                : landValuation;
            // 持ち分を適用した課税標準
            const landAcqBase = hasLandShare
                ? Math.floor(landAcqBasePreShare * lN / lD)
                : landAcqBasePreShare;

            const originalTax = Math.floor(landAcqBase * 0.03);

            result.process.landAcq.push(`評価額: ${formatYen(landValuation)}`);
            if (landType === 'residential' && hasLandShare) {
                result.process.landAcq.push(
                    `課税標準額: ${formatYen(landValuation)} × ${lN}/${lD} (持ち分) × 1/2 (宅地特例) = ${formatYen(landAcqBase)}`
                );
            } else if (landType === 'residential') {
                result.process.landAcq.push(
                    `課税標準額: ${formatYen(landAcqBasePreShare)} (宅地特例 1/2)`
                );
            } else if (hasLandShare) {
                result.process.landAcq.push(
                    `課税標準額: ${formatYen(landValuation)} × ${lN}/${lD} (持ち分) = ${formatYen(landAcqBase)}`
                );
            }
            result.process.landAcq.push(
                `計算上の税額: ${formatYen(landAcqBase)} × 3% = ${formatYen(originalTax)}`
            );

            let reductionAmount = 0;

            if (isResidential && landArea > 0 && buildingArea > 0) {
                const reductionA = 45_000;
                // 単価はQ14の「取得した宅地等の1m²当たりの価格」= 課税標準÷取得面積。
                // 持ち分が分子・分母で打ち消し合うため、持ち分適用前の課税標準÷全体面積と等しい。
                const unitPrice = landAcqBasePreShare / landArea;
                const cappedArea = Math.min(buildingArea * 2, 200);
                const reductionB = Math.floor(unitPrice * cappedArea * 0.03);

                reductionAmount = Math.max(reductionA, reductionB);

                result.process.landAcq.push(`--- 税額軽減 (住宅用地) ---`);
                result.process.landAcq.push(
                    `土地1m²あたりの課税標準額: ${Math.floor(unitPrice).toLocaleString()}円`
                );
                result.process.landAcq.push(
                    `控除対象面積 (床面積×2, 上限200m²): ${cappedArea}m²`
                );
                result.process.landAcq.push(
                    `控除額計算 B: ${Math.floor(unitPrice).toLocaleString()} × ${cappedArea} × 3% = ${formatYen(reductionB)}`
                );
                result.process.landAcq.push(
                    `適用控除額 (45,000円と比較し大きい方): ${formatYen(reductionAmount)}`
                );
            } else if (isResidential && (landArea <= 0 || buildingArea <= 0)) {
                result.process.landAcq.push(
                    `※土地面積と建物床面積を入力すると、税額軽減（最大45,000円等）が計算されます`
                );
            }

            result.landAcq = Math.max(0, originalTax - reductionAmount);
            if (reductionAmount > 0) {
                result.process.landAcq.push(
                    `納付税額: ${formatYen(originalTax)} - ${formatYen(reductionAmount)} = ${formatYen(result.landAcq)}`
                );
            }
        }

        if (!input.acquisitionOnly) {
            // 登録免許税（課税標準 = 評価額 × 持ち分、1,000円未満切捨）
            const landValWithShare = hasLandShare ? Math.floor(landValuation * lN / lD) : landValuation;
            const landRegBase = floorTo(landValWithShare, 1000);
            let landRegRate = 0.02;
            let landRegRateNote = '本則税率';

            if (isLandSale(landTransactionType)) {
                const sale = landSaleRegistrationRate(input.landRegistrationDate ?? '');
                landRegRate = sale.rate;
                landRegRateNote = sale.note;
                result.process.landReg.push(`土地登記予定日: ${input.landRegistrationDate}`);
            } else if (landTransactionType === 'inheritance') {
                landRegRate = 0.004;
                landRegRateNote = '相続';
            } else if (landTransactionType === 'gift') {
                landRegRate = 0.02;
                landRegRateNote = '贈与';
            }

            const rawLandReg = isLandSale(landTransactionType) ? (landRegBase / 1000) * Math.round(landRegRate * 1000) : Math.floor(landRegBase * landRegRate);
            result.landReg = floorTo(rawLandReg, 100);
            if (result.landReg < 1000) result.landReg = 1000;

            if (hasLandShare) {
                result.process.landReg.push(
                    `課税標準額: ${formatYen(landValuation)} × ${lN}/${lD} (持ち分) = ${formatYen(landValWithShare)} → ${formatYen(landRegBase)} (1,000円未満切捨)`
                );
            } else {
                result.process.landReg.push(`課税標準額: ${formatYen(landRegBase)}`);
            }
            result.process.landReg.push(
                `税額: ${formatYen(landRegBase)} × ${(landRegRate * 100).toFixed(2)}% (${landRegRateNote}) = ${formatYen(rawLandReg)} → ${formatYen(result.landReg)}`
            );
        }
    }

    // --- 建物の計算 ---
    if (includeBuilding && buildingValuation > 0) {
        // 不動産取得税
        if (buildingTransactionType === 'inheritance') {
            result.bldgAcq = 0;
            result.process.bldgAcq.push('相続のため不動産取得税は非課税 (0円)');
        } else {
            const bldgBasePreShare = Math.max(0, buildingValuation - acquisitionDeduction);
            const bldgAcqBase = hasBldgShare
                ? Math.floor(bldgBasePreShare * bN / bD)
                : bldgBasePreShare;
            const bldgAcqRate = isResidential ? 0.03 : 0.04;
            const bldgRateNote = isResidential ? '住宅用' : '非住宅';

            result.bldgAcq = Math.floor(bldgAcqBase * bldgAcqRate);

            result.process.bldgAcq.push(`評価額: ${formatYen(buildingValuation)}`);
            if (acquisitionDeduction > 0 && hasBldgShare) {
                result.process.bldgAcq.push(
                    `課税標準額: (${formatYen(buildingValuation)} - ${formatYen(acquisitionDeduction)}(控除)) × ${bN}/${bD} (持ち分) = ${formatYen(bldgAcqBase)}`
                );
            } else if (acquisitionDeduction > 0) {
                result.process.bldgAcq.push(
                    `課税標準額: ${formatYen(buildingValuation)} - ${formatYen(acquisitionDeduction)}(控除) = ${formatYen(bldgAcqBase)}`
                );
            } else if (hasBldgShare) {
                result.process.bldgAcq.push(
                    `課税標準額: ${formatYen(buildingValuation)} × ${bN}/${bD} (持ち分) = ${formatYen(bldgAcqBase)}`
                );
            } else {
                result.process.bldgAcq.push(`課税標準額: ${formatYen(bldgAcqBase)}`);
            }
            result.process.bldgAcq.push(
                `税額: ${formatYen(bldgAcqBase)} × ${(bldgAcqRate * 100).toFixed(0)}% (${bldgRateNote}) = ${formatYen(result.bldgAcq)}`
            );
        }

        if (!input.acquisitionOnly) {
            // 登録免許税（課税標準 = 評価額 × 持ち分、1,000円未満切捨）
            const bldgValWithShare = hasBldgShare ? Math.floor(buildingValuation * bN / bD) : buildingValuation;
            const bldgRegBase = floorTo(bldgValWithShare, 1000);
            let bldgRegRate = 0.02;
            let bldgRegRateNote = '本則';

            if (buildingTransactionType === 'purchase') {
                if (isResidential && hasHousingCertificate) {
                    bldgRegRate = 0.003;
                    bldgRegRateNote = '住宅用家屋証明あり';
                } else {
                    bldgRegRate = 0.02;
                }
            } else if (buildingTransactionType === 'new_build') {
                if (isResidential && hasHousingCertificate) {
                    bldgRegRate = 0.0015;
                    bldgRegRateNote = '住宅用家屋証明あり';
                } else {
                    bldgRegRate = 0.004;
                    bldgRegRateNote = '本則(保存)';
                }
            } else if (buildingTransactionType === 'inheritance') {
                bldgRegRate = 0.004;
                bldgRegRateNote = '相続';
            } else if (buildingTransactionType === 'gift') {
                bldgRegRate = 0.02;
                bldgRegRateNote = '贈与';
            }

            const rawBldgReg = Math.floor(bldgRegBase * bldgRegRate);
            result.bldgReg = floorTo(rawBldgReg, 100);
            if (result.bldgReg < 1000) result.bldgReg = 1000;

            if (hasBldgShare) {
                result.process.bldgReg.push(
                    `課税標準額: ${formatYen(buildingValuation)} × ${bN}/${bD} (持ち分) = ${formatYen(bldgValWithShare)} → ${formatYen(bldgRegBase)} (1,000円未満切捨)`
                );
            } else {
                result.process.bldgReg.push(`課税標準額: ${formatYen(bldgRegBase)}`);
            }
            result.process.bldgReg.push(
                `税額: ${formatYen(bldgRegBase)} × ${(bldgRegRate * 100).toFixed(2)}% (${bldgRegRateNote}) = ${formatYen(rawBldgReg)} → ${formatYen(result.bldgReg)}`
            );
        }
    }

    result.totalAcq = result.landAcq + result.bldgAcq;
    result.totalReg = result.landReg + result.bldgReg;
    result.total = result.totalAcq + result.totalReg;

    return result;
};
