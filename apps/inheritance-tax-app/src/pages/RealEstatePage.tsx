import { useRef } from 'react';
import { PageLayout } from '../components/PageLayout';
import { HeirSettings } from '../components/HeirSettings';
import { EstateInput } from '../components/EstateInput';
import { SpouseAcquisitionSettings } from '../components/calculator/SpouseAcquisitionSettings';
import { CalculationPremise } from '../components/calculator/CalculationPremise';
import { CautionBox } from '../components/CautionBox';
import { PrintHeader } from '../components/PrintHeader';
import { StatusCard } from '../components/StatusCard';
import { RealEstateInvestmentForm } from '../components/realEstate/RealEstateInvestmentForm';
import { RealEstateResult } from '../components/realEstate/RealEstateResult';
import { REAL_ESTATE_CAUTIONS } from '../constants/cautionMessages';
import { hasNoHeirs } from '../utils/heirComposition';
import { useFormValidation } from '../hooks/useFormValidation';
import { useRealEstateSimulation } from '../hooks/useRealEstateSimulation';
import { useScrollToResult } from '../hooks/useScrollToResult';

export const RealEstatePage: React.FC = () => {
  const {
    composition, setComposition,
    estateValue, setEstateValue,
    spouseMode, setSpouseMode,
    investment, updateInvestment,
    result, isResultStale,
    handleCalculate: executeCalculate,
  } = useRealEstateSimulation();

  const heirRef = useRef<HTMLDivElement>(null);
  const estateRef = useRef<HTMLDivElement>(null);
  const investmentRef = useRef<HTMLDivElement>(null);
  const resultRef = useScrollToResult(result !== null);
  const rateInvalid = [
    investment.compressionRate,
    investment.leaseholdRightRate,
    investment.tenantRightRate,
  ].some(rate => rate < 0 || rate > 100);
  const investmentInvalid = investment.investmentAmount <= 0 || rateInvalid;

  const noHeirs = hasNoHeirs(composition);

  const { validationErrors, hasAttempted, handleCalculate } = useFormValidation([
    { condition: estateValue <= 0, ref: estateRef, message: '遺産総額を入力してください' },
    { condition: noHeirs, ref: heirRef, message: '相続人を設定してください（配偶者または配偶者以外の相続人）' },
    { condition: investment.investmentAmount <= 0, ref: investmentRef, message: '投下資金を入力してください' },
    { condition: investment.investmentAmount > estateValue && estateValue > 0, ref: investmentRef, message: '投下資金が遺産総額を超えています' },
    { condition: rateInvalid, ref: investmentRef, message: '圧縮率・借地権割合・借家権割合は0〜100%で入力してください' },
  ], executeCalculate);

  return (
    <PageLayout
      printClassName="real-estate-print"
      leftSection={
        <div ref={heirRef}>
          <HeirSettings composition={composition} onChange={setComposition} hasError={hasAttempted && noHeirs} />
        </div>
      }
      rightSection={
        <>
          <div ref={estateRef}>
            <EstateInput
              value={estateValue}
              onChange={setEstateValue}
              label="遺産総額（不動産購入前の相続財産額）"
              placeholder="例: 20000"
              hasError={hasAttempted && estateValue <= 0}
            />
          </div>
          <SpouseAcquisitionSettings
            value={spouseMode}
            onChange={setSpouseMode}
            hasSpouse={composition.hasSpouse}
          />
          <CautionBox items={REAL_ESTATE_CAUTIONS} />
        </>
      }
      middleSection={
        <div ref={investmentRef} className="mb-8 no-print">
          <RealEstateInvestmentForm
            value={investment}
            onChange={updateInvestment}
            hasError={hasAttempted && investmentInvalid}
          />
        </div>
      }
      validationErrors={validationErrors}
      hasAttempted={hasAttempted}
      onCalculate={handleCalculate}
      belowButton={
        result === null && estateValue > 0 && investmentInvalid && !hasAttempted ? (
          <StatusCard
            variant="success"
            title="賃貸不動産の条件を入力してください"
            description="投下資金・圧縮率・借地権割合・借家権割合から、対策前後の相続税を比較できます。"
            className="no-print"
          />
        ) : undefined
      }
      resultRef={resultRef}
      isResultStale={isResultStale}
      resultSection={result !== null ? (
        <div className="result-fade-in real-estate-report space-y-4 md:space-y-6">
          <PrintHeader title="賃貸不動産シミュレーション" showDate={false} />
          <CalculationPremise result={result.current.taxResult} />
          <RealEstateResult result={result} />
        </div>
      ) : null}
    />
  );
};
