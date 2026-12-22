import { useId } from "react";
import InputWithUnit from "./InputWithUnit";
import FormField from "./FormField";
import LimitResultDisplay from "./LimitResultDisplay";
import ToggleButtonGroup from "./ToggleButtonGroup";
import { OFFICER_PRESETS, calcOfficerLimit } from "@/lib/retirement-tax";
import type { RetirementTaxFormApi } from "@/hooks/useRetirementTaxForm";
import { formatDecimalInput, formatInputValue, parseFormattedNumber, toDigits } from "@/lib/utils";

const PRESET_OPTIONS = OFFICER_PRESETS.map((p) => ({ value: p.label, label: p.label }));

type OfficerLimitSectionProps = Pick<
    RetirementTaxFormApi,
    "form" | "serviceYears" | "update" | "setAmount" | "selectPreset"
>;

const OfficerLimitSection = ({ form, serviceYears, update, setAmount, selectPreset }: OfficerLimitSectionProps) => {
    const compId = useId();
    const multId = useId();
    const yearsId = useId();

    const monthlyComp = parseFormattedNumber(form.monthlyComp);
    const limit = calcOfficerLimit(monthlyComp, Number(form.multiplier) || 0, serviceYears);
    const isDateMode = form.yearsMode === "date";

    return (
        <section className="officer-limit-section">
            <h2 className="section-subtitle">役員退職金限度額</h2>

            <div className="officer-inputs">
                <FormField label="最終月額報酬" htmlFor={compId}>
                    <InputWithUnit
                        unit="円"
                        id={compId}
                        className="w-amount"
                        maxLength={15}
                        value={form.monthlyComp}
                        onChange={(e) => update({ monthlyComp: formatInputValue(e.target.value) })}
                        placeholder="例: 1,000,000"
                    />
                </FormField>
                <FormField label="功績倍率" htmlFor={multId}>
                    <InputWithUnit
                        unit="倍"
                        id={multId}
                        className="w-years"
                        inputMode="decimal"
                        value={form.multiplier}
                        onChange={(e) => update({ multiplier: formatDecimalInput(e.target.value), preset: "" })}
                    />
                </FormField>
                <FormField label="勤続年数" htmlFor={yearsId}>
                    <InputWithUnit
                        unit="年"
                        id={yearsId}
                        className="w-years"
                        value={isDateMode ? serviceYears || "" : form.directYears}
                        readOnly={isDateMode}
                        title={isDateMode ? "下の「日付から計算」の年数です" : undefined}
                        onChange={(e) => update({ directYears: toDigits(e.target.value, 2) })}
                    />
                </FormField>
                <FormField label="役職から倍率を選ぶ" className="no-print">
                    <ToggleButtonGroup
                        options={PRESET_OPTIONS}
                        selected={form.preset}
                        onChange={selectPreset}
                        label="役職"
                        className="preset-buttons"
                    />
                </FormField>
            </div>

            {limit > 0 ? (
                <LimitResultDisplay
                    limit={limit}
                    formula={`${form.monthlyComp}円 × ${form.multiplier} × ${serviceYears}年`}
                    amounts={form.amounts.map(parseFormattedNumber)}
                    onApplyToAmount={(index) => setAmount(index, String(limit))}
                />
            ) : (
                <p className="limit-hint no-print">最終月額報酬・功績倍率・勤続年数を入力すると、限度額を表示します</p>
            )}
        </section>
    );
};

export default OfficerLimitSection;
