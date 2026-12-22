import { useId } from "react";
import InputWithUnit from "./InputWithUnit";
import FormField from "./FormField";
import ToggleButtonGroup from "./ToggleButtonGroup";
import type { FormState } from "@/lib/form-state";
import { formatIsoDateWareki, toDigits } from "@/lib/utils";

const MODES = [
    { value: "direct", label: "直接入力" },
    { value: "date", label: "日付から計算" },
] as const;

const DATE_FIELDS = [
    { key: "startDate", label: "勤続開始日" },
    { key: "endDate", label: "退職日" },
] as const;

type ServiceYearsInputProps = {
    form: FormState;
    serviceYears: number;
    error?: string;
    onChange: (patch: Partial<FormState>) => void;
};

const ServiceYearsInput = ({ form, serviceYears, error, onChange }: ServiceYearsInputProps) => {
    const baseId = useId();
    const errorId = `${baseId}-error`;
    const invalidProps = error ? { "aria-invalid": true, "aria-describedby": errorId } : {};

    return (
        <FormField label="勤続年数" error={error} errorId={errorId}>
            <ToggleButtonGroup
                options={MODES}
                selected={form.yearsMode}
                onChange={(yearsMode) => onChange({ yearsMode })}
                label="勤続年数の入力方法"
            />

            {form.yearsMode === "direct" ? (
                <InputWithUnit
                    unit="年"
                    className="w-years"
                    aria-label="勤続年数"
                    value={form.directYears}
                    onChange={(e) => onChange({ directYears: toDigits(e.target.value, 2) })}
                    placeholder="30"
                    {...invalidProps}
                />
            ) : (
                <>
                    <div className="date-inputs">
                        {DATE_FIELDS.map(({ key, label }) => (
                            <div key={key} className="date-field">
                                <label htmlFor={`${baseId}-${key}`}>{label}</label>
                                <input
                                    type="date"
                                    id={`${baseId}-${key}`}
                                    max="9999-12-31"
                                    value={form[key]}
                                    onChange={(e) => onChange({ [key]: e.target.value })}
                                    {...invalidProps}
                                />
                                <span className="wareki">{formatIsoDateWareki(form[key])}</span>
                            </div>
                        ))}
                    </div>
                    {serviceYears > 0 && (
                        <p className="calc-result-note">
                            勤続年数 <strong>{serviceYears}年</strong>（1年未満切上げ）
                        </p>
                    )}
                </>
            )}
        </FormField>
    );
};

export default ServiceYearsInput;
