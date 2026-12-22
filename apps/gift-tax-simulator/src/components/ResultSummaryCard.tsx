import BadgeCheck from 'lucide-react/icons/badge-check';
import type { GiftSummary } from '@/lib/gift-summary';
import { formatCurrency, formatPercent } from '@/lib/utils';

type Props = {
    summary: GiftSummary;
    comparisonLabel: string;
};

const ResultSummaryCard = ({
    summary: { lead, heading, totalTax, savings, filingCount, effectiveRate },
    comparisonLabel,
}: Props) => (
    <section className="result-summary-card" aria-labelledby="result-summary-title">
        <div className="result-summary-heading">
            <BadgeCheck aria-hidden="true" />
            <div>
                <span>{lead}</span>
                <h2 id="result-summary-title">{heading}</h2>
            </div>
        </div>
        <dl className="result-summary-metrics">
            <div className="primary">
                <dt>合計税額</dt>
                <dd>{formatCurrency(totalTax)}<small>円</small></dd>
            </div>
            <div>
                <dt>{comparisonLabel}</dt>
                <dd>{savings > 0 ? <>{formatCurrency(savings)}<small>円減</small></> : '差なし'}</dd>
            </div>
            <div>
                <dt>申告回数</dt>
                <dd>{filingCount}<small>回</small></dd>
            </div>
            <div>
                <dt>実効税率</dt>
                <dd>{formatPercent(effectiveRate)}</dd>
            </div>
        </dl>
    </section>
);

export default ResultSummaryCard;
