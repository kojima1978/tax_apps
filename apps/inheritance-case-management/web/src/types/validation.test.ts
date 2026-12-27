import { describe, expect, it } from "vitest"
import { createDefaultScheduleSteps, INITIAL_SCHEDULE_WORKS, MAX_SCHEDULE_STEPS, MAX_SCHEDULE_WORK_TASKS, type ScheduleTiming } from "@/lib/schedule-plan"
import { saveCaseScheduleSchema, saveScheduleStandardSchema } from "./validation"

const steps = createDefaultScheduleSteps(INITIAL_SCHEDULE_WORKS)
const base = { addressee: "相続人各位", startMonth: "2026-12", currentStepId: steps[0].id, steps, updatedAt: null }
const accepts = (patch: object) => saveCaseScheduleSchema.safeParse({ ...base, ...patch }).success
const withTiming = (timing: ScheduleTiming) => ({ steps: [{ ...steps[0], timing }] })

describe("設定に保存する標準工程の検証", () => {
    const [work] = INITIAL_SCHEDULE_WORKS
    const parse = (works: unknown) => saveScheduleStandardSchema.safeParse({ works, updatedAt: null })
    const standard = { ...work, isStandard: true }
    it("初期の内容は、何も変えずに通る", () => {
        expect(parse(INITIAL_SCHEDULE_WORKS).data?.works).toEqual(INITIAL_SCHEDULE_WORKS)
    })
    it("前後の空白は落とす", () => {
        expect(parse([{ ...standard, title: " 準備　" }]).data?.works[0].title).toBe("準備")
    })
    it("空の名前・同じ番号・作業の多すぎ・標準の回なしは通さない", () => {
        expect(parse([{ ...standard, title: " " }]).success).toBe(false)
        expect(parse([standard, { ...standard, title: "別の名前" }]).success).toBe(false)
        const tasks = Array.from({ length: MAX_SCHEDULE_WORK_TASKS + 1 }, (_, i) => ({ name: `作業${i}`, standard: false }))
        expect(parse([{ ...standard, client: tasks }]).success).toBe(false)
        expect(parse([{ ...standard, client: tasks.slice(1) }]).success).toBe(true)
        expect(parse([{ ...work, isStandard: false }]).success).toBe(false)
        expect(parse([]).success).toBe(false)
    })
})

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
    it("決定した日付は落とさずに残し、実在しない日だけ止める", () => {
        const decided = (decidedDate: string) => ({ ...base, steps: [{ ...steps[0], decidedDate }] })
        expect(saveCaseScheduleSchema.parse(decided("2026-12-10")).steps[0].decidedDate).toBe("2026-12-10")
        expect(saveCaseScheduleSchema.safeParse(decided("2026-02-31")).success).toBe(false)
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
