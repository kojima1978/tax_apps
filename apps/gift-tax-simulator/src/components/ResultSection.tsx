import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import ArrowRight from 'lucide-react/icons/arrow-right';
import Calculator from 'lucide-react/icons/calculator';
import TaxTable from './TaxTable';
import CalculationProcess from './CalculationProcess';
import RateTable from './RateTable';
import ResultSummaryCard from './ResultSummaryCard';
import GiftDisclaimer from './GiftDisclaimer';
import { summarizeGiftPlans } from '@/lib/gift-summary';
import { type CalculationResult, type GiftType } from '@/lib/tax-calculation';

const TaxChart = lazy(() => import('./TaxChart'));

type Props = {
    results: CalculationResult[] | null;
    giftType: GiftType;
};

const ResultSection = ({ results, giftType }: Props) => {
    if (!results) {
        return (
            <div className="empty-state">
                <Calculator size={48} strokeWidth={1.2} />
                <p className="empty-state-text">贈与金額を入力すると、分割パターンごとの税額比較がここに表示されます。</p>
            </div>
        );
    }

    const summary = summarizeGiftPlans(
        results.map(({ name, div, totalTax, effectiveRate }) => ({ label: name, times: div, totalTax, effectiveRate })),
    );

    return (
        <div className="result-section">
            <ResultSummaryCard summary={summary} comparisonLabel="一括贈与との差額" />
            <TaxTable results={results} />
            <Link to="/year-comparison" className="year-comparison-link no-print">
                1〜10年の分割も比べる
                <ArrowRight aria-hidden="true" />
            </Link>
            <Suspense fallback={null}>
                <TaxChart results={results} />
            </Suspense>
            <CalculationProcess results={results} />

            <div className="rate-table-page">
                <RateTable giftType={giftType} results={results} />
            </div>
            <GiftDisclaimer />
        </div>
    );
};

export default ResultSection;
