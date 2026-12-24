import { describe, expect, it } from 'vitest';
import { calculateRealEstateTax, landRegistrationDateError, type RealEstateTaxInput } from './real-estate-tax';
import { landRegistrationDateRow } from './print-conditions';

const base: RealEstateTaxInput = {
    includeLand: true, includeBuilding: false,
    landValuation: 10_000_000, buildingValuation: 0,
    transactionType: 'purchase',
    isResidential: false,
    hasHousingCertificate: false,
};

describe('土地売買の登録免許税（措法72条1項）', () => {
    it.each([
        ['2023-04-01', 150_000, '1.50%'],
        ['2026-03-31', 150_000, '1.50%'],
        ['2026-04-01', 150_000, '1.50%'],
        ['2026-12-23', 150_000, '1.50%'],
        ['2029-03-31', 150_000, '1.50%'],
        ['2029-04-01', 200_000, '2.00%'],
    ] as const)('登記日 %s は %i 円となり、印刷にも同じ税率と日が残る', (date, expected, rate) => {
        const result = calculateRealEstateTax({ ...base, landRegistrationDate: date });
        expect(result.landReg).toBe(expected);
        expect(result.totalReg).toBe(expected);
        expect(result.process.landReg.join(' ')).toContain(rate);
        expect(result.process.landReg.join(' ')).toContain(date);
        expect(landRegistrationDateRow('purchase', date)).toEqual({ label: '土地登記予定日', value: date });
        expect(landRegistrationDateError('purchase', true, date)).toBeNull();
    });

    it.each(['', '2022-12-31', '2029-02-30', '2029-13-01', '2029-4-1'])('未入力・対象外・不正な登記日 %s では試算しない', date => {
        expect(landRegistrationDateError('purchase', true, date)).not.toBeNull();
        expect(() => calculateRealEstateTax({ ...base, landRegistrationDate: date })).toThrow();
    });

    it('持ち分・課税標準と税額の端数処理・最低税額を維持', () => {
        const date = '2029-03-31';
        expect(calculateRealEstateTax({ ...base, landValuation: 3_333_333, landShare: { n: 1, d: 2 }, landRegistrationDate: date }).landReg).toBe(24_900);
        expect(calculateRealEstateTax({ ...base, landValuation: 1000, landRegistrationDate: date }).landReg).toBe(1_000);
        expect(calculateRealEstateTax({ ...base, landValuation: 20_000, landRegistrationDate: date }).landReg).toBe(1_000);
    });

    it('新築に伴う土地売買も対象。相続・贈与・建物税率には影響させない', () => {
        const landRegistrationDate = '2029-03-31';
        expect(calculateRealEstateTax({ ...base, transactionType: 'new_build', landRegistrationDate }).landReg).toBe(150_000);
        expect(calculateRealEstateTax({ ...base, transactionType: 'inheritance', landRegistrationDate, inheritanceLandParcels: [{ valuation: base.landValuation, share: { n: 1, d: 1 } }] }).landReg).toBe(40_000);
        expect(calculateRealEstateTax({ ...base, transactionType: 'gift' }).landReg).toBe(200_000);
        expect(landRegistrationDateError('gift', true, '')).toBeNull();
        expect(landRegistrationDateRow('gift', landRegistrationDate)).toBeNull();
        const both = { ...base, includeBuilding: true, buildingValuation: 10_000_000, isResidential: true, hasHousingCertificate: true, buildingTransactionType: 'new_build' as const };
        for (const date of ['2029-03-31', '2029-04-01']) {
            expect(calculateRealEstateTax({ ...both, landRegistrationDate: date }).bldgReg).toBe(15_000);
        }
        expect(calculateRealEstateTax({ ...both, includeLand: false }).bldgReg).toBe(15_000);
    });

    it('登録免許税の関数では取得税を計算しない', () => {
        expect(calculateRealEstateTax({ ...base, landRegistrationDate: '2029-03-31' }).totalAcq).toBe(0);
        expect(calculateRealEstateTax({ ...base, landRegistrationDate: '2029-04-01' }).totalAcq).toBe(0);
    });
});