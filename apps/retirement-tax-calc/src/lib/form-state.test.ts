import { describe, expect, it } from "vitest";
import {
    buildCalcParams,
    calcSignature,
    dateRangeError,
    INITIAL_FORM,
    resolveServiceYears,
    retirementTypeNotice,
    validateForm,
    type FormState,
} from "./form-state";

const form = (patch: Partial<FormState>): FormState => ({ ...INITIAL_FORM, ...patch });
const filled = form({ amounts: ["30,000,000", "", "20,000,000"], directYears: "30" });

describe("勤続年数", () => {
    it("選んでいる入力方法の値だけを使う", () => {
        const both = { directYears: "10", startDate: "2000-04-01", endDate: "2022-03-31" };
        expect(resolveServiceYears(form({ ...both, yearsMode: "direct" }))).toBe(10);
        expect(resolveServiceYears(form({ ...both, yearsMode: "date" }))).toBe(22);
    });

    it("日付の年を打ち間違えて99年を超えたら計算に使わない", () => {
        const typo = form({ yearsMode: "date", startDate: "1026-04-01", endDate: "2026-03-31" });
        expect(resolveServiceYears(typo)).toBe(0);
        expect(dateRangeError(typo)).toContain("99年");
    });

    it("退職日が先なら理由を返し、片方だけの間は黙っている", () => {
        expect(dateRangeError(form({ yearsMode: "date", startDate: "2026-04-01", endDate: "2026-03-31" }))).toContain("退職日");
        expect(dateRangeError(form({ yearsMode: "date", startDate: "2026-04-01" }))).toBeUndefined();
    });
});

describe("validateForm", () => {
    it("足りない欄ごとに理由を返す", () => {
        expect(Object.keys(validateForm(INITIAL_FORM))).toEqual(["amounts", "years"]);
        expect(validateForm(form({ directYears: "30" }))).toEqual({ amounts: expect.any(String) });
        expect(validateForm(form({ amounts: ["0", "", ""], directYears: "30" })).amounts).toBeDefined();
        expect(validateForm(filled)).toEqual({});
    });
});

describe("calcSignature", () => {
    it("入力を変えると変わり、戻すと元と同じになる", () => {
        const before = calcSignature(filled);
        expect(calcSignature({ ...filled, directYears: "31" })).not.toBe(before);
        expect(calcSignature({ ...filled, directYears: "30" })).toBe(before);
    });

    it("税額に関わらない欄では変わらない", () => {
        expect(calcSignature({ ...filled, isOfficer: true, monthlyComp: "700,000" })).toBe(calcSignature(filled));
    });

    it("金額の無い案は計算しない", () => {
        expect(buildCalcParams(filled).map((p) => p?.amount ?? null)).toEqual([30_000_000, null, 20_000_000]);
    });
});

describe("retirementTypeNotice", () => {
    it("5年以下の区分で5年を超えたときだけ出す", () => {
        expect(retirementTypeNotice(form({ retirementType: "officer", directYears: "5" }))).toBeUndefined();
        expect(retirementTypeNotice(form({ retirementType: "officer", directYears: "6" }))).toBeDefined();
        expect(retirementTypeNotice(form({ retirementType: "short_term", directYears: "6" }))).toBeDefined();
        expect(retirementTypeNotice(form({ directYears: "30" }))).toBeUndefined();
    });
});
