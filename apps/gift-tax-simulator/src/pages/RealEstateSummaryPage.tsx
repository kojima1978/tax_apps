import { useMemo } from 'react';
import { AcquisitionLandConditions, AcquisitionBuildingConditions } from '@/components/acquisition-tax/AcquisitionConditions';
import { acquisitionTaxCaution } from '@/lib/acquisition-tax-caution';
import LandRegistrationDateInput from '@/components/shared/LandRegistrationDateInput';
import InheritanceLandInput from '@/components/shared/InheritanceLandInput';
import { isLandSale } from '@/lib/real-estate-tax';
import LandInput from '@/components/acquisition-tax/LandInput';
import BuildingInput from '@/components/acquisition-tax/BuildingInput';
import RealEstatePageLayout from '@/components/shared/RealEstatePageLayout';
import AcquisitionTaxReference from '@/components/acquisition-tax/TaxReference';
import RegistrationTaxReference from '@/components/registration-tax/TaxReference';
import TokushimaNewBuildingEstimator from '@/components/shared/TokushimaNewBuildingEstimator';
import {
    areaRow, buildingDateRow, compactRows, flagRow, inheritanceLandRows, landRegistrationDateRow, shareRow, usageRow, yenRow, yesNoRow,
} from '@/lib/print-conditions';
import { acquisitionResultGroups, registrationResultGroups, shareNoteText } from '@/lib/real-estate-result';
import { formatInputValue, formatYen } from '@/lib/utils';
import {
    getTokushimaBuildingStructureLabel,
    getTokushimaBuildingUseLabel,
    getTokushimaUnitPrice,
} from '@/lib/tokushima-new-building';
import { useRealEstateSummaryForm } from '@/hooks/useRealEstateSummaryForm';

/**
 * 同じ物件の不動産取得税と登録免許税を1回の入力で出し、計算過程まで A4横1枚に並べて印刷する。
 * 個別ページ（/acquisition-tax・/registration-tax）は片方だけ渡したいとき用に残してある。
 */
