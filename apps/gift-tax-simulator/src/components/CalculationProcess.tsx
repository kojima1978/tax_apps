import { type CalculationResult, BASIC_DEDUCTION, PATTERN_COLORS } from '@/lib/tax-calculation';
import { formatCurrency } from '@/lib/utils';

type Props = {
    results: CalculationResult[];
};

type StepDef = {
    label: string;
    note?: string;
    getValue: (d: CalculationResult['detail'], isTaxFree: boolean) => string;
    isResult?: boolean;
};

const STEPS: StepDef[] = [
    {
        label: '① 1回あたりの贈与金額',
        getValue: (d) => `${formatCurrency(d.giftAmount)} 円`,
    },
    {
        label: '② 基礎控除額',
        getValue: () => `△ ${formatCurrency(BASIC_DEDUCTION)} 円`,
    },
    {
        label: '③ 課税価格 （① − ②）',
        note: '1,000円未満切捨て',
        getValue: (d, isTaxFree) =>
            isTaxFree ? '0 円（非課税）' : `${formatCurrency(d.taxableAmount)} 円`,
        isResult: true,
    },
];

const CalculationProcess = ({ results }: Props) => (
    <div className="calc-process-section">
        <h3 className="calc-process-heading">計算過程</h3>

        <div className="calc-steps-container">
            {results.map((res, i) => {
                const d = res.detail;
                const isTaxFree = d.taxableAmount <= 0;
                const color = PATTERN_COLORS[i];

                return (
                    <div
                        key={i}
                        className="calc-step-card"
                        style={{ '--pattern-color': color } as React.CSSProperties}
                    >
                        <h4 className="calc-step-title">
                            <span className="calc-step-dot" style={{ backgroundColor: color }} />
                            {res.name}
                            {res.div > 1 && (
                                <span className="calc-step-badge">×{res.div}回</span>
                            )}
                        </h4>

                        <div className="calc-step-body">
                            {STEPS.map((step) => (
                                <div
                                    key={step.label}
                                    className={`calc-step-row ${step.isResult ? 'calc-step-row-result' : ''}`}
                                >
                                    <span className="calc-step-label">
                                        {step.label}
                                        {step.note && <small className="calc-step-note">{step.note}</small>}
                                    </span>
                                    <span className="calc-step-value">
                                        {step.getValue(d, isTaxFree)}
                                    </span>
                                </div>
                            ))}

                            {!isTaxFree && (
                                <>
                                    <div className="calc-step-formula">
                                        <span className="calc-step-label">
                                            ④ 速算表を適用
                                            <small className="calc-step-note">100円未満切捨て</small>
                                        </span>
                                        <div className="calc-formula-box">
                                            <span>
                                                {formatCurrency(d.taxableAmount)} × {(d.rate * 100).toFixed(0)}%
                                                {d.deduction > 0 && <> − {formatCurrency(d.deduction)}</>}
                                            </span>
                                            <span>
                                                = <strong>{formatCurrency(d.tax)} 円</strong>
                                            </span>
                                        </div>
                                    </div>

                                    {res.div > 1 && (
                                        <div className="calc-step-row calc-step-row-total">
                                            <span className="calc-step-label">
                                                ⑤ トータル贈与税額 （④ × {res.div}回）
                                            </span>
                                            <span className="calc-step-value calc-step-total-value">
                                                {formatCurrency(res.totalTax)} 円
                                            </span>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    </div>
);

export default CalculationProcess;
