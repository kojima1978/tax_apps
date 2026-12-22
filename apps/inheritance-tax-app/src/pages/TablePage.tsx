import { useState, useCallback, useMemo, useRef } from 'react';
import PrinterIcon from 'lucide-react/icons/printer';
import { PageLayout } from '../components/PageLayout';
import { HeirSettings } from '../components/HeirSettings';
import { RangeSettings } from '../components/RangeSettings';
import { TaxTable } from '../components/TaxTable';
import { BracketRateTable } from '../components/BracketRateTable';
import { TaxBracketTable } from '../components/TaxBracketTable';
import { PrintHeader } from '../components/PrintHeader';
import { CautionBox } from '../components/CautionBox';
import { useScrollToResult } from '../hooks/useScrollToResult';
import { useFormValidation } from '../hooks/useFormValidation';
import { useSimulationInput } from '../contexts/useSimulationInput';
import { useCalculatedResult } from '../hooks/useCalculatedResult';
import type { HeirComposition, TaxCalculationResult } from '../types';
import type { BracketAnalysisRow } from '../utils';
import { TABLE_CONFIG, RANK_LABELS } from '../constants';
import { TABLE_CAUTIONS } from '../constants/cautionMessages';
import { calculateBracketAnalysis, getHeirInfo } from '../utils';
import { compositionSignature, hasNoHeirs } from '../utils/heirComposition';
import { buildTaxTableRows, taxTableValues } from '../utils/taxTableRows';
import { buildTableConditionLabel } from '../utils/tableConditionLabel';
import {
  ALL_TABLE_PRINT_SECTION_IDS,
  OPTIONAL_TABLE_PRINT_SECTIONS,
  tablePrintSelection,
  tablePrintSectionClasses,
  type TablePrintSectionId,
} from '../utils/tablePrintSections';
import { CARD } from '../components/tableStyles';

interface TableResults {
  tableData: TaxCalculationResult[];
  bracketData: BracketAnalysisRow[];
  secondaryTableData: TaxCalculationResult[];
  composition: HeirComposition;
}

export const TablePage: React.FC = () => {
  const { composition, setComposition } = useSimulationInput();
  const [maxValue, setMaxValue] = useState<number>(TABLE_CONFIG.DEFAULT_MAX_VALUE);
  const signature = JSON.stringify([maxValue, compositionSignature(composition)]);
  const { result: results, setResult: setResults, isResultStale } = useCalculatedResult<TableResults>(signature);
  // 相続税早見表は必ず刷るので、ここで持つのは追加で刷る表だけ
  const [optionalPrintSelection, setOptionalPrintSelection] = useState<ReadonlySet<TablePrintSectionId>>(
    () => new Set<TablePrintSectionId>(),
  );

  const togglePrintSection = useCallback((id: TablePrintSectionId) => {
    setOptionalPrintSelection(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const heirRef = useRef<HTMLDivElement>(null);
  const noHeirs = hasNoHeirs(composition);

  const onValid = useCallback(() => {
    const values = taxTableValues(TABLE_CONFIG.MIN_VALUE, maxValue);
    const rows = buildTaxTableRows(composition, values);
    const tableData = rows.map((row) => row.primary);
    const secondaryTableData = rows.flatMap((row) => (row.secondary ? [row.secondary] : []));
    const bracketData: BracketAnalysisRow[] = values.map((value) => calculateBracketAnalysis(value, composition));
    setResults({ tableData, bracketData, secondaryTableData, composition }, signature);
  }, [maxValue, composition, setResults, signature]);

  const { validationErrors, hasAttempted, handleCalculate } = useFormValidation([
    { condition: noHeirs, ref: heirRef, message: '相続人を設定してください（配偶者または配偶者以外の相続人）' },
  ], onValid);

  const resultComposition = results?.composition ?? composition;
  const { rank } = getHeirInfo(resultComposition);
  const heirLabel = RANK_LABELS[rank] || '子';
  const hasData = results !== null && results.tableData.length > 0;
  const conditionLabel = buildTableConditionLabel(resultComposition);
  const resultRef = useScrollToResult(hasData);

  // 計算前は速算表しか無いので、選択に関係なく速算表を刷る
  const printableIds = useMemo<TablePrintSectionId[]>(
    () => (hasData ? [...ALL_TABLE_PRINT_SECTION_IDS] : ['taxBracket']),
    [hasData],
  );
  const effectiveSelection = useMemo<ReadonlySet<TablePrintSectionId>>(
    () => (printableIds.length > 1 ? tablePrintSelection(optionalPrintSelection) : new Set(printableIds)),
    [printableIds, optionalPrintSelection],
  );
  const printClasses = tablePrintSectionClasses(printableIds, effectiveSelection);

  return (
    <PageLayout
      leftSection={
        <div ref={heirRef}>
          <HeirSettings composition={composition} onChange={setComposition} hasError={hasAttempted && noHeirs} />
        </div>
      }
      rightSection={
        <>
          <RangeSettings maxValue={maxValue} onMaxValueChange={setMaxValue} />
          <CautionBox items={TABLE_CAUTIONS} />
        </>
      }
      validationErrors={validationErrors}
      hasAttempted={hasAttempted}
      onCalculate={handleCalculate}
      resultRef={resultRef}
      isResultStale={isResultStale}
      resultSection={
        <>
          {hasData && results && (
            <div className="result-fade-in">
              <fieldset className={`${CARD} no-print mb-6`}>
                <legend className="sr-only">印刷する表</legend>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-gray-700" aria-hidden="true">
                    <PrinterIcon className="w-4 h-4 text-green-700" />
                    印刷する表
                  </span>
                  <span className="text-sm text-gray-700">相続税早見表（必ず印刷）</span>
                  {OPTIONAL_TABLE_PRINT_SECTIONS.map(({ id, label }) => (
                    <label key={id} className="flex items-center gap-1.5 text-sm cursor-pointer text-gray-800">
                      <input
                        type="checkbox"
                        checked={optionalPrintSelection.has(id)}
                        onChange={() => togglePrintSection(id)}
                        className="w-4 h-4 accent-green-600"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className={printClasses.taxTable}>
                <PrintHeader title="相続税早見表" />
                <TaxTable data={results.tableData} hasSpouse={resultComposition.hasSpouse} secondaryData={results.secondaryTableData} conditionLabel={conditionLabel} />
              </div>
              <div className={`mt-6 ${printClasses.bracketRate}`.trim()}>
                <PrintHeader title="加重平均適用税率表" />
                <BracketRateTable data={results.bracketData} hasSpouse={resultComposition.hasSpouse} heirLabel={heirLabel} conditionLabel={conditionLabel} />
              </div>
            </div>
          )}
          <div className={`mt-6 ${printClasses.taxBracket}`.trim()}>
            <PrintHeader title="相続税の速算表" />
            <TaxBracketTable />
          </div>
        </>
      }
    />
  );
};
