import { describe, expect, it } from 'vitest';
import { calculateAcquisitionBreakdown as calc, validateAcquisitionInput, type AcquisitionBreakdownInput } from './acquisition-breakdown';
const one = { n: 1, d: 1 };
const base: AcquisitionBreakdownInput = {
    includeLand: true, includeBuilding: true,
    resLandValuation: 10000000, otherLandValuation: 0, resLandArea: 200,
    buildingValuation: 15000000, buildingArea: 100, transactionType: 'gift',
    landAcquisitionDate: '2026-12-23', buildingAcquisitionDate: '2026-12-23',
    buildingDate: '2015-04-01', isResidential: true, isLongLifeQuality: false,
    housingRelief: 'none', seismicCertified:false, areaMinimumOverride: 'normal', landReliefTarget: 'none',
    otherLandArea: 0, relatedHousingArea: 0, relatedHousingShare: one, separateLandUnits: false,
    landShare: one, buildingShare: one,
};
describe('取得税: 取得日・免税点・端数', () => {
    it.each([
        ['2026-03-31', 4500], ['2026-04-01', 0], ['2027-03-31', 0], ['2027-04-01', 12000],
    ])('宅地評価額30万円、%s => %i', (landAcquisitionDate, expected) => {
        expect(calc({...base, includeBuilding:false, resLandValuation:300000, landAcquisitionDate}).landAcq).toBe(expected);
    });
    it('免税点と同額は課税、千円・百円未満切捨て', () => {
        expect(calc({...base, includeBuilding:false, resLandValuation:319999}).landAcq).toBe(0);
        expect(calc({...base, includeBuilding:false, resLandValuation:320000}).landAcq).toBe(4800);
        expect(calc({...base, includeLand:false, buildingValuation:342999, isResidential:false}).bldgAcq).toBe(13600);
    });
    it.each([[ '2026-03-31', 0], ['2026-04-01', 0]])('建築の免税点は建物取引区分により判定 %s', (buildingAcquisitionDate, _expected) => {
        const amount = buildingAcquisitionDate === '2026-03-31' ? 229999 : 659999;
        expect(calc({...base, includeLand:false, buildingTransactionType:'new_build', buildingAcquisitionDate, buildingValuation:amount}).bldgAcq).toBe(0);
        expect(calc({...base, includeLand:false, buildingTransactionType:'new_build', buildingAcquisitionDate, buildingValuation:amount+1}).bldgAcq).toBeGreaterThan(0);
    });
    it('住宅控除後の免税点が建物の取得日ごとに変わる', () => {
        const input = {...base, includeLand:false, buildingValuation:12300000, housingRelief:'used' as const};
        expect(calc({...input, buildingAcquisitionDate:'2026-03-31'}).bldgAcq).toBe(9000);
        expect(calc(input).bldgAcq).toBe(0);
    });
    it('土地・建物の取得日を独立判定する', () => {
        const r = calc({...base, landAcquisitionDate:'2027-03-31', buildingAcquisitionDate:'2027-04-01'});
        expect(r.landAcq).toBe(150000); expect(r.bldgAcq).toBe(600000);
    });
    it('非住宅には4%、その他土地は1/2特例なし', () => {
        const r = calc({...base, resLandValuation:0, otherLandValuation:10000000, isResidential:false});
        expect(r.landAcq).toBe(300000); expect(r.bldgAcq).toBe(600000);
    });
    it.each(['','2026-02-30','2023-03-31','2029-04-01'])('対象外の日付 %s を拒否', date => {
        expect(() => calc({...base, landAcquisitionDate:date})).toThrow();
        expect(() => calc({...base, buildingAcquisitionDate:date})).toThrow();
    });
    it('相続のみは日付を求めない', () => {
        expect(calc({...base, transactionType:'inheritance', landAcquisitionDate:'', buildingAcquisitionDate:''}).total).toBe(0);
    });
    it('混在土地の免税点を勝手に分離しない', () => {
        expect(validateAcquisitionInput({...base, otherLandValuation:300000})).toContain('個別判定');
        expect(calc({...base, otherLandValuation:300000, separateLandUnits:true}).otherLandAcq).toBe(9000);
    });
    it('不正持分を拒否', () => {
        expect(() => calc({...base, buildingShare:{n:2,d:1}})).toThrow();
        expect(() => calc({...base, landShare:{n:0,d:1}})).toThrow();
    });
});
describe('取得税: 住宅軽減', () => {
    it('非住宅の土地軽減は拒否し、未確認なら住宅の控除も行わない', () => {
        expect(calc({...base, isResidential:false}).landAcq).toBe(150000);
        expect(() => calc({...base, isResidential:false, landReliefTarget:'residential'})).toThrow();
        expect(calc(base).bldgAcq).toBe(450000);
    });
    it('30㎡住宅に自動控除せず、適用を選択しても拒否', () => {
        expect(calc({...base, buildingArea:30}).bldgAcq).toBe(450000);
        expect(() => calc({...base, buildingArea:30, housingRelief:'used'})).toThrow();
    });
    it('中古住宅の面積要件はR8.4.1変更、上限240㎡', () => {
        expect(() => calc({...base, buildingArea:45, housingRelief:'used', buildingAcquisitionDate:'2026-03-31'})).toThrow();
        expect(calc({...base, buildingArea:40, housingRelief:'used'}).bldgAcq).toBe(90000);
        expect(calc({...base, buildingArea:240, housingRelief:'used'}).bldgAcq).toBe(90000);
        expect(() => calc({...base, buildingArea:240.01, housingRelief:'used'})).toThrow();
    });
    it('中古建築日・別途確認された自己居住/耐震要件', () => {
        expect(() => calc({...base, housingRelief:'used', buildingDate:'1980-02-30'})).toThrow();
        expect(() => calc({...base, housingRelief:'used', buildingDate:'1980-01-01'})).toThrow();
        expect(calc({...base, housingRelief:'used', buildingDate:'1980-01-01', seismicCertified:true}).buildingDeduction).toBe(3500000);
        expect(calc({...base, housingRelief:'used', buildingDate:'1997-03-31'}).buildingDeduction).toBe(10000000);
        expect(calc({...base, housingRelief:'used', buildingDate:'1997-04-01'}).buildingDeduction).toBe(12000000);
    });
    it('新築と認定長期優良、旧貸家・地域例外', () => {
        const input = {...base, buildingTransactionType:'new_build' as const, housingRelief:'new' as const};
        expect(calc(input).bldgAcq).toBe(90000);
        expect(calc({...input, isLongLifeQuality:true}).bldgAcq).toBe(60000);
        expect(calc({...input, buildingAcquisitionDate:'2026-03-31', buildingArea:40, areaMinimumOverride:'40'}).bldgAcq).toBe(90000);
        expect(() => calc({...input, buildingArea:40, areaMinimumOverride:'50'})).toThrow();
    });
    it('東京都Q14の住宅持分を面積上限後に乗じる', () => {
        const r = calc({...base, resLandValuation:20000000, resLandArea:400, housingRelief:'used', landReliefTarget:'residential', buildingShare:{n:1,d:2}});
        expect(r.landAcq).toBe(225000); expect(r.bldgAcq).toBe(45000);
    });
    it('土地だけでも確認済み住宅の面積・取得持分で軽減', () => {
        expect(calc({...base, includeBuilding:false, resLandValuation:20000000, resLandArea:400, landReliefTarget:'residential', relatedHousingArea:100, relatedHousingShare:{n:1,d:2}}).landAcq).toBe(225000);
    });
    it('土地建物取得の期限超過を拒否', () => {
        expect(() => calc({...base, landAcquisitionDate:'2024-01-01', housingRelief:'used', landReliefTarget:'residential'})).toThrow();
    });
    it('東京都Q15の新築未使用住宅購入例', () => {
        const r = calc({...base, transactionType:'purchase', resLandValuation:72000000, resLandArea:125, buildingValuation:12600000, buildingArea:150, landAcquisitionDate:'2025-05-19', buildingAcquisitionDate:'2025-05-19', buildingDate:'2025-05-19', housingRelief:'new', landReliefTarget:'residential'});
        expect(r.bldgAcq).toBe(18000); expect(r.landAcq).toBe(0);
    });
});
