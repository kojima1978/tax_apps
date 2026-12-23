import { useState } from 'react';
import type { AcquisitionBreakdownInput, HousingRelief } from '@/lib/acquisition-breakdown';
import { housingDeduction, parseAcquisitionShare } from '@/lib/acquisition-breakdown';
import { parseDecimalNumber, parseFormattedNumber, formatInputValue } from '@/lib/utils';
import type { TransactionType } from '@/lib/real-estate-tax';
import type { useRealEstateInputs } from './useRealEstateInputs';

export const EMPTY_ACQUISITION_CONDITIONS = {
    landAcquisitionDate: '',
    buildingAcquisitionDate: '',
    newBuildingAcquisitionValuation: '',
    housingRelief: 'none' as HousingRelief,
    seismicCertified: false,
    areaMinimumOverride: 'normal' as AcquisitionBreakdownInput['areaMinimumOverride'],
    landReliefTarget: 'none' as AcquisitionBreakdownInput['landReliefTarget'],
    otherLandArea: '',
    relatedHousingArea: '',
    relatedHousingNumerator: '1',
    relatedHousingDenominator: '1',
    separateLandUnits: false,
};
export type AcquisitionConditions = typeof EMPTY_ACQUISITION_CONDITIONS;
export const SAMPLE_ACQUISITION_CONDITIONS: AcquisitionConditions = {
    ...EMPTY_ACQUISITION_CONDITIONS, landAcquisitionDate: '2026-12-01', buildingAcquisitionDate: '2026-12-01',
    housingRelief: 'used', landReliefTarget: 'residential',
};
export const useAcquisitionConditions = () => useState<AcquisitionConditions>(EMPTY_ACQUISITION_CONDITIONS);

export function buildAcquisitionInput(inputs: ReturnType<typeof useRealEstateInputs>, conditions: AcquisitionConditions, includeLand: boolean, includeBuilding: boolean, landTransactionType: TransactionType, buildingTransactionType: TransactionType): AcquisitionBreakdownInput {
    const { selYear, selMonth, selDay } = inputs;
    return {
        ...conditions,
        includeLand, includeBuilding,
        resLandValuation: parseFormattedNumber(inputs.resLandValuation),
        otherLandValuation: parseFormattedNumber(inputs.otherLandValuation),
        resLandArea: parseDecimalNumber(inputs.resLandArea),
        buildingValuation: parseFormattedNumber(inputs.buildingValuation),
        buildingArea: parseDecimalNumber(inputs.buildingArea),
        otherLandArea: parseDecimalNumber(conditions.otherLandArea),
        relatedHousingArea: parseDecimalNumber(conditions.relatedHousingArea),
        relatedHousingShare: parseAcquisitionShare(conditions.relatedHousingNumerator, conditions.relatedHousingDenominator),
        transactionType: landTransactionType, landTransactionType, buildingTransactionType,
        buildingDate: selYear && selMonth && selDay ? selYear + '-' + selMonth.padStart(2, '0') + '-' + selDay.padStart(2, '0') : '',
        isResidential: inputs.isResidential,
        isLongLifeQuality: inputs.isLongLifeQuality,
        housingRelief: inputs.isResidential ? conditions.housingRelief : 'none',
        landShare: parseAcquisitionShare(inputs.landShareNumerator, inputs.landShareDenominator),
        buildingShare: parseAcquisitionShare(inputs.buildingShareNumerator, inputs.buildingShareDenominator),
    };
}
export function deductionPreview(input: AcquisitionBreakdownInput) {
    try {
        const deduction = housingDeduction(input);
        return { acquisitionDeduction: formatInputValue(deduction), deductionMessage: deduction ? '確認済みの軽減区分により計算' : '要件未確認・対象外の場合は控除なし' };
    } catch (error) {
        return { acquisitionDeduction: '', deductionMessage: (error as Error).message };
    }
}
