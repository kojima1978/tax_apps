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
        '取得日別の成立法（令和9年3月31日で3％・宅地等1/2特例終了）による概算。',
        '1区分1取得単位（建物1戸）。免税点・端数処理適用。隣接地合算・複数戸・併用住宅・取得後耐震改修等は対象外。',
    ];
    if (land) messages.push('宅地比準土地は宅地等、土地・住宅持分は共同取得分の合計。');
    if (building && selection.isResidential) messages.push('住宅控除は確認済み要件のみ。新築は県税評価額を使用。');
    return messages.join(' ');
}
