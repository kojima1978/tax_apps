import { useState, useEffect, useCallback } from 'react';
import { emptyInheritanceParcel, parseInheritanceParcels, inheritanceParcelError, parseInheritanceShare, validInheritanceShare, type InheritanceParcelDraft } from '@/lib/inheritance-registration';
import { calculateRealEstateTax, landRegistrationDateError, type TaxResults, type TransactionType } from '@/lib/real-estate-tax';
import { calculateAcquisitionBreakdown, type AcquisitionResults } from '@/lib/acquisition-breakdown';
import { parseFormattedNumber, parseShare } from '@/lib/utils';
import { validateRealEstateInput, validateResult } from '@/lib/validate-real-estate';
import { useRealEstateFormBase } from './useRealEstateFormBase';
import { useRealEstateInputs } from './useRealEstateInputs';
import { useRealEstateInputSync } from './useRealEstateInputSync';
import { useSampleFill } from './useSampleFill';
import { useAcquisitionConditions, buildAcquisitionInput, deductionPreview, EMPTY_ACQUISITION_CONDITIONS, SAMPLE_ACQUISITION_CONDITIONS } from './useAcquisitionConditions';
import { validateAcquisitionInput } from '@/lib/acquisition-breakdown';
import type { TokushimaBuildingStructure, TokushimaBuildingUse } from '@/lib/tokushima-new-building';

/** 同じ物件に対する不動産取得税と登録免許税を並べて持つ */
export type RealEstateSummaryResults = {
    acquisition: AcquisitionResults;
    registration: TaxResults;
    total: number;
};

/**
 * 不動産取得税と登録免許税を1つの入力からまとめて計算する。
 * 税額の中身は各ページと同じ関数（calculateAcquisitionBreakdown / calculateRealEstateTax）を
 * 呼ぶだけなので、こちらだけ金額が食い違うことはない。
 */
