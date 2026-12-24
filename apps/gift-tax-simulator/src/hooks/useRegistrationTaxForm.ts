import { useState, useEffect, useCallback } from 'react';
import { emptyInheritanceParcel, parseInheritanceParcels, inheritanceParcelError, parseInheritanceShare, validInheritanceShare, type InheritanceParcelDraft } from '@/lib/inheritance-registration';
import {
    calculateRealEstateTax,
    landRegistrationDateError,
    type TaxResults,
} from '@/lib/real-estate-tax';
import { formatInputValue, parseFormattedNumber, parseShare } from '@/lib/utils';
import { validateRealEstateInput, validateResult } from '@/lib/validate-real-estate';
import {
    applyIfPresent,
    saveRealEstateInputs,
    type RealEstateInputs,
} from '@/lib/real-estate-input-storage';
import { REAL_ESTATE_SAMPLE } from '@/lib/real-estate-sample';
import { useRealEstateImport } from './useRealEstateImport';
import { useRealEstateFormBase } from './useRealEstateFormBase';
import { useSampleFill } from './useSampleFill';

export const useRegistrationTaxForm = () => {
    const base = useRealEstateFormBase<TaxResults>();
    const { includeLand, includeBuilding, transactionType, setErrorMsg, setResults } = base;

    // 土地（評価額のみ）
    const [landValuation, setLandValuation] = useState('');
    const [landRegistrationDate, setLandRegistrationDate] = useState('');
    const [inheritanceParcels, setInheritanceParcels] = useState<InheritanceParcelDraft[]>([emptyInheritanceParcel()]);
    const [inheritanceSameApplication, setInheritanceSameApplication] = useState(false);

    const inheritedLand = includeLand && transactionType === 'inheritance';
    const setTransactionType = (type: typeof transactionType) => {
        base.setTransactionType(type);
        setLandRegistrationDate('');
        setInheritanceSameApplication(false);
    };

    // 建物
    const [buildingValuation, setBuildingValuation] = useState('');
    const [isResidential, setIsResidential] = useState(true);
    const [hasHousingCertificate, setHasHousingCertificate] = useState(true);

    // 持ち分
    const [landShareNumerator, setLandShareNumerator] = useState('1');
    const [landShareDenominator, setLandShareDenominator] = useState('1');
    const [buildingShareNumerator, setBuildingShareNumerator] = useState('1');
    const [buildingShareDenominator, setBuildingShareDenominator] = useState('1');

    // 入力が変わったら結果を消さずに「再計算が必要」の印を付ける
    useEffect(() => {
        base.markResultStale();
    }, [
        landValuation, buildingValuation, landRegistrationDate, inheritanceParcels, inheritanceSameApplication,
        isResidential, hasHousingCertificate,
        landShareNumerator, landShareDenominator,
        buildingShareNumerator, buildingShareDenominator,
        base.markResultStale,
    ]);

    // 入力条件をlocalStorageに保存（面積・建築年月日はこのページに無いので持たない）
    useEffect(() => {
        saveRealEstateInputs('registration-tax', {
            landValuation: transactionType === 'inheritance' ? '' : landValuation,
            buildingValuation,
            isResidential,
            hasHousingCertificate,
            landShareNumerator,
            landShareDenominator,
            buildingShareNumerator,
            buildingShareDenominator,
        });
    }, [transactionType, landValuation, buildingValuation, isResidential, hasHousingCertificate,
        landShareNumerator, landShareDenominator, buildingShareNumerator, buildingShareDenominator]);

    // 宅地とその他を区別しないので、引用元が分けて持っていれば合算して受け取る
    const applyLand = useCallback((data: RealEstateInputs) => {
        const total = parseFormattedNumber(data.landValuation) + parseFormattedNumber(data.otherLandValuation ?? '');
        applyIfPresent(setLandValuation, total > 0 ? formatInputValue(total) : '');
        setLandRegistrationDate('');
        applyIfPresent(setLandShareNumerator, data.landShareNumerator);
        applyIfPresent(setLandShareDenominator, data.landShareDenominator);
    }, []);

    const applyBuilding = useCallback((data: RealEstateInputs) => {
        applyIfPresent(setBuildingValuation, data.buildingValuation);
        applyIfPresent(setIsResidential, data.isResidential);
        applyIfPresent(setHasHousingCertificate, data.hasHousingCertificate);
        applyIfPresent(setBuildingShareNumerator, data.buildingShareNumerator);
        applyIfPresent(setBuildingShareDenominator, data.buildingShareDenominator);
    }, []);

    const importFrom = useRealEstateImport(applyLand, applyBuilding);

    const resetForm = useCallback(() => {
        base.resetBase();
        setLandValuation('');
        setLandRegistrationDate('');
        setInheritanceParcels([emptyInheritanceParcel()]);
        setInheritanceSameApplication(false);
        setBuildingValuation('');
        setIsResidential(true);
        setHasHousingCertificate(true);
        setLandShareNumerator('1');
        setLandShareDenominator('1');
        setBuildingShareNumerator('1');
        setBuildingShareDenominator('1');
    }, [base.resetBase]);

    const calculateTax = useCallback(() => {
        setErrorMsg('');
        const landVal = inheritedLand ? 0 : parseFormattedNumber(landValuation);
        const bldgVal = parseFormattedNumber(buildingValuation);

        const validation = validateRealEstateInput(
            inheritedLand || (includeLand && landVal > 0),
            includeBuilding && bldgVal > 0,
            [landVal, bldgVal],
        );
        if (!validation.ok) {
            setErrorMsg(validation.error);
            setResults(null);
            return;
        }

        const dateError = landRegistrationDateError(transactionType, inheritedLand || (includeLand && landVal > 0), landRegistrationDate);
        if (dateError) {
            setErrorMsg(dateError);
            setResults(null);
            return;
        }

        const parcels = parseInheritanceParcels(inheritanceParcels);
        if (inheritedLand) {
            const parcelError = inheritanceParcelError(parcels);
            if (parcelError) { setErrorMsg(parcelError); setResults(null); return; }
        }
        const sameApplication = inheritedLand && includeBuilding && inheritanceSameApplication;
        const strictBuildingShare = parseInheritanceShare(buildingShareNumerator, buildingShareDenominator);
        if (includeBuilding && transactionType === 'inheritance' && (!validInheritanceShare(strictBuildingShare) || bldgVal <= 0)) {
            setErrorMsg('相続する建物の評価額と取得持分を入力してください。'); setResults(null); return;
        }
        const result = calculateRealEstateTax({
            landRegistrationDate,
            inheritanceLandParcels: inheritedLand ? parcels : undefined,
            inheritanceSameApplication: sameApplication,
            includeLand,
            includeBuilding,
            landValuation: landVal,
            buildingValuation: bldgVal,
            transactionType,
            isResidential,
            hasHousingCertificate,
            landShare: parseShare(landShareNumerator, landShareDenominator),
            buildingShare: includeBuilding && transactionType === 'inheritance' ? strictBuildingShare : parseShare(buildingShareNumerator, buildingShareDenominator),
        });

        const resultError = validateResult(result.totalReg);
        if (resultError) {
            setErrorMsg(resultError);
            setResults(null);
            return;
        }
        setResults({ ...result, total: result.totalReg });
    }, [
        includeLand, includeBuilding, landValuation, buildingValuation,
        transactionType, isResidential, hasHousingCertificate, landRegistrationDate, inheritanceParcels, inheritanceSameApplication, inheritedLand,
        landShareNumerator, landShareDenominator,
        buildingShareNumerator, buildingShareDenominator,
    ]);

    const fillSample = useSampleFill(calculateTax);

    // 不動産取得税ページと同じ物件を入れる（取り込みを試しても金額が食い違わない）
    const handleSample = useCallback(() => fillSample(() => {
        base.setTransactionType('gift');
        base.setIncludeLand(true);
        base.setIncludeBuilding(true);
        setLandValuation(REAL_ESTATE_SAMPLE.landValuation);
        setLandRegistrationDate('');
        setInheritanceParcels([emptyInheritanceParcel()]);
        setInheritanceSameApplication(false);
        setBuildingValuation(REAL_ESTATE_SAMPLE.buildingValuation);
        setIsResidential(true);
        setHasHousingCertificate(true);
        setLandShareNumerator('1');
        setLandShareDenominator('1');
        setBuildingShareNumerator('1');
        setBuildingShareDenominator('1');
    }), [fillSample, base.setTransactionType, base.setIncludeLand, base.setIncludeBuilding]);

    return {
        ...base, setTransactionType,
        landValuation, setLandValuation,
        landRegistrationDate, setLandRegistrationDate,
        inheritedLand, inheritanceParcels, setInheritanceParcels, inheritanceSameApplication, setInheritanceSameApplication,
        buildingValuation, setBuildingValuation,
        isResidential, setIsResidential,
        hasHousingCertificate, setHasHousingCertificate,
        landShareNumerator, setLandShareNumerator,
        landShareDenominator, setLandShareDenominator,
        buildingShareNumerator, setBuildingShareNumerator,
        buildingShareDenominator, setBuildingShareDenominator,
        calculateTax,
        resetForm,
        handleSample,
        importFrom,
    };
};
