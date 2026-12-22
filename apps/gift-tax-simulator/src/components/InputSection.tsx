import { useRef, type KeyboardEvent } from 'react';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import type { GiftFormInput } from '@/hooks/useGiftForm';
import { keepCaretOnFormat } from '@/lib/caret';
import { GIFT_TYPE_OPTIONS } from '@/lib/tax-calculation';
import { formatCurrency, formatJapaneseAmount, formatMan, parseFormattedNumber } from '@/lib/utils';
import ErrorMessage from './shared/ErrorMessage';

// 相談でよく出る金額。空の画面から1回の操作で結果を見られるようにする
const QUICK_AMOUNTS = [3_000_000, 5_000_000, 10_000_000, 20_000_000, 30_000_000];

type Props = {
    input: GiftFormInput;
    errorMsg: string;
};

const InputSection = ({ input, errorMsg }: Props) => {
    const { amount, setAmount, giftType, setGiftType, reset } = input;
    const amountInputRef = useRef<HTMLInputElement>(null);
    const amountValue = parseFormattedNumber(amount);
    const selectedType = GIFT_TYPE_OPTIONS.find(({ value }) => value === giftType);

    // 結果は入力と同時に出ているので、Enter は確定としてキーボードを閉じるだけ
    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
    };

    const handleReset = () => {
        reset();
        amountInputRef.current?.focus();
    };

    return (
        <div className="input-section">
            <noscript>
                <div className="noscript-warning">
                    ※このアプリを使用するにはJavaScriptを有効にしてください。
                </div>
            </noscript>

            <div className="input-group-row gift-input-row">
                <div className="input-item gift-amount-field">
                    <div className="gift-field-heading">
                        <label htmlFor="giftAmount">贈与金額 (円)</label>
                        {amountValue > 0 && (
                            <span className="gift-amount-reading no-print">
                                ＝{formatJapaneseAmount(amountValue)}
                            </span>
                        )}
                    </div>
                    <input
                        ref={amountInputRef}
                        type="text"
                        id="giftAmount"
                        placeholder="例: 10,000,000"
                        autoComplete="off"
                        inputMode="numeric"
                        value={amount}
                        onChange={(e) => {
                            keepCaretOnFormat(e);
                            setAmount(e.target.value);
                        }}
                        onKeyDown={handleKeyDown}
                        aria-invalid={Boolean(errorMsg)}
                        aria-describedby={errorMsg ? 'giftAmountError' : undefined}
                    />
                </div>

                <div className="input-item gift-type-field">
                    <div className="gift-field-heading">
                        <span className="input-item-label" id="giftTypeLabel">贈与区分</span>
                    </div>
                    <div className="gift-type-options no-print" role="radiogroup" aria-labelledby="giftTypeLabel">
                        {GIFT_TYPE_OPTIONS.map(({ value, label, description }) => (
                            <label key={value} className="gift-type-option">
                                <input
                                    type="radio"
                                    name="giftType"
                                    value={value}
                                    checked={giftType === value}
                                    onChange={() => setGiftType(value)}
                                />
                                <span>
                                    <strong>{label}</strong>
                                    <small>{description}</small>
                                </span>
                            </label>
                        ))}
                    </div>
                    {selectedType && (
                        <p className="print-only gift-type-print">
                            {selectedType.label}（{selectedType.description}）
                        </p>
                    )}
                </div>
            </div>

            <div className="input-helper-actions no-print">
                {QUICK_AMOUNTS.map((value) => (
                    <button
                        key={value}
                        type="button"
                        className="btn-input-helper"
                        aria-pressed={amountValue === value}
                        onClick={() => setAmount(formatCurrency(value))}
                    >
                        {formatMan(value)}
                    </button>
                ))}
                <button type="button" className="btn-input-helper gift-reset" onClick={handleReset}>
                    <RotateCcw aria-hidden="true" />
                    入力を消す
                </button>
            </div>
            <div id="giftAmountError">
                <ErrorMessage message={errorMsg} />
            </div>
        </div>
    );
};

export default InputSection;