export const useRealEstateSummaryForm = () => {
    const base = useRealEstateFormBase<RealEstateSummaryResults>();
    const { includeLand, includeBuilding, setErrorMsg, setResults } = base;
    const [landTransactionType, setLandTransactionTypeState] = useState<TransactionType>('gift');
    const [buildingTransactionType, setBuildingTransactionTypeState] = useState<TransactionType>('gift');
    const [newBuildingUse, setNewBuildingUse] = useState<TokushimaBuildingUse>('residence');
    const [newBuildingStructure, setNewBuildingStructure] = useState<TokushimaBuildingStructure>('wood');
    const inputs = useRealEstateInputs();

    // 登録免許税だけが使う条件
    const [hasHousingCertificate, setHasHousingCertificate] = useState(true);
    const [landRegistrationDate, setLandRegistrationDate] = useState('');
    const [inheritanceParcels, setInheritanceParcels] = useState<InheritanceParcelDraft[]>([emptyInheritanceParcel()]);
    const [inheritanceSameApplication, setInheritanceSameApplication] = useState(false);

    const setLandTransactionType = (type: TransactionType) => {
        setLandTransactionTypeState(type);
        setLandRegistrationDate('');
        setInheritanceSameApplication(false);
        base.markResultStale();
    };
    const setBuildingTransactionType = (type: TransactionType) => {
        setBuildingTransactionTypeState(type);
        setInheritanceSameApplication(false);
        base.markResultStale();
    };
    const inheritedLand = includeLand && landTransactionType === 'inheritance';
    const [conditions, setConditions] = useAcquisitionConditions();
    const acqInput = buildAcquisitionInput(inputs, conditions, includeLand, includeBuilding, landTransactionType, buildingTransactionType);
    // 相続土地の取得税は全筆非課税。別の土地評価額を合成せず、取得税の土地計算から除外する。
    if (landTransactionType === 'inheritance') {
        acqInput.includeLand = false;
        acqInput.resLandValuation = 0;
        acqInput.otherLandValuation = 0;
    }
    if (buildingTransactionType === 'new_build') acqInput.buildingValuation = parseFormattedNumber(conditions.newBuildingAcquisitionValuation);
    const deduction = deductionPreview(acqInput);

    // 入力条件の保存と、他ページからの引用。住宅用家屋証明書も運ぶ
    const importInputs = useRealEstateInputSync('real-estate-summary', inputs, {
        hasHousingCertificate,
        setHasHousingCertificate,
    }, landTransactionType === 'inheritance');

    const importFrom: typeof importInputs = (page, field) => {
        setConditions(EMPTY_ACQUISITION_CONDITIONS);
        if (field === 'land') {
            if (landTransactionType === 'inheritance') return;
            setLandRegistrationDate('');
        }
        importInputs(page, field);
    };

    // 入力が変わったら結果を消さずに「再計算が必要」の印を付ける
    useEffect(() => {
        base.markResultStale();
    }, [
        inputs.resLandValuation, inputs.resLandArea, inputs.otherLandValuation,
        inputs.buildingValuation, inputs.buildingArea, inputs.isResidential, inputs.isLongLifeQuality,
        inputs.landShareNumerator, inputs.landShareDenominator,
        inputs.buildingShareNumerator, inputs.buildingShareDenominator,
        inputs.selYear, inputs.selMonth, inputs.selDay,
        hasHousingCertificate, landRegistrationDate,
        landTransactionType, buildingTransactionType, inheritanceParcels, inheritanceSameApplication,
        conditions, base.markResultStale,
    ]);

    const resetForm = useCallback(() => {
        base.resetBase();
        inputs.resetInputs();
        setLandTransactionTypeState('gift');
        setBuildingTransactionTypeState('gift');
        setNewBuildingUse('residence');
        setNewBuildingStructure('wood');
        setHasHousingCertificate(true);
        setLandRegistrationDate('');
        setInheritanceParcels([emptyInheritanceParcel()]);
        setInheritanceSameApplication(false);
        setConditions(EMPTY_ACQUISITION_CONDITIONS);
    }, [base.resetBase, inputs.resetInputs]);

    const calculateTax = useCallback(() => {
        setErrorMsg('');
        const resVal = inheritedLand ? 0 : parseFormattedNumber(inputs.resLandValuation);
        const otherVal = inheritedLand ? 0 : parseFormattedNumber(inputs.otherLandValuation);
        const bldgVal = parseFormattedNumber(inputs.buildingValuation);

        const validation = validateRealEstateInput(
            inheritedLand || (includeLand && (resVal > 0 || otherVal > 0)),
            includeBuilding && bldgVal > 0,
            [resVal, otherVal, bldgVal],
        );
        if (!validation.ok) {
            setErrorMsg(validation.error);
            setResults(null);
            return;
        }

        const dateError = landRegistrationDateError(landTransactionType, inheritedLand || (includeLand && (resVal > 0 || otherVal > 0)), landRegistrationDate);
        if (dateError) {
            setErrorMsg(dateError);
            setResults(null);
            return;
        }

        if (includeBuilding && buildingTransactionType === 'new_build' && (bldgVal <= 0 || acqInput.buildingValuation <= 0)) {
            setErrorMsg('新築建物の登録免許税用評価額と県税評価額（不動産取得税用）を両方入力してください。'); setResults(null); return;
        }
        const parcels = parseInheritanceParcels(inheritanceParcels);
        if (inheritedLand) {
            const parcelError = inheritanceParcelError(parcels);
            if (parcelError) { setErrorMsg(parcelError); setResults(null); return; }
        }
        const sameApplication = inheritedLand && includeBuilding && buildingTransactionType === 'inheritance' && inheritanceSameApplication;
        const strictBuildingShare = parseInheritanceShare(inputs.buildingShareNumerator, inputs.buildingShareDenominator);
        if (includeBuilding && buildingTransactionType === 'inheritance' && (!validInheritanceShare(strictBuildingShare) || bldgVal <= 0)) {
            setErrorMsg('相続する建物の評価額と取得持分を入力してください。'); setResults(null); return;
        }
        const acqError = validateAcquisitionInput(acqInput);
        if (acqError) { setErrorMsg(acqError); setResults(null); return; }

        const landShare = parseShare(inputs.landShareNumerator, inputs.landShareDenominator);
        const buildingShare = parseShare(inputs.buildingShareNumerator, inputs.buildingShareDenominator);

        const acquisition = calculateAcquisitionBreakdown(acqInput);
        if (inheritedLand) acquisition.process.landAcq.push('相続により土地全筆非課税（0円）');

        // 売買・贈与の土地は合算、相続土地は一筆ごとに免税判定して課税土地のみ合算。
        const registration = calculateRealEstateTax({
            landRegistrationDate,
            inheritanceLandParcels: inheritedLand ? parcels : undefined,
            inheritanceSameApplication: sameApplication,
            includeLand,
            includeBuilding,
            landValuation: resVal + otherVal,
            buildingValuation: bldgVal,
            transactionType: landTransactionType,
            landTransactionType,
            buildingTransactionType,
            isResidential: inputs.isResidential,
            hasHousingCertificate,
            landShare,
            buildingShare: includeBuilding && buildingTransactionType === 'inheritance' ? strictBuildingShare : buildingShare,
        });

        const total = acquisition.total + registration.totalReg;
        const resultError = validateResult(total);
        if (resultError) {
            setErrorMsg(resultError);
            setResults(null);
            return;
        }
        setResults({ acquisition, registration, total });
    }, [
        includeLand, includeBuilding,
        inputs.resLandValuation, inputs.resLandArea,
        inputs.otherLandValuation,
        inputs.buildingValuation, inputs.buildingArea,
        landTransactionType, buildingTransactionType,
        inputs.isResidential, inputs.isLongLifeQuality,
        conditions, inputs.selYear, inputs.selMonth, inputs.selDay,
        inputs.landShareNumerator, inputs.landShareDenominator,
        inputs.buildingShareNumerator, inputs.buildingShareDenominator,
        hasHousingCertificate, landRegistrationDate, inheritanceParcels, inheritanceSameApplication, inheritedLand,
    ]);

    const fillSample = useSampleFill(calculateTax);

    const handleSample = useCallback(() => fillSample(() => {
        setLandTransactionTypeState('gift');
        setBuildingTransactionTypeState('gift');
        setNewBuildingUse('residence');
        setNewBuildingStructure('wood');
        base.setIncludeLand(true);
        base.setIncludeBuilding(true);
        inputs.applySample();
        setConditions(SAMPLE_ACQUISITION_CONDITIONS);
        setHasHousingCertificate(true);
        setLandRegistrationDate('');
        setInheritanceParcels([emptyInheritanceParcel()]);
        setInheritanceSameApplication(false);
    }), [
        fillSample,
        base.setIncludeLand, base.setIncludeBuilding,
        inputs.applySample,
    ]);

    return {
        ...base,
        ...inputs,
        landTransactionType, setLandTransactionType,
        buildingTransactionType, setBuildingTransactionType,
        newBuildingUse, setNewBuildingUse,
        newBuildingStructure, setNewBuildingStructure,
        hasHousingCertificate, setHasHousingCertificate,
        landRegistrationDate, setLandRegistrationDate,
        inheritedLand, inheritanceParcels, setInheritanceParcels, inheritanceSameApplication, setInheritanceSameApplication,
        ...deduction, conditions, setConditions,
        calculateTax,
        resetForm,
        handleSample,
        importFrom,
    };
};
