import type { TransactionType } from './real-estate-tax';

type AcquisitionSelection = {
    includeLand: boolean;
    includeBuilding: boolean;
    landTransactionType: TransactionType;
    buildingTransactionType: TransactionType;
    isResidential: boolean;
};

/** 資料を渡す前に、現行の概算が自動判定していない条件を伝える。 */
export function acquisitionTaxCaution(selection: AcquisitionSelection): string | null {
    const land = selection.includeLand && selection.landTransactionType !== 'inheritance';
    const building = selection.includeBuilding && selection.buildingTransactionType !== 'inheritance';
    if (!land && !building) return null;

    const messages = [
        '不動産取得税は令和9年3月31日までの税率・特例を前提とした概算です。',
        '取得日による期限判定、免税点および法定の端数処理は未反映です。',
    ];
    if (land) messages.push('宅地比準土地は宅地欄に入力し、住宅用地の軽減要件・住宅持分を確認してください。');
    if (building && selection.isResidential) messages.push('住宅控除の適用要件（自己居住・耐震・床面積等）は別途確認してください。');
    return messages.join(' ');
}
