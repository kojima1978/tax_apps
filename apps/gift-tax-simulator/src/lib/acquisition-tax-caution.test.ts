import { describe, expect, it } from 'vitest';
import { acquisitionTaxCaution } from './acquisition-tax-caution';

const base = { includeLand: true, includeBuilding: true, landTransactionType: 'gift' as const, buildingTransactionType: 'gift' as const, isResidential: true };

describe('不動産取得税の概算前提表示', () => {
    it('土地・住宅を選ぶと期限、免税点と軽減の注意事項を示す', () => {
        const text = acquisitionTaxCaution(base);
        expect(text).toContain('令和9年3月31日');
        expect(text).toContain('免税点');
        expect(text).toContain('宅地比準土地');
        expect(text).toContain('住宅持分');
        expect(text).toContain('住宅控除');
    });
    it('混在時は課税対象の注意事項だけを出す', () => {
        const text = acquisitionTaxCaution({ ...base, landTransactionType: 'inheritance' });
        expect(text).toContain('住宅控除');
        expect(text).not.toContain('宅地比準土地');
        const land = acquisitionTaxCaution({ ...base, buildingTransactionType: 'inheritance' });
        expect(land).toContain('住宅持分');
        expect(land).not.toContain('住宅控除');
    });
    it('相続のみ・対象未選択なら出さない', () => {
        expect(acquisitionTaxCaution({ ...base, landTransactionType: 'inheritance', buildingTransactionType: 'inheritance' })).toBeNull();
        expect(acquisitionTaxCaution({ ...base, includeLand: false, includeBuilding: false })).toBeNull();
    });
    it('非住宅のみでは住宅控除の説明を出さない', () => {
        const text = acquisitionTaxCaution({ ...base, includeLand: false, isResidential: false });
        expect(text).toContain('免税点');
        expect(text).not.toContain('住宅控除');
    });
});
