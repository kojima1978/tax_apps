import { useMemo } from 'react';
import { AcquisitionLandConditions, AcquisitionBuildingConditions } from '@/components/acquisition-tax/AcquisitionConditions';
import { acquisitionTaxCaution } from '@/lib/acquisition-tax-caution';
import LandInput from '@/components/acquisition-tax/LandInput';
import BuildingInput from '@/components/acquisition-tax/BuildingInput';
import RealEstatePageLayout from '@/components/shared/RealEstatePageLayout';
import TaxReference from '@/components/acquisition-tax/TaxReference';
import {
    areaRow, buildingDateRow, compactRows, flagRow, shareRow, usageRow, yenRow,
} from '@/lib/print-conditions';
import { acquisitionResultGroups, shareNoteText } from '@/lib/real-estate-result';
import { useAcquisitionTaxForm } from '@/hooks/useAcquisitionTaxForm';

export default function AcquisitionTaxPage() {
    const form = useAcquisitionTaxForm();

    const shareNote = useMemo(() => shareNoteText(
        form.landShareNumerator, form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ), [
        form.landShareNumerator, form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    const resultSections = useMemo(() => form.results ? [{
        key: 'acquisition',
        groups: acquisitionResultGroups(form.results, {
            includeLand: form.includeLand,
            includeBuilding: form.includeBuilding,
            hasResLand: !!form.resLandValuation,
            hasOtherLand: !!form.otherLandValuation,
        }),
        totalLabel: '不動産取得税 合計',
        totalValue: form.results.totalAcq,
        shareNote,
        details: { results: form.results, taxType: 'acquisition' as const },
    }] : [], [form.results, form.includeLand, form.includeBuilding, form.resLandValuation, form.otherLandValuation, shareNote]);

    // 印刷用の入力条件。選択していない対象・未入力欄は行ごと落とす
    const printConditionGroups = useMemo(() => [
        {
            title: '土地',
            rows: form.includeLand ? compactRows([
                form.transactionType !== 'inheritance' && form.conditions.landAcquisitionDate ? { label: '土地取得日', value: form.conditions.landAcquisitionDate } : null,
                form.transactionType !== 'inheritance' ? { label: '住宅用地減額', value: form.conditions.landReliefTarget === 'none' ? 'なし・未確認' : form.conditions.landReliefTarget === 'residential' ? '宅地等（確認済）' : 'その他（確認済）' } : null,
                form.conditions.landReliefTarget === 'other' ? areaRow('その他 土地面積', form.conditions.otherLandArea) : null,
                !form.includeBuilding && form.conditions.landReliefTarget !== 'none' ? { label: '対象住宅', value: form.conditions.relatedHousingArea + '㎡、取得持分 ' + form.conditions.relatedHousingNumerator + '/' + form.conditions.relatedHousingDenominator } : null,
                yenRow('宅地等 固定資産税評価額', form.resLandValuation),
                areaRow('宅地 土地面積', form.resLandArea),
                yenRow('その他 固定資産税評価額', form.otherLandValuation),
                shareRow(form.landShareNumerator, form.landShareDenominator),
            ]) : [],
        },
        {
            title: '建物',
            rows: form.includeBuilding ? compactRows([
                form.transactionType !== 'inheritance' && form.conditions.buildingAcquisitionDate ? { label: '建物取得日', value: form.conditions.buildingAcquisitionDate } : null,
                form.transactionType !== 'inheritance' && form.isResidential ? { label: '住宅控除区分', value: form.conditions.housingRelief === 'none' ? 'なし・未確認' : form.conditions.housingRelief === 'new' ? '新築（確認済）' : '中古（確認済）' } : null,
                yenRow('固定資産税評価額', form.buildingValuation),
                areaRow('建物床面積', form.buildingArea),
                buildingDateRow(form.selYear, form.selMonth, form.selDay),
                usageRow(form.isResidential),
                flagRow('認定長期優良住宅', form.isResidential && form.conditions.housingRelief === 'new' && form.isLongLifeQuality),
                flagRow('旧耐震適合証明', form.isResidential && form.conditions.housingRelief === 'used' && form.conditions.seismicCertified),
                form.isResidential ? yenRow('建物不動産取得税の控除額', form.acquisitionDeduction) : null,
                shareRow(form.buildingShareNumerator, form.buildingShareDenominator),
            ]) : [],
        },
    ], [
        form.conditions, form.transactionType, form.includeLand, form.resLandValuation, form.resLandArea, form.otherLandValuation,
        form.landShareNumerator, form.landShareDenominator,
        form.includeBuilding, form.buildingValuation, form.buildingArea,
        form.selYear, form.selMonth, form.selDay,
        form.isResidential, form.isLongLifeQuality, form.acquisitionDeduction,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    const acquisitionCaution = acquisitionTaxCaution({
        includeLand: form.includeLand, includeBuilding: form.includeBuilding,
        landTransactionType: form.transactionType, buildingTransactionType: form.transactionType,
        isResidential: form.isResidential,
    });

    const inputNotice = useMemo(() => {
        const notices = [];
        if (acquisitionCaution) notices.push(<p key="acq-condition" className="notice-warning no-print">{acquisitionCaution}</p>);
        if (form.transactionType === 'inheritance') {
            notices.push(<p key="inh" className="notice-primary">※ 相続の場合、不動産取得税は非課税です。</p>);
        }
        return notices.length > 0 ? <>{notices}</> : undefined;
    }, [form.transactionType, acquisitionCaution]);

    return (
        <RealEstatePageLayout
            className="acquisition-tax-page"
            transactionType={form.transactionType}
            setTransactionType={form.setTransactionType}
            includeLand={form.includeLand}
            setIncludeLand={form.setIncludeLand}
            includeBuilding={form.includeBuilding}
            setIncludeBuilding={form.setIncludeBuilding}
            inputNotice={inputNotice}
            importConfig={{
                sources: ['registration-tax', 'real-estate-summary'],
                onImport: form.importFrom,
            }}
            inputColumns={
                <>
                    <LandInput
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
                            includeBuilding={form.includeBuilding} transactionType={form.transactionType} isResidential={form.isResidential}
                            bothLandTypes={!!form.resLandValuation && !!form.otherLandValuation} />}
                    </LandInput>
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
                        transactionType={form.transactionType}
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
                            includeBuilding={form.includeBuilding} transactionType={form.transactionType} isResidential={form.isResidential} buildingYear={form.selYear} />}
                    </BuildingInput>
                </>
            }
            printConditionGroups={printConditionGroups}
            onCalculate={form.calculateTax}
            onSample={form.handleSample}
            onReset={form.resetForm}
            errorMsg={form.errorMsg}
            resultSections={resultSections}
            disclaimer={acquisitionCaution ?? "※この計算は概算です。実際の税額は、自治体の条例や端数処理のルールにより異なる場合があります。"}
            isStale={form.isStale}
            showDetails={form.showDetails}
            setShowDetails={form.setShowDetails}
            printTitle="不動産取得税シミュレーション"
            reference={<TaxReference />}
        />
    );
}
