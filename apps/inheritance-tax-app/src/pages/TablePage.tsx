import { useState, useCallback, useMemo } from 'react';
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
import type { HeirComposition, TaxCalculationResult } from '../types';
import type { BracketAnalysisRow } from '../utils';
import { TABLE_CONFIG, createDefaultComposition, RANK_LABELS } from '../constants';
import { TABLE_CAUTIONS } from '../constants/cautionMessages';
import { calculateInheritanceTax, calculateBracketAnalysis, getHeirInfo } from '../utils';
import { buildTableConditionLabel } from '../utils/tableConditionLabel';
import {
  TABLE_PRINT_SECTIONS,
  ALL_TABLE_PRINT_SECTION_IDS,
  DEFAULT_TABLE_PRINT_SECTION_IDS,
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
  const [composition, setComposition] = useState<HeirComposition>(createDefaultComposition);
  const [maxValue, setMaxValue] = useState<number>(TABLE_CONFIG.DEFAULT_MAX_VALUE);
  const [results, setResults] = useState<TableResults | null>(null);
  const [printSelection, setPrintSelection] = useState<ReadonlySet<TablePrintSectionId>>(
    () => new Set(DEFAULT_TABLE_PRINT_SECTION_IDS),
  );

  const togglePrintSection = useCallback((id: TablePrintSectionId) => {
    setPrintSelection(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleCalculate = useCallback(() => {
    const tableData: TaxCalculationResult[] = [];
    const bracketData: BracketAnalysisRow[] = [];
    const secondaryTableData: TaxCalculationResult[] = [];
    const noSpouseComposition: HeirComposition = { ...composition, hasSpouse: false };
    for (let value = TABLE_CONFIG.MIN_VALUE; value <= maxValue; value += TABLE_CONFIG.STEP) {
      tableData.push(calculateInheritanceTax(value, composition));
      bracketData.push(calculateBracketAnalysis(value, composition));
      if (composition.hasSpouse) {
        secondaryTableData.push(calculateInheritanceTax(value, noSpouseComposition));
      }
    }
    setResults({ tableData, bracketData, secondaryTableData, composition });
  }, [maxValue, composition]);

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
    () => (printableIds.length > 1 ? printSelection : new Set(printableIds)),
    [printableIds, printSelection],
  );
  const printClasses = tablePrintSectionClasses(printableIds, effectiveSelection);

  return (
    <PageLayout
      leftSection={
        <HeirSettings composition={composition} onChange={setComposition} />
      }
      rightSection={
        <>
          <RangeSettings maxValue={maxValue} onMaxValueChange={setMaxValue} />
          <CautionBox items={TABLE_CAUTIONS} />
        </>
      }
      onCalculate={handleCalculate}
      resultRef={resultRef}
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
                  {TABLE_PRINT_SECTIONS.map(({ id, label }) => {
                    const checked = printSelection.has(id);
                    // 最後の1つは外せない（何も刷れなくなる）
                    const isLastChecked = checked && printSelection.size === 1;
                    return (
                      <label key={id} className={`flex items-center gap-1.5 text-sm ${isLastChecked ? 'cursor-not-allowed text-gray-500' : 'cursor-pointer text-gray-800'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isLastChecked}
                          onChange={() => togglePrintSection(id)}
                          className="w-4 h-4 accent-green-600"
                        />
                        {label}
                      </label>
                    );
                  })}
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
