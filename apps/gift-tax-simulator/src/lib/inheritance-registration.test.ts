import { describe, expect, it } from 'vitest';
import { calculateRealEstateTax, landRegistrationDateError, type RealEstateTaxInput } from './real-estate-tax';
import { calculateInheritanceRegistration, parseInheritanceParcels, inheritanceParcelError } from './inheritance-registration';
import { landRegistrationDateRow, inheritanceLandRows } from './print-conditions';

const date = '2026-12-24';
const parcel = (valuation: number, n = 1, d = 1) => ({ valuation, share: { n, d } });
const base: RealEstateTaxInput = {
    includeLand: true, includeBuilding: false, landValuation: 0, buildingValuation: 0,
    transactionType: 'inheritance', landRegistrationDate: date,
    isResidential: false, hasHousingCertificate: false,
};
const calc = (parcels: ReturnType<typeof parcel>[], landRegistrationDate = date) =>
    calculateRealEstateTax({ ...base, inheritanceLandParcels: parcels, landRegistrationDate });

describe('相続土地100万円以下の免税（措法84条の2の2）', () => {
    it.each([1, 800000, 999999, 1000000])('評価額 %i 円は免税で最低税額も適用しない', amount => {
        const result = calc([parcel(amount)]);
        expect(result.landReg).toBe(0);
        expect(result.totalReg).toBe(0);
        expect(result.process.landReg.join(' ')).toContain('免税');
        expect(result.process.landReg.join(' ')).toContain(date);
    });
    it('100万円を超える価額は、課税標準の千円切捨て前に判定', () => {
        expect(calc([parcel(1000001)]).landReg).toBe(4000);
        expect(calc([parcel(2000000, 1, 2)]).landReg).toBe(0);
        expect(calc([parcel(2000001, 1, 2)]).landReg).toBe(4000);
        expect(calc([parcel(3000000, 1, 3)]).landReg).toBe(0);
    });
    it.each([['2022-04-01', 0], ['2027-03-31', 0], ['2027-04-01', 3200]] as const)('期限 %s は %i 円', (day, expected) => {
        expect(calc([parcel(800000)], day).landReg).toBe(expected);
        expect(landRegistrationDateRow('inheritance', day)?.value).toBe(day);
    });
    it.each(['', '2022-03-31', '2027-02-29', '2027-4-1'])('無効日 %s を拒否', day => {
        expect(landRegistrationDateError('inheritance', true, day)).not.toBeNull();
        expect(() => calc([parcel(800000)], day)).toThrow();
        expect(() => calculateInheritanceRegistration([parcel(800000)], day)).toThrow();
    });
    it('2筆の免税対象を合算して課税しない。課税土地だけを合算する', () => {
        expect(calc([parcel(800000), parcel(1200000, 1, 2)]).landReg).toBe(0);
        const mixed = calc([parcel(800000), parcel(1200499), parcel(1300501)]);
        expect(mixed.landReg).toBe(10000);
        expect(mixed.process.landReg.join(' ')).toContain('1筆目');
        expect(mixed.process.landReg.join(' ')).toContain('3筆目');
    });
    it('持分の1円未満は合算後まで保持し、課税価格を千円単位、税額を百円単位で処理', () => {
        expect(calc([parcel(2025001, 1, 2), parcel(2024999, 1, 2)]).landReg).toBe(8100);
    });
    it('期限後は最低税額を1申請につき適用', () => {
        expect(calc([parcel(10000), parcel(10000)], '2027-04-01').landReg).toBe(1000);
        expect(calc([parcel(1)], '2027-04-01').process.landReg.join(' ')).toContain('課税価格最低1,000円');
    });
    it('同一申請なら課税土地と建物で合計・端数・最低額を1回だけ適用し、免税土地は除外', () => {
        const result = calculateRealEstateTax({ ...base, includeBuilding:true, buildingValuation: 100000,
            inheritanceLandParcels:[parcel(800000)], inheritanceSameApplication: true });
        expect(result.landReg).toBe(0);
        expect(result.bldgReg).toBe(1000);
        const after = calculateRealEstateTax({ ...base, landRegistrationDate:'2027-04-01', includeBuilding:true,
            buildingValuation: 10000, inheritanceLandParcels:[parcel(10000)], inheritanceSameApplication: true });
        expect(after.totalReg).toBe(1000);
        expect(after.landReg + after.bldgReg).toBe(1000);
        const separate = calculateRealEstateTax({ ...base, landRegistrationDate:'2027-04-01', includeBuilding:true,
            buildingValuation:10000, inheritanceLandParcels:[parcel(10000)], inheritanceSameApplication:false });
        expect(separate.totalReg).toBe(2000);
        expect(after.process.bldgReg.join(' ')).toContain('便宜配分');
    });
    it('建物相続には土地免税を適用しない。2税まとめの混合取引にも対応', () => {
        const result = calculateRealEstateTax({ ...base, includeBuilding:true, buildingValuation:800000,
            inheritanceLandParcels:[parcel(800000)] });
        expect(result.bldgReg).toBe(3200);
        const gift = calculateRealEstateTax({ ...base, transactionType:'gift', landTransactionType:'inheritance',
            buildingTransactionType:'gift', includeBuilding:true, buildingValuation:800000,
            inheritanceLandParcels:[parcel(800000)], inheritanceSameApplication:true });
        expect(gift.landReg).toBe(0);
        expect(gift.bldgReg).toBe(16000);
    });
    it('集計額があっても一筆内訳がなければ計算しない', () => {
        expect(() => calculateRealEstateTax({...base,landValuation:800000})).toThrow();
        expect(() => calc([])).toThrow();
    });
    it.each([parcel(0), parcel(1,0,1), parcel(1000,2,1), parcel(1000,1,0), parcel(1.5)])('不正な筆データを拒否', row => {
        expect(inheritanceParcelError([row])).not.toBeNull();
        expect(() => calc([row])).toThrow();
    });
    it('空欄持分・分数の不正値を1/1と解釈しない', () => {
        expect(inheritanceParcelError(parseInheritanceParcels([{valuation:'800,000',numerator:'',denominator:'1'}]))).not.toBeNull();
        expect(inheritanceParcelError(parseInheritanceParcels([{valuation:'800,000',numerator:'1.5',denominator:'2'}]))).not.toBeNull();
    });
    it('印刷条件は日付、筆数、申請単位を明示', () => {
        const rows = inheritanceLandRows(date, 2, true, true);
        expect(rows.map(x=>x.value)).toEqual([date,'2筆（詳細は計算過程）','土地・建物同一申請']);
    });
});
