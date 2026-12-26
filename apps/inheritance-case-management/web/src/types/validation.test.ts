import { describe, expect, it } from "vitest"
import { createDefaultScheduleSteps, MAX_SCHEDULE_STEPS, type ScheduleTiming } from "@/lib/schedule-plan"
import { saveCaseScheduleSchema } from "./validation"

const steps = createDefaultScheduleSteps()
const base = { addressee: "相続人各位", startMonth: "2026-12", currentStepId: steps[0].id, steps, updatedAt: null }
const accepts = (patch: object) => saveCaseScheduleSchema.safeParse({ ...base, ...patch }).success
const withTiming = (timing: ScheduleTiming) => ({ steps: [{ ...steps[0], timing }] })

describe("案件に保存する工程表の検証", () => {
    it("標準工程は、何も変えずに通る", () => {
        expect(saveCaseScheduleSchema.parse(base)).toEqual(base)
    })
    it("書きかけ（月・日付・内容が空）でも残せる", () => {
        expect(accepts({ startMonth: "", addressee: "" })).toBe(true)
        expect(accepts(withTiming({ mode: "month", value: "" }))).toBe(true)
        expect(accepts(withTiming({ mode: "date", value: "" }))).toBe(true)
        expect(accepts({ steps: [{ ...steps[0], workId: "", title: "" }] })).toBe(true)
    })
    it("実在しない月・日付は通さない", () => {
        expect(accepts({ startMonth: "2026-13" })).toBe(false)
        expect(accepts(withTiming({ mode: "month", value: "2026-00" }))).toBe(false)
        expect(accepts(withTiming({ mode: "date", value: "2026-02-31" }))).toBe(false)
    })
    it("回数の範囲・番号の重複・「今回」の行き先を見る", () => {
        const many = (count: number) => Array.from({ length: count }, (_, i) => ({ ...steps[0], id: i ? `s${i}` : steps[0].id }))
        expect(accepts({ steps: many(MAX_SCHEDULE_STEPS) })).toBe(true)
        expect(accepts({ steps: many(MAX_SCHEDULE_STEPS + 1) })).toBe(false)
        expect(accepts({ steps: [] })).toBe(false)
        expect(accepts({ steps: [steps[0], steps[0]] })).toBe(false)
        expect(accepts({ currentStepId: "nothing" })).toBe(false)
    })
})
