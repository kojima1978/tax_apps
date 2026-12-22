import { PATTERN_LABELS } from "@/lib/retirement-tax";
import { formatYen } from "@/lib/utils";
import { AlertTriangleIcon } from "./Icons";

type LimitResultDisplayProps = {
    limit: number;
    formula: string;
    /** 案ごとの支給額（未入力は 0） */
    amounts: number[];
    onApplyToAmount: (index: number) => void;
};

const LimitResultDisplay = ({ limit, formula, amounts, onApplyToAmount }: LimitResultDisplayProps) => (
    <div className="limit-result">
        <div className="limit-value-row">
            <div className="limit-value">
                限度額 <strong>{formatYen(limit)}</strong>
                <span className="limit-formula">{formula}</span>
            </div>
            <div className="limit-apply-buttons no-print">
                {PATTERN_LABELS.map((label, i) => (
                    <button
                        key={label}
                        type="button"
                        className={`btn-apply-limit pattern-${i}`}
                        onClick={() => onApplyToAmount(i)}
                    >
                        {label}に反映
                    </button>
                ))}
            </div>
        </div>

        {amounts.some((a) => a > 0) && (
            <ul className="limit-checks" aria-label="限度額との比較">
                {amounts.map((amount, i) => amount > 0 && (
                    <li key={PATTERN_LABELS[i]} className={amount > limit ? "is-over" : ""}>
                        <span className={`pattern-label pattern-${i}`}>{PATTERN_LABELS[i]}</span>
                        {amount > limit ? (
                            <span className="limit-over">
                                <AlertTriangleIcon size={16} />
                                限度額を <strong>{formatYen(amount - limit)}</strong> 超過しています
                            </span>
                        ) : (
                            <span>限度額の範囲内です</span>
                        )}
                    </li>
                ))}
            </ul>
        )}
    </div>
);

export default LimitResultDisplay;
