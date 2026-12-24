import { useMemo } from 'react';
import RealEstatePageLayout from '@/components/shared/RealEstatePageLayout';
import DisabledSectionNotice from '@/components/shared/DisabledSectionNotice';
import FormattedNumberInput from '@/components/shared/FormattedNumberInput';
import TaxReference from '@/components/registration-tax/TaxReference';
import LandRegistrationDateInput from '@/components/shared/LandRegistrationDateInput';
import InheritanceLandInput from '@/components/shared/InheritanceLandInput';
import { isLandSale } from '@/lib/real-estate-tax';
import ShareInput from '@/components/shared/ShareInput';
import { compactRows, inheritanceLandRows, landRegistrationDateRow, shareRow, usageRow, yesNoRow, yenRow } from '@/lib/print-conditions';
import { registrationResultItems, shareNoteText } from '@/lib/real-estate-result';
import { useRegistrationTaxForm } from '@/hooks/useRegistrationTaxForm';

export default function RegistrationTaxPage() {
    const form = useRegistrationTaxForm();

    const shareNote = useMemo(() => shareNoteText(
        form.inheritedLand ? '1' : form.landShareNumerator, form.inheritedLand ? '1' : form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ), [
        form.inheritedLand, form.landShareNumerator, form.landShareDenominator,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    const resultSections = useMemo(() => form.results ? [{
        key: 'registration',
        items: registrationResultItems(form.results, form.includeLand, form.includeBuilding),
        totalLabel: '登録免許税 合計',
        totalValue: form.results.totalReg,
        shareNote,
        details: { results: form.results, taxType: 'registration' as const },
    }] : [], [form.results, form.includeLand, form.includeBuilding, shareNote]);

    // 印刷用の入力条件。選択していない対象・未入力欄は行ごと落とす
    const printConditionGroups = useMemo(() => [
        {
            title: '土地',
            rows: form.includeLand ? form.inheritedLand ? inheritanceLandRows(form.landRegistrationDate, form.inheritanceParcels.length, form.includeBuilding, form.inheritanceSameApplication) : compactRows([
                yenRow('固定資産税評価額', form.landValuation),
                landRegistrationDateRow(form.transactionType, form.landRegistrationDate),
                shareRow(form.landShareNumerator, form.landShareDenominator),
            ]) : [],
        },
        {
            title: '建物',
            rows: form.includeBuilding ? compactRows([
                yenRow('固定資産税評価額', form.buildingValuation),
                usageRow(form.isResidential),
                // 税率が変わるので「なし」も紙に残す
                form.isResidential ? yesNoRow('住宅用家屋証明書', form.hasHousingCertificate) : null,
                shareRow(form.buildingShareNumerator, form.buildingShareDenominator),
            ]) : [],
        },
    ], [
        form.includeLand, form.landValuation, form.landShareNumerator, form.landShareDenominator,
        form.transactionType, form.landRegistrationDate, form.inheritedLand, form.inheritanceParcels, form.inheritanceSameApplication,
        form.includeBuilding, form.buildingValuation, form.isResidential, form.hasHousingCertificate,
        form.buildingShareNumerator, form.buildingShareDenominator,
    ]);

    return (
        <RealEstatePageLayout
            transactionType={form.transactionType}
            setTransactionType={form.setTransactionType}
            includeLand={form.includeLand}
            setIncludeLand={form.setIncludeLand}
            includeBuilding={form.includeBuilding}
            setIncludeBuilding={form.setIncludeBuilding}
            importConfig={{
                sources: ['acquisition-tax', 'real-estate-summary'],
                fields: form.transactionType === 'inheritance' ? ['building'] : undefined,
                onImport: form.importFrom,
            }}
            inputColumns={
                <>
                    {/* 土地: 評価額 + 持ち分 */}
                    {form.transactionType === 'inheritance' ? <InheritanceLandInput
                        enabled={form.includeLand} onEnable={() => form.setIncludeLand(true)}
                        rows={form.inheritanceParcels} setRows={form.setInheritanceParcels}
                        date={form.landRegistrationDate} setDate={form.setLandRegistrationDate}
                        bothInherited={form.includeBuilding} sameApplication={form.inheritanceSameApplication}
                        setSameApplication={form.setInheritanceSameApplication}
                    /> : <div className={`re-column ${!form.includeLand ? 'disabled' : ''}`}>
                        <h3 className="re-column-title">土地の情報</h3>
                        {!form.includeLand && (
                            <DisabledSectionNotice target="土地" onEnable={() => form.setIncludeLand(true)} />
                        )}
                        <FormattedNumberInput
                            label="固定資産税評価額"
                            placeholder="例: 15,000,000"
                            value={form.landValuation}
                            onChange={(e) => form.handleFormattedInput(e, form.setLandValuation)}
                            disabled={!form.includeLand}
                        />
                        {isLandSale(form.transactionType) && form.includeLand && (
                            <LandRegistrationDateInput value={form.landRegistrationDate} onChange={form.setLandRegistrationDate} />
                        )}
                        <ShareInput
                            numerator={form.landShareNumerator}
                            denominator={form.landShareDenominator}
                            onNumeratorChange={form.setLandShareNumerator}
                            onDenominatorChange={form.setLandShareDenominator}
                            disabled={!form.includeLand}
                        />
                    </div>}

                    {/* 建物: 評価額 + 居住用 + 住宅用家屋証明 + 持ち分 */}
                    <div className={`re-column ${!form.includeBuilding ? 'disabled' : ''}`}>
                        <h3 className="re-column-title">建物の情報</h3>
                        {!form.includeBuilding && (
                            <DisabledSectionNotice target="建物" onEnable={() => form.setIncludeBuilding(true)} />
                        )}
                        <FormattedNumberInput
                            label="固定資産税評価額"
                            placeholder="例: 10,000,000"
                            value={form.buildingValuation}
                            onChange={(e) => form.handleFormattedInput(e, form.setBuildingValuation)}
                            disabled={!form.includeBuilding}
                        />
                        <div className="input-item">
                            <label className="checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={form.isResidential}
                                    onChange={(e) => form.setIsResidential(e.target.checked)}
                                    disabled={!form.includeBuilding}
                                />
                                居住用である
                            </label>
                        </div>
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
                            </div>
                        )}
                        <ShareInput
                            numerator={form.buildingShareNumerator}
                            denominator={form.buildingShareDenominator}
                            onNumeratorChange={form.setBuildingShareNumerator}
                            onDenominatorChange={form.setBuildingShareDenominator}
                            disabled={!form.includeBuilding}
                        />
                    </div>
                </>
            }
            printConditionGroups={printConditionGroups}
            onCalculate={form.calculateTax}
            onSample={form.handleSample}
            onReset={form.resetForm}
            errorMsg={form.errorMsg}
            resultSections={resultSections}
            disclaimer={form.inheritedLand ? "※相続土地は一筆ごとの免税判定。1申請分の試算です。中間相続人の免税等は別途確認。令和8年12月時点の成立法。" : "※この計算は概算です。実際の税額は、端数処理のルールにより異なる場合があります。"}
            isStale={form.isStale}
            showDetails={form.showDetails}
            setShowDetails={form.setShowDetails}
            printTitle="登録免許税シミュレーション"
            reference={<TaxReference />}
        />
    );
}
