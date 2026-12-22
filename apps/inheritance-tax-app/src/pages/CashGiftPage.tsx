import { useRef } from 'react';
import { PageLayout } from '../components/PageLayout';
import { HeirSettings } from '../components/HeirSettings';
import { EstateInput } from '../components/EstateInput';
import { SpouseAcquisitionSettings } from '../components/calculator/SpouseAcquisitionSettings';
import { CashGiftRecipientList } from '../components/gift/CashGiftRecipientList';
import { CalculationPremise } from '../components/calculator/CalculationPremise';
import { CashGiftHeirTable } from '../components/gift/CashGiftHeirTable';
import { PrintHeader } from '../components/PrintHeader';
import { CautionBox } from '../components/CautionBox';
import { StatusCard } from '../components/StatusCard';
import { useCashGiftSimulation } from '../hooks/useCashGiftSimulation';
import { useScrollToResult } from '../hooks/useScrollToResult';
import { useFormValidation } from '../hooks/useFormValidation';
import { formatCurrency } from '../utils';
import { CASH_GIFT_CAUTIONS } from '../constants/cautionMessages';
import { hasNoHeirs } from '../utils/heirComposition';

export const CashGiftPage: React.FC = () => {
  const {
    composition, setComposition,
    estateValue, setEstateValue,
    spouseMode, setSpouseMode,
    recipients, setRecipients,
    recipientOptions,
    cleanedRecipients,
    result, isResultStale,
    handleCalculate: executeCalculate,
    handleOptimizeGiftAmounts,
    handleUndoOptimization,
    canUndoOptimization,
    isOptimizing,
    optimizationBlockedReason,
    totalGiftsInput,
    overAllocatedHeirsError,
  } = useCashGiftSimulation();

  const heirRef = useRef<HTMLDivElement>(null);
  const estateRef = useRef<HTMLDivElement>(null);
  const recipientsRef = useRef<HTMLDivElement>(null);
  const resultRef = useScrollToResult(!!result);

  const recipientsInvalid =
    cleanedRecipients.length === 0 ||
    cleanedRecipients.every(r => r.annualAmount <= 0 || r.years <= 0);
  const missingSourceHeir = cleanedRecipients.some(r => !r.isHeir && !r.sourceHeirId);

  const noHeirs = hasNoHeirs(composition);

  const { validationErrors, hasAttempted, handleCalculate } = useFormValidation([
    { condition: estateValue <= 0, ref: estateRef, message: '遺産総額を入力してください' },
    { condition: noHeirs, ref: heirRef, message: '相続人を設定してください（配偶者または配偶者以外の相続人）' },
    { condition: recipientsInvalid, ref: recipientsRef, message: '受取人を追加し、贈与額・年数を入力してください' },
    { condition: missingSourceHeir, ref: recipientsRef, message: '関係者贈与は財源相続人を選択してください' },
    { condition: estateValue > 0 && totalGiftsInput > estateValue, ref: recipientsRef, message: '贈与総額が遺産総額を超えています。贈与額を見直してください' },
  ], executeCalculate);

  return (
    <PageLayout
      printClassName="cash-gift-print"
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
              label="遺産総額（贈与前の相続財産額）"
              placeholder="例: 20000"
              hasError={hasAttempted && estateValue <= 0}
            />
          </div>
          <SpouseAcquisitionSettings
            value={spouseMode}
            onChange={setSpouseMode}
            hasSpouse={composition.hasSpouse}
          />
          <CautionBox items={CASH_GIFT_CAUTIONS} />
        </>
      }
      middleSection={
        <div
          ref={recipientsRef}
          className={`mb-8 no-print ${hasAttempted && recipientsInvalid ? 'ring-2 ring-red-400 rounded-lg p-1' : ''}`}
        >
          <CashGiftRecipientList
            recipients={recipients}
            recipientOptions={recipientOptions}
            onChange={setRecipients}
            onOptimize={handleOptimizeGiftAmounts}
            onUndoOptimization={handleUndoOptimization}
            canUndoOptimization={canUndoOptimization}
            isOptimizing={isOptimizing}
            optimizationBlockedReason={optimizationBlockedReason}
          />
        </div>
      }
      validationErrors={validationErrors}
      hasAttempted={hasAttempted}
      onCalculate={handleCalculate}
      belowButton={
        <>
          {overAllocatedHeirsError.length > 0 && (
            <StatusCard
              variant="error"
              title={`${overAllocatedHeirsError.join('・')}の贈与総額が相続分を超えています`}
              description="財源相続人の贈与総額（直接贈与＋関係者贈与の財源分）を相続分以内に調整してください"
              className="mb-8 no-print"
            />
          )}
          {estateValue > 0 && totalGiftsInput > estateValue && (
            <StatusCard
              variant="error"
              title={`贈与総額（${formatCurrency(totalGiftsInput)}）が遺産総額（${formatCurrency(estateValue)}）を超えています`}
              description="贈与額を見直してください"
              compact
              className="mb-8 no-print"
            />
          )}
        </>
      }
      resultRef={resultRef}
      isResultStale={isResultStale}
      resultSection={
        <>
          {result && (
            <div className="result-fade-in">
              <PrintHeader title="現金贈与シミュレーション" showDate={false} />
              {/* 前提条件は相続税計算ページと共通。贈与前の「現状」シナリオを前提として示す */}
              <CalculationPremise result={result.current.taxResult} />
              <div className="space-y-4 md:space-y-6">
                <CashGiftHeirTable result={result} />
              </div>
            </div>
          )}
          {!result && estateValue > 0 && recipientsInvalid && !hasAttempted && (
            <StatusCard
              variant="success"
              title="贈与受取人を追加してください"
              description="受取人と年間贈与額・贈与年数を入力すると、シミュレーション結果が表示されます。"
              className="no-print"
            />
          )}
        </>
      }
    />
  );
};
