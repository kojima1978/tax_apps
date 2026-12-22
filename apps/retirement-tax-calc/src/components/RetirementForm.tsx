import { useId, type FormEvent, type Ref } from "react";
import InputWithUnit from "./InputWithUnit";
import FormField from "./FormField";
import ServiceYearsInput from "./ServiceYearsInput";
import OfficerLimitSection from "./OfficerLimitSection";
import CheckboxField from "./CheckboxField";
import { RETIREMENT_TYPES, RETIREMENT_TYPE_LABELS, PATTERN_LABELS } from "@/lib/retirement-tax";
import { TAX_RATES, AVAILABLE_YEARS, CURRENT_YEAR_NOTICE } from "@/lib/tax-rates";
import { retirementTypeNotice } from "@/lib/form-state";
import type { RetirementTaxFormApi } from "@/hooks/useRetirementTaxForm";

type RetirementFormProps = {
    ref: Ref<HTMLFormElement>;
    formApi: RetirementTaxFormApi;
    onSubmit: (e: FormEvent) => void;
};

const RetirementForm = ({ ref, formApi, onSubmit }: RetirementFormProps) => {
    const { form, serviceYears, errors, update, setAmount, clear } = formApi;
    const yearId = useId();
    const amountErrorId = useId();

    const showOfficer = form.retirementType !== "short_term";
    const typeNotice = retirementTypeNotice(form);

    return (
        <form className="form-section" ref={ref} onSubmit={onSubmit} noValidate>
            {/* 退職金額（3パターン横並び） */}
            <FormField label="退職金支給額（最大3案を比較できます）" error={errors.amounts} errorId={amountErrorId}>
                <div className="pattern-inputs">
                    {PATTERN_LABELS.map((label, i) => (
                        <div key={label} className={`pattern-input-item${form.amounts[i] ? " has-value" : ""}`}>
                            <span className={`pattern-label pattern-${i}`} aria-hidden="true">{label}</span>
                            <InputWithUnit
                                unit="円"
                                className="w-amount"
                                aria-label={`${label}の退職金支給額`}
                                maxLength={15}
                                value={form.amounts[i]}
                                onChange={(e) => setAmount(i, e.target.value)}
                                placeholder={i === 0 ? "例: 20,000,000" : ""}
                                aria-invalid={errors.amounts && i === 0 ? true : undefined}
                                aria-describedby={errors.amounts ? amountErrorId : undefined}
                            />
                        </div>
                    ))}
                </div>
            </FormField>

            {/* 役員退職金チェック（短期退職手当等以外で表示） — 支給額の直下 */}
            {showOfficer && (
                <CheckboxField
                    checked={form.isOfficer}
                    onChange={(isOfficer) => update({ isOfficer })}
                    label="役員退職金である"
                    description="限度額（最終月額報酬 × 功績倍率 × 勤続年数）を計算します"
                />
            )}

            {form.isOfficer && showOfficer && <OfficerLimitSection {...formApi} />}

            {/* 条件設定（2列グリッド） */}
            <div className="form-row">
                <FormField label="退職区分">
                    <div className="radio-group">
                        {RETIREMENT_TYPES.map((type) => (
                            <label key={type} className="radio-label">
                                <input
                                    type="radio"
                                    name="retirementType"
                                    value={type}
                                    checked={form.retirementType === type}
                                    onChange={() => update({ retirementType: type })}
                                />
                                <span>{RETIREMENT_TYPE_LABELS[type]}</span>
                            </label>
                        ))}
                    </div>
                    {typeNotice && <p className="field-notice no-print" role="status">{typeNotice}</p>}
                </FormField>

                <ServiceYearsInput form={form} serviceYears={serviceYears} error={errors.years} onChange={update} />

                <CheckboxField
                    checked={form.isDisability}
                    onChange={(isDisability) => update({ isDisability })}
                    label="障害者になったことに直接基因して退職した"
                    description="控除額に100万円が加算されます"
                />

                <FormField label="適用税率年度" htmlFor={yearId}>
                    <select
                        id={yearId}
                        className="w-tax-year"
                        value={form.taxYear}
                        onChange={(e) => update({ taxYear: e.target.value })}
                    >
                        {AVAILABLE_YEARS.map((year) => (
                            <option key={year} value={year}>
                                {TAX_RATES[year].label}
                            </option>
                        ))}
                    </select>
                    {CURRENT_YEAR_NOTICE && (
                        <p className="field-notice" role="note">{CURRENT_YEAR_NOTICE}</p>
                    )}
                </FormField>
            </div>

            <div className="form-buttons no-print">
                <button type="submit" className="btn-calc">
                    計算する
                    <span className="btn-shortcut">Ctrl+Enter</span>
                </button>
                <button type="button" className="btn-clear" onClick={clear}>
                    クリア
                </button>
            </div>
        </form>
    );
};

export default RetirementForm;
