import { useEffect, useCallback } from 'react';
import {
    calculateAcquisitionBreakdown,
    type AcquisitionResults,
} from '@/lib/acquisition-breakdown';
import { parseFormattedNumber } from '@/lib/utils';
import { validateRealEstateInput, validateResult } from '@/lib/validate-real-estate';
import { useRealEstateFormBase } from './useRealEstateFormBase';
import { useRealEstateInputs } from './useRealEstateInputs';
import { useRealEstateInputSync } from './useRealEstateInputSync';
import { useSampleFill } from './useSampleFill';
import { useAcquisitionConditions, buildAcquisitionInput, deductionPreview, EMPTY_ACQUISITION_CONDITIONS, SAMPLE_ACQUISITION_CONDITIONS } from './useAcquisitionConditions';
import { validateAcquisitionInput } from '@/lib/acquisition-breakdown';

export type { AcquisitionResults };

export const useAcquisitionTaxForm = () => {
    const base = useRealEstateFormBase<AcquisitionResults>();
    const { transactionType, includeLand, includeBuilding, setErrorMsg, setResults } = base;
    const inputs = useRealEstateInputs();

    const [conditions, setConditions] = useAcquisitionConditions();
    const acqInput = buildAcquisitionInput(inputs, conditions, includeLand, includeBuilding, transactionType, transactionType);
    const deduction = deductionPreview(acqInput);

    // 入力が変わったら結果を消さずに「再計算が必要」の印を付ける
    useEffect(() => {
        base.markResultStale();
    }, [
        inputs.resLandValuation, inputs.resLandArea, inputs.otherLandValuation,
        inputs.buildingValuation, inputs.buildingArea, inputs.isResidential, inputs.isLongLifeQuality,
        inputs.landShareNumerator, inputs.landShareDenominator,
        inputs.buildingShareNumerator, inputs.buildingShareDenominator,
        inputs.selYear, inputs.selMonth, inputs.selDay,
        conditions, base.markResultStale,
    ]);

    // 入力条件の保存と、他ページからの引用
    const importInputs = useRealEstateInputSync('acquisition-tax', inputs);
    const importFrom: typeof importInputs = (page, field) => {
        setConditions(EMPTY_ACQUISITION_CONDITIONS);
        importInputs(page, field);
    };

    const resetForm = useCallback(() => {
        base.resetBase();
        inputs.resetInputs();
        setConditions(EMPTY_ACQUISITION_CONDITIONS);
    }, [base.resetBase, inputs.resetInputs]);

    const calculateTax = useCallback(() => {
        setErrorMsg('');
        const resVal = parseFormattedNumber(inputs.resLandValuation);
        const otherVal = parseFormattedNumber(inputs.otherLandValuation);
        const bldgVal = parseFormattedNumber(inputs.buildingValuation);

        const validation = validateRealEstateInput(
            includeLand && (resVal > 0 || otherVal > 0),
            includeBuilding && bldgVal > 0,
            [resVal, otherVal, bldgVal],
        );
        if (!validation.ok) {
            setErrorMsg(validation.error);
            setResults(null);
            return;
        }

        const acqError = validateAcquisitionInput(acqInput);
        if (acqError) { setErrorMsg(acqError); setResults(null); return; }

        const breakdown = calculateAcquisitionBreakdown(acqInput);

        const resultError = validateResult(breakdown.total);
        if (resultError) {
            setErrorMsg(resultError);
            setResults(null);
            return;
        }
        setResults(breakdown);
    }, [
        includeLand, includeBuilding,
        inputs.resLandValuation, inputs.resLandArea,
        inputs.otherLandValuation,
        inputs.buildingValuation, inputs.buildingArea,
        transactionType, inputs.isResidential, inputs.isLongLifeQuality,
        conditions, inputs.selYear, inputs.selMonth, inputs.selDay,
        inputs.landShareNumerator, inputs.landShareDenominator,
        inputs.buildingShareNumerator, inputs.buildingShareDenominator,
    ]);

    const fillSample = useSampleFill(calculateTax);

    const handleSample = useCallback(() => fillSample(() => {
        base.setTransactionType('gift');
        base.setIncludeLand(true);
        base.setIncludeBuilding(true);
        inputs.applySample();
        setConditions(SAMPLE_ACQUISITION_CONDITIONS);
    }), [
        fillSample,
        base.setTransactionType, base.setIncludeLand, base.setIncludeBuilding,
        inputs.applySample,
    ]);

    return {
        ...base,
        ...inputs,
        ...deduction, conditions, setConditions,
        calculateTax,
        resetForm,
        handleSample,
        importFrom,
    };
};