export default function RealEstateSummaryPage() {
    const form = useRealEstateSummaryForm();

    const assetTransactionTypes = useMemo(() => ({
        land: form.landTransactionType,
        setLand: form.setLandTransactionType,
        building: form.buildingTransactionType,
        setBuilding: form.setBuildingTransactionType,
    }), [
        form.landTransactionType,
        form.setLandTransactionType,
        form.buildingTransactionType,
        form.setBuildingTransactionType,
    ]);

    const shareNote = useMemo(() => shareNoteText(
        form.inheritedLand ? '1' : form.landShareNumerator, form.inheritedLand ? '1' : form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ), [
        form.inheritedLand, form.landShareNumerator, form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    const resultSections = useMemo(() => form.results ? [
        {
            key: 'acquisition',
            title: '不動産取得税',
            groups: acquisitionResultGroups(form.results.acquisition, {
                includeLand: form.includeLand,
                includeBuilding: form.includeBuilding,
                inheritanceLand: form.inheritedLand,
                hasResLand: !!form.resLandValuation,
                hasOtherLand: !!form.otherLandValuation,
            }),
            // 枠の見出しが税名なので、枠の中は「小計」。総額は下の re-grand-total に出す
            totalLabel: '小計',
            totalValue: form.results.acquisition.totalAcq,
            shareNote,
            details: { results: form.results.acquisition, taxType: 'acquisition' as const },
        },
        {
            key: 'registration',
            title: '登録免許税',
            groups: registrationResultGroups(form.results.registration, form.includeLand, form.includeBuilding),
            totalLabel: '小計',
            totalValue: form.results.registration.totalReg,
            shareNote,
            details: { results: form.results.registration, taxType: 'registration' as const },
        },
    ] : [], [
        form.results, form.includeLand, form.includeBuilding,
        form.resLandValuation, form.otherLandValuation, form.inheritedLand, shareNote,
    ]);

    // 2税の総額。この画面の本題なので枠の下に1行で置く
    const resultFooter = form.results ? (
        <div className="re-grand-total">
            <span>不動産取得税 ＋ 登録免許税</span>
            <span className="total-value">{formatYen(form.results.total)}</span>
        </div>
    ) : undefined;

    // 印刷用の入力条件。選択していない対象・未入力欄は行ごと落とす
    const printConditionGroups = useMemo(() => [
        {
            title: '土地',
            rows: form.includeLand ? form.inheritedLand ? inheritanceLandRows(form.landRegistrationDate, form.inheritanceParcels.length, form.includeBuilding && form.buildingTransactionType === 'inheritance', form.inheritanceSameApplication) : compactRows([
                form.landTransactionType !== 'inheritance' && form.conditions.landAcquisitionDate ? { label: '土地取得日', value: form.conditions.landAcquisitionDate } : null,
                form.landTransactionType !== 'inheritance' ? { label: '住宅用地減額', value: form.conditions.landReliefTarget === 'none' ? 'なし・未確認' : form.conditions.landReliefTarget === 'residential' ? '宅地等（確認済）' : 'その他（確認済）' } : null,
                form.conditions.landReliefTarget === 'other' ? areaRow('その他 土地面積', form.conditions.otherLandArea) : null,
                !form.includeBuilding && form.conditions.landReliefTarget !== 'none' ? { label: '対象住宅', value: form.conditions.relatedHousingArea + '㎡、取得持分 ' + form.conditions.relatedHousingNumerator + '/' + form.conditions.relatedHousingDenominator } : null,
                yenRow('宅地等 固定資産税評価額', form.resLandValuation),
                areaRow('宅地 土地面積', form.resLandArea),
                yenRow('その他 固定資産税評価額', form.otherLandValuation),
                landRegistrationDateRow(form.landTransactionType, form.landRegistrationDate),
                shareRow(form.landShareNumerator, form.landShareDenominator),
            ]) : [],
        },
        {
            title: '建物',
            rows: form.includeBuilding ? compactRows([
                form.buildingTransactionType !== 'inheritance' && form.conditions.buildingAcquisitionDate ? { label: '建物取得日', value: form.conditions.buildingAcquisitionDate } : null,
                form.buildingTransactionType !== 'inheritance' && form.isResidential ? { label: '住宅控除区分', value: form.conditions.housingRelief === 'none' ? 'なし・未確認' : form.conditions.housingRelief === 'new' ? '新築（確認済）' : '中古（確認済）' } : null,
                yenRow(form.buildingTransactionType === 'new_build' ? '登録免許税用評価額' : '固定資産税評価額', form.buildingValuation),
                form.buildingTransactionType === 'new_build' ? yenRow('不動産取得税用県税評価額', form.conditions.newBuildingAcquisitionValuation) : null,
                areaRow('建物床面積', form.buildingArea),
                form.buildingTransactionType === 'new_build'
                    ? { label: '概算基準', value: '徳島地方法務局 令和6年度' }
                    : null,
                form.buildingTransactionType === 'new_build'
                    ? { label: '建物用途', value: getTokushimaBuildingUseLabel(form.newBuildingUse) }
                    : null,
                form.buildingTransactionType === 'new_build'
                    ? { label: '建物構造', value: getTokushimaBuildingStructureLabel(form.newBuildingStructure) }
                    : null,
                form.buildingTransactionType === 'new_build'
                    ? {
                        label: '認定基準単価',
                        value: `${formatInputValue(getTokushimaUnitPrice(
                            form.newBuildingUse,
                            form.newBuildingStructure,
                        ))} 円/㎡`,
                    }
                    : null,
                buildingDateRow(form.selYear, form.selMonth, form.selDay),
                usageRow(form.isResidential),
                // 登録免許税の税率が変わるので「なし」も紙に残す
                form.isResidential ? yesNoRow('住宅用家屋証明書', form.hasHousingCertificate) : null,
                flagRow('認定長期優良住宅', form.isResidential && form.conditions.housingRelief === 'new' && form.isLongLifeQuality),
                flagRow('旧耐震適合証明', form.isResidential && form.conditions.housingRelief === 'used' && form.conditions.seismicCertified),
                form.isResidential ? yenRow('建物不動産取得税の控除額', form.acquisitionDeduction) : null,
                shareRow(form.buildingShareNumerator, form.buildingShareDenominator),
            ]) : [],
        },
    ], [
        form.conditions, form.includeLand, form.resLandValuation, form.resLandArea, form.otherLandValuation,
        form.landShareNumerator, form.landShareDenominator,
        form.landTransactionType, form.landRegistrationDate, form.inheritedLand, form.inheritanceParcels, form.inheritanceSameApplication,
        form.includeBuilding, form.buildingValuation, form.buildingArea,
        form.buildingTransactionType, form.newBuildingUse, form.newBuildingStructure,
        form.selYear, form.selMonth, form.selDay,
        form.isResidential, form.hasHousingCertificate, form.isLongLifeQuality, form.acquisitionDeduction,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    const acquisitionCaution = acquisitionTaxCaution({
        includeLand: form.includeLand, includeBuilding: form.includeBuilding,
        landTransactionType: form.landTransactionType, buildingTransactionType: form.buildingTransactionType,
        isResidential: form.isResidential,
    });

    const inputNotice = useMemo(() => {
        const notices = [];
        if (acquisitionCaution) notices.push(<p key="acq-condition" className="notice-warning no-print">{acquisitionCaution}</p>);
        const inheritedTargets = [
            form.includeLand && form.landTransactionType === 'inheritance' ? '土地' : '',
            form.includeBuilding && form.buildingTransactionType === 'inheritance' ? '建物' : '',
        ].filter(Boolean).join('・');
        if (inheritedTargets) {
            notices.push(
                <p key="inh" className="notice-primary">
                    ※ {inheritedTargets}は相続による取得のため、不動産取得税は非課税です（登録免許税は免税要件を別に判定）。
                </p>,
            );
        }
        return notices.length > 0 ? <>{notices}</> : undefined;
    }, [
        form.includeLand, form.includeBuilding,
        form.landTransactionType, form.buildingTransactionType,
        acquisitionCaution,
    ]);

    return (
        <RealEstatePageLayout
            className="real-estate-summary"
            transactionType={form.landTransactionType}
            setTransactionType={form.setLandTransactionType}
            assetTransactionTypes={assetTransactionTypes}
            includeLand={form.includeLand}
            setIncludeLand={form.setIncludeLand}
            includeBuilding={form.includeBuilding}
            setIncludeBuilding={form.setIncludeBuilding}
            inputNotice={inputNotice}
            importConfig={{
                sources: ['acquisition-tax', 'registration-tax'],
                fields: form.landTransactionType === 'inheritance' ? ['building'] : undefined,
                onImport: form.importFrom,
            }}
            inputColumns={
                <>
                    {form.landTransactionType === 'inheritance' ? <InheritanceLandInput
                        enabled={form.includeLand} onEnable={() => form.setIncludeLand(true)}
                        rows={form.inheritanceParcels} setRows={form.setInheritanceParcels}
                        date={form.landRegistrationDate} setDate={form.setLandRegistrationDate}
                        bothInherited={form.includeBuilding && form.buildingTransactionType === 'inheritance'} sameApplication={form.inheritanceSameApplication}
                        setSameApplication={form.setInheritanceSameApplication}
                    /> : <LandInput
                        disabled={!form.includeLand}
                        onEnable={() => form.setIncludeLand(true)}
                        resValuation={form.resLandValuation}
                        resArea={form.resLandArea}
                        otherValuation={form.otherLandValuation}
                        onResValuationChange={(e) => form.handleFormattedInput(e, form.setResLandValuation)}
                        onResAreaChange={(e) => form.handleDecimalInput(e, form.setResLandArea)}
                        onOtherValuationChange={(e) => form.handleFormattedInput(e, form.setOtherLandValuation)}
                        shareNumerator={form.landShareNumerator}
                        shareDenominator={form.landShareDenominator}
                        onShareNumeratorChange={form.setLandShareNumerator}
                        onShareDenominatorChange={form.setLandShareDenominator}
                    >
                        {form.includeLand && <AcquisitionLandConditions conditions={form.conditions} setConditions={form.setConditions}
                            includeBuilding={form.includeBuilding} transactionType={form.landTransactionType} isResidential={form.isResidential}
                            bothLandTypes={!!form.resLandValuation && !!form.otherLandValuation} />}
                        {isLandSale(form.landTransactionType) && form.includeLand && (
                            <LandRegistrationDateInput value={form.landRegistrationDate} onChange={form.setLandRegistrationDate} />
                        )}
                    </LandInput>}
                    <BuildingInput
                        disabled={!form.includeBuilding}
                        onEnable={() => form.setIncludeBuilding(true)}
                        valuation={form.buildingValuation}
                        area={form.buildingArea}
                        yearInput={form.yearInput}
                        yearError={form.yearError}
                        yearHint={form.yearHint}
                        selMonth={form.selMonth}
                        selDay={form.selDay}
                        isResidential={form.isResidential}
                        isLongLifeQuality={form.isLongLifeQuality}
                        showLongLife={form.conditions.housingRelief === 'new'}
                        acquisitionDeduction={form.acquisitionDeduction}
                        deductionMessage={form.deductionMessage}
                        yearOptions={form.yearOptions}
                        transactionType={form.buildingTransactionType}
                        onValuationChange={(e) => form.handleFormattedInput(e, form.setBuildingValuation)}
                        onAreaChange={(e) => form.handleDecimalInput(e, form.setBuildingArea)}
                        setYearInput={form.setYearInput}
                        setSelMonth={form.setSelMonth}
                        setSelDay={form.setSelDay}
                        setIsResidential={form.setIsResidential}
                        setIsLongLifeQuality={form.setIsLongLifeQuality}
                        shareNumerator={form.buildingShareNumerator}
                        shareDenominator={form.buildingShareDenominator}
                        onShareNumeratorChange={form.setBuildingShareNumerator}
                        onShareDenominatorChange={form.setBuildingShareDenominator}
                    >
                        {form.includeBuilding && <AcquisitionBuildingConditions conditions={form.conditions} setConditions={form.setConditions}
                            includeBuilding={form.includeBuilding} transactionType={form.buildingTransactionType} isResidential={form.isResidential} buildingYear={form.selYear} />}
                        {form.includeBuilding && form.buildingTransactionType === 'new_build' && (
                            <div className="input-item">
                                <label>不動産取得税用の県税評価額<input inputMode="numeric" value={form.conditions.newBuildingAcquisitionValuation} onChange={e => form.setConditions(p => ({...p, newBuildingAcquisitionValuation: formatInputValue(e.target.value)}))}/></label>
                                <small>法務局の認定価格とは別。県税評価額またはその見込額を入力。</small>
                            </div>
                        )}
                        {form.buildingTransactionType === 'new_build' && (
                            <TokushimaNewBuildingEstimator
                                area={form.buildingArea}
                                buildingUse={form.newBuildingUse}
                                structure={form.newBuildingStructure}
                                setBuildingUse={form.setNewBuildingUse}
                                setStructure={form.setNewBuildingStructure}
                                onApply={(value) => form.setBuildingValuation(formatInputValue(value))}
                                disabled={!form.includeBuilding}
                            />
                        )}
                        {form.isResidential && (
                            <div className="input-item">
                                <label className="checkbox-label">
                                    <input
                                        type="checkbox"
                                        checked={form.hasHousingCertificate}
                                        onChange={(e) => form.setHasHousingCertificate(e.target.checked)}
                                        disabled={!form.includeBuilding}
                                    />
                                    住宅用家屋証明書あり
                                </label>
                                <small className="text-primary">※登録免許税の税率に影響</small>
                            </div>
                        )}
                    </BuildingInput>
                </>
            }
            printConditionGroups={printConditionGroups}
            onCalculate={form.calculateTax}
            onSample={form.handleSample}
            onReset={form.resetForm}
            errorMsg={form.errorMsg}
            resultSections={resultSections}
            resultFooter={resultFooter}
            disclaimer={[acquisitionCaution, form.inheritedLand ? '※相続土地は1申請分。中間相続人の免税等は別途確認。令和8年12月時点の成立法。' : null].filter(Boolean).join(' ') || "※この計算は概算です。実際の税額は、自治体の条例や端数処理のルールにより異なる場合があります。"}
            isStale={form.isStale}
            showDetails={form.showDetails}
            setShowDetails={form.setShowDetails}
            printTitle="不動産関連税シミュレーション"
            reference={
                <>
                    <AcquisitionTaxReference />
                    <RegistrationTaxReference />
                </>
            }
        />
    );
}
