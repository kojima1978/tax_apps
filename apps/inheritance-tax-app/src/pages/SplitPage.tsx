import { useState, useCallback, useRef } from 'react';
import { PageLayout } from '../components/PageLayout';
import { HeirSettings } from '../components/HeirSettings';
import { EstateInput } from '../components/EstateInput';
import { AcquisitionInputs } from '../components/split/AcquisitionInputs';
import { SimulationSettings } from '../components/split/SimulationSettings';
import { SplitResultTable } from '../components/split/SplitResultTable';
import { PrintHeader } from '../components/PrintHeader';
import { CautionBox } from '../components/CautionBox';
import { StatusCard } from '../components/StatusCard';
import { useScrollToResult } from '../hooks/useScrollToResult';
import { useFormValidation } from '../hooks/useFormValidation';
import { useSimulationInput } from '../contexts/useSimulationInput';
import { useCalculatedResult } from '../hooks/useCalculatedResult';
import type { HeirAcquisition, HeirComposition, HeirType, SplitSimulationResult } from '../types';
import { SPLIT_CAUTIONS } from '../constants/cautionMessages';
import { buildHeirLabels, calculateLegalAcquisitions, generateSplitSimulation } from '../utils';
import { compositionSignature, hasNoHeirs } from '../utils/heirComposition';

function createAcquisitions(
  labels: { label: string; type: HeirType }[],
  prev: HeirAcquisition[] = [],
): HeirAcquisition[] {
  return labels.map((h, i) => {
    const existing = prev.find(p => p.label === h.label);
    return {
      label: h.label,
      type: h.type,
      amount: existing?.amount ?? 0,
      step: existing?.step ?? 0,
      isAutoAdjust: existing?.isAutoAdjust ?? (i === labels.length - 1),
    };
  });
}

export const SplitPage: React.FC = () => {
  const { composition, setComposition, estateValue, setEstateValue } = useSimulationInput();
  const [acquisitions, setAcquisitions] = useState<HeirAcquisition[]>(
    () => createAcquisitions(buildHeirLabels(composition)),
  );
  const [rowCount, setRowCount] = useState(5);
  const signature = JSON.stringify([estateValue, compositionSignature(composition), acquisitions, rowCount]);
  const { result, setResult, isResultStale } = useCalculatedResult<SplitSimulationResult>(signature);

  const heirRef = useRef<HTMLDivElement>(null);
  const estateRef = useRef<HTMLDivElement>(null);
  const acquisitionRef = useRef<HTMLDivElement>(null);
  const resultRef = useScrollToResult(!!result);

  const noHeirs = hasNoHeirs(composition);

  const handleCompositionChange = useCallback((newComp: HeirComposition) => {
    setComposition(newComp);
    setAcquisitions(prev => createAcquisitions(buildHeirLabels(newComp), prev));
  }, [setComposition]);

  const handleFillLegal = useCallback(() => {
    if (estateValue <= 0 || acquisitions.length === 0) return;
    const legalAmounts = calculateLegalAcquisitions(estateValue, composition);
    setAcquisitions(prev =>
      prev.map((h, i) => ({ ...h, amount: legalAmounts[i] ?? 0 }))
    );
  }, [estateValue, composition, acquisitions.length]);

  const total = acquisitions.reduce((s, h) => s + h.amount, 0);

  const onValid = useCallback(() => {
    setResult(generateSplitSimulation(estateValue, composition, acquisitions, rowCount), signature);
  }, [estateValue, composition, acquisitions, rowCount, setResult, signature]);

  const { validationErrors, hasAttempted, handleCalculate } = useFormValidation([
    { condition: estateValue <= 0, ref: estateRef, message: '遺産総額を入力してください' },
    { condition: noHeirs, ref: heirRef, message: '相続人を設定してください（配偶者または配偶者以外の相続人）' },
    { condition: acquisitions.length > 0 && !acquisitions.some(h => h.isAutoAdjust), message: '自動調整対象の相続人を1人選択してください' },
    { condition: estateValue > 0 && acquisitions.length > 0 && total === 0, ref: acquisitionRef, message: '各相続人の取得額を入力してください（「法定相続分で入力」でまとめて入力できます）' },
    { condition: estateValue > 0 && total > 0 && total !== estateValue, ref: acquisitionRef, message: `取得額の合計（${total.toLocaleString()}万円）が遺産総額（${estateValue.toLocaleString()}万円）と一致しません` },
  ], onValid);

  return (
    <PageLayout
      printClassName="split-print"
      leftSection={
        <div ref={heirRef} className="space-y-4 md:space-y-6">
          <HeirSettings
            composition={composition}
            onChange={handleCompositionChange}
            hasError={hasAttempted && noHeirs}
          />
          {acquisitions.length > 0 && (
            <SimulationSettings
              acquisitions={acquisitions}
              onChange={setAcquisitions}
              rowCount={rowCount}
              onRowCountChange={setRowCount}
            />
          )}
        </div>
      }
      rightSection={
        <>
          <div ref={estateRef}>
            <EstateInput
              value={estateValue}
              onChange={setEstateValue}
              hasError={hasAttempted && estateValue <= 0}
            />
          </div>
          {acquisitions.length > 0 && (
            <div ref={acquisitionRef}>
              <AcquisitionInputs
                estateValue={estateValue}
                acquisitions={acquisitions}
                onChange={setAcquisitions}
                onFillLegal={handleFillLegal}
                hasError={hasAttempted && estateValue > 0 && total !== estateValue}
              />
            </div>
          )}
          <CautionBox items={SPLIT_CAUTIONS} />
        </>
      }
      validationErrors={validationErrors}
      hasAttempted={hasAttempted}
      onCalculate={handleCalculate}
      resultRef={resultRef}
      isResultStale={isResultStale}
      resultSection={
        <>
          {result && result.rows.length > 0 && (
            <div className="result-fade-in">
              <PrintHeader title="分割シミュレーション" />
              <SplitResultTable result={result} />
            </div>
          )}
          {result && result.taxableAmount === 0 && result.estateValue > 0 && (
            <div className="result-fade-in">
              <StatusCard
                variant="success"
                title="相続税はかかりません"
                description={`遺産総額（${result.estateValue.toLocaleString()}万円）が基礎控除額（${result.basicDeduction.toLocaleString()}万円）以下のため、課税されません。`}
              />
            </div>
          )}
        </>
      }
    />
  );
};
