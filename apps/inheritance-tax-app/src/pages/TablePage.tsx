import { useState, useCallback } from 'react';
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
              <PrintHeader title="相続税早見表" />
              <TaxTable data={results.tableData} hasSpouse={resultComposition.hasSpouse} secondaryData={results.secondaryTableData} conditionLabel={conditionLabel} />
              <div className="mt-6 print-page-break">
                <PrintHeader title="加重平均適用税率表" />
                <BracketRateTable data={results.bracketData} hasSpouse={resultComposition.hasSpouse} heirLabel={heirLabel} conditionLabel={conditionLabel} />
              </div>
            </div>
          )}
          <div className="mt-6 print-page-break">
            <PrintHeader title="相続税の速算表" />
            <TaxBracketTable />
          </div>
        </>
      }
    />
  );
};
