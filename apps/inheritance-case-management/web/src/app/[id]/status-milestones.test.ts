import { describe, expect, it } from "vitest"
import type { InheritanceCase } from "@/types/shared"
import { emptyMilestoneMemory, selectStatusWithMilestones } from "./status-milestones"

const base: InheritanceCase = {
    id: 1, deceasedName: "確認用", dateOfDeath: "2026-01-01", fiscalYear: 2026,
    status: "見積前", feeAmount: 0, taxAmount: 0, estimateAmount: 0, propertyValue: 0,
    referralFeeAmount: 0, estimateReferralFeeAmount: 0,
}
const paid: InheritanceCase = {
    ...base, status: "入金済", caseAddedDate: "2026-02-01", caseCompletedDate: "2026-08-01", billedDate: "2026-08-10", paidDate: "2026-09-01",
}

/** 画面と同じように、続けてステータスを押す */
function openCase(saved: InheritanceCase) {
    let data = saved
    let memory = emptyMilestoneMemory()
    return {
        select(status: InheritanceCase["status"], today = "2026-12-23") {
            const result = selectStatusWithMilestones({ data, status, memory, saved, today })
            data = { ...data, ...result.patch }
            memory = result.memory
            return data
        },
        edit(patch: Partial<InheritanceCase>) { data = { ...data, ...patch } },
    }
}

describe("ステータスと節目の日付", () => {
    it("進めると空欄だけが今日になり、入っている日付は動かない", () => {
        const form = openCase({ ...base, status: "受託", caseAddedDate: "2026-02-01" })
        expect(form.select("請求済")).toMatchObject({
            status: "請求済", caseAddedDate: "2026-02-01", caseCompletedDate: "2026-12-23", billedDate: "2026-12-23",
        })
    })

    it("戻すと未到達の日付が消え、元のステータスへ戻すと元の日付に戻る", () => {
        const form = openCase(paid)
        expect(form.select("手続中")).toMatchObject({ caseAddedDate: "2026-02-01", caseCompletedDate: null, billedDate: null, paidDate: null })
        expect(form.select("入金済")).toEqual(paid)
    })

    it("見送りを挟んでも元の日付に戻る", () => {
        const form = openCase(paid)
        expect(form.select("見送り")).toMatchObject({ caseAddedDate: null, paidDate: null })
        expect(form.select("入金済")).toEqual(paid)
    })

    it("保存前に手で直した日付も戻る", () => {
        const form = openCase(paid)
        form.edit({ paidDate: "2026-09-15" })
        form.select("請求済")
        expect(form.select("入金済").paidDate).toBe("2026-09-15")
    })

    it("押し間違いで自動で入った日付は覚えず、あとで進めた日の日付を入れる", () => {
        const form = openCase({ ...base, status: "手続中", caseAddedDate: "2026-02-01" })
        form.select("申告済", "2026-12-23")
        form.select("手続中", "2026-12-23")
        expect(form.select("申告済", "2026-12-25").caseCompletedDate).toBe("2026-12-25")
    })

    it("下書きから戻って日付が消えていても、保存済みの日付に戻る", () => {
        const { patch } = selectStatusWithMilestones({
            data: { ...paid, status: "請求済", paidDate: null }, status: "入金済",
            memory: emptyMilestoneMemory(), saved: paid, today: "2026-12-23",
        })
        expect(patch.paidDate).toBe("2026-09-01")
    })
})
