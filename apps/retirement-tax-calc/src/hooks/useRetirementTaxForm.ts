import { useState, useCallback, useMemo } from "react";
import { calcRetirementTax, OFFICER_PRESETS, PATTERN_COUNT, type RetirementTaxResult } from "@/lib/retirement-tax";
import {
    buildCalcParams,
    calcSignature,
    dateRangeError,
    INITIAL_FORM,
    resolveServiceYears,
    validateForm,
    type FormErrors,
    type FormState,
} from "@/lib/form-state";
import { formatInputValue } from "@/lib/utils";

const NO_RESULTS = Array<RetirementTaxResult | null>(PATTERN_COUNT).fill(null);

type Calculated = { results: (RetirementTaxResult | null)[]; signature: string };

export const useRetirementTaxForm = () => {
    const [form, setForm] = useState<FormState>(INITIAL_FORM);
    const [calculated, setCalculated] = useState<Calculated | null>(null);
    /** 計算を押したあとだけ、足りない欄の理由を出す（打ち始める前から赤くしない） */
    const [showErrors, setShowErrors] = useState(false);

    const update = useCallback((patch: Partial<FormState>) => {
        setForm((prev) => ({ ...prev, ...patch }));
    }, []);

    const setAmount = useCallback((index: number, value: string) => {
        setForm((prev) => ({
            ...prev,
            amounts: prev.amounts.map((a, i) => (i === index ? formatInputValue(value) : a)),
        }));
    }, []);

    const selectPreset = useCallback((label: string) => {
        const preset = OFFICER_PRESETS.find((p) => p.label === label);
        if (preset) update({ preset: label, multiplier: preset.multiplier.toFixed(1) });
    }, [update]);

    /** 計算する。足りない欄があれば理由を出して false を返す */
    const calculate = (): boolean => {
        const isValid = Object.keys(validateForm(form)).length === 0;
        setShowErrors(!isValid);
        if (!isValid) return false;
        setCalculated({
            results: buildCalcParams(form).map((params) => params && calcRetirementTax(params)),
            signature: calcSignature(form),
        });
        return true;
    };

    const clear = useCallback(() => {
        setForm(INITIAL_FORM);
        setCalculated(null);
        setShowErrors(false);
    }, []);

    const errors = useMemo<FormErrors>(
        () => (showErrors ? validateForm(form) : { years: dateRangeError(form) }),
        [showErrors, form],
    );

    return {
        form,
        serviceYears: resolveServiceYears(form),
        errors,
        update,
        setAmount,
        selectPreset,
        calculate,
        clear,
        results: calculated?.results ?? NO_RESULTS,
        /** 計算したあとで、税額に関わる入力が変わっているか */
        isDirty: calculated !== null && calculated.signature !== calcSignature(form),
    };
};

export type RetirementTaxFormApi = ReturnType<typeof useRetirementTaxForm>;
