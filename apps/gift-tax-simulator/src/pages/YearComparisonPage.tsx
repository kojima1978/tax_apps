import { lazy, Suspense, useMemo } from 'react';
import BarChart3 from 'lucide-react/icons/bar-chart-3';
import PageLayout from '@/components/PageLayout';
import InputSection from '@/components/InputSection';
import YearComparisonTable from '@/components/YearComparisonTable';
import ResultSummaryCard from '@/components/ResultSummaryCard';
import GiftDisclaimer from '@/components/GiftDisclaimer';
import { useGiftForm } from '@/hooks/useGiftForm';
import { summarizeGiftPlans } from '@/lib/gift-summary';
import { calculateYearComparison } from '@/lib/tax-calculation';

const YearComparisonChart = lazy(() => import('@/components/YearComparisonChart'));

export default function YearComparisonPage() {
    const { input, results, totalAmount, errorMsg } = useGiftForm(calculateYearComparison);

    const summary = useMemo(() => results && summarizeGiftPlans(
        results.map(({ years, totalTax, effectiveRate }) => ({
            label: `${years}年分割`, times: years, totalTax, effectiveRate,
        })),
    ), [results]);

    return (
        <PageLayout className="year-comparison-page">
            <InputSection input={input} errorMsg={errorMsg} />
            {results && summary ? (
                <div className="result-section">
                    <ResultSummaryCard summary={summary} comparisonLabel="1年贈与との差額" />
                    <YearComparisonTable results={results} totalAmount={totalAmount} />
                    <Suspense fallback={null}>
                        <YearComparisonChart results={results} />
                    </Suspense>
                    <GiftDisclaimer />
                </div>
            ) : (
                <div className="empty-state">
                    <BarChart3 size={48} strokeWidth={1.2} />
                    <p className="empty-state-text">贈与金額を入力すると、分割年数ごとの税額比較がここに表示されます。</p>
                </div>
            )}
        </PageLayout>
    );
}
