import { describe, expect, it } from "vitest"
import type { ProgressStep } from "@/types/shared"
import { findCurrentScheduleId, findNextStep, formatCompactPlan, formatShortTiming, isTimingPast, resolveNextPlan } from "./next-plan"
import type { ScheduleStep } from "./schedule-plan"

const row = (id: string, name: string, date: string | null = null): ProgressStep => ({ id, name, date })
const step = (id: string, timing: ScheduleStep["timing"]) => ({ id, timing }) as ScheduleStep
const schedule = {
    startMonth: "2026-11",
    steps: [step("a", { mode: "auto" }), step("b", { mode: "date", value: "2026-12-15" })],
}

describe("findNextStep", () => {
    it("工程表から写した回があれば、その中の未完了の最初の行", () => {
        expect(findNextStep([row("step-1", "初回連絡"), row("plan-a", "第1回 初回面談", "2026-11-02"), row("plan-b", "第2回 資料")])?.id).toBe("plan-b")
    })
    it("工程表が無ければ、全体の未完了の最初の行", () => {
        expect(findNextStep([row("step-1", "初回連絡", "2026-11-02"), row("step-2", "初回面談")])?.id).toBe("step-2")
    })
    it("全部済んでいれば無い", () => {
        expect(findNextStep([row("step-1", "初回連絡", "2026-11-02")])).toBeUndefined()
    })
})

describe("findCurrentScheduleId", () => {
    const steps = [{ id: "a", title: "初回面談" }, { id: "b", title: "財産の評価" }, { id: "c", title: "申告と納付" }]
    it("写した予定があれば、次の予定と同じ回", () => {
        const progress = [row("step-1", "初回連絡"), row("plan-a", "第1回 初回面談"), row("plan-b", "第2回 財産の評価"), row("plan-c", "第3回 申告と納付")]
        expect(findCurrentScheduleId(progress, steps)).toBe("a")
        const met = progress.map(item => item.id === "plan-a" ? { ...item, date: "2026-11-05" } : item)
        expect(findCurrentScheduleId(met, steps)).toBe("b")
        expect(`plan-${findCurrentScheduleId(met, steps)}`).toBe(findNextStep(met)?.id)
    })
    it("まだ写していなくても、初回面談と訪問の完了日で進む", () => {
        expect(findCurrentScheduleId([row("step-1", "初回連絡"), row("step-2", "初回面談", "2026-11-05")], steps)).toBe("b")
        expect(findCurrentScheduleId([row("step-2", "初回面談", "2026-11-05"), row("v", "2回目訪問", "2026-12-05")], steps)).toBe("c")
    })
    it("全部済んでいれば最後の回、足した回が残っていればその回", () => {
        const done = [row("plan-a", "第1回", "2026-11-05"), row("plan-b", "第2回", "2026-12-05"), row("plan-c", "第3回", "2027-01-05")]
        expect(findCurrentScheduleId(done, steps)).toBe("c")
        expect(findCurrentScheduleId(done, [...steps, { id: "d", title: "追加" }])).toBe("d")
    })
})

describe("isTimingPast", () => {
    it("月だけの予定は、その月の末日までは過ぎていない", () => {
        expect(isTimingPast("2026-11", "2026-11-30")).toBe(false)
        expect(isTimingPast("2026-11", "2026-12-01")).toBe(true)
    })
    it("日付の予定は、翌日から過ぎている", () => {
        expect(isTimingPast("2026-12-15", "2026-12-15")).toBe(false)
        expect(isTimingPast("2026-12-15", "2026-12-16")).toBe(true)
    })
    it("年をまたいでも比べられ、未入力は過ぎたことにしない", () => {
        expect(isTimingPast("2027-01", "2026-12-26")).toBe(false)
        expect(isTimingPast("", "2026-12-26")).toBe(false)
    })
})

describe("formatShortTiming", () => {
    it("今年は年を省き、ほかの年は付ける", () => {
        expect(formatShortTiming("2026-11", "2026-12-26")).toBe("11月ごろ")
        expect(formatShortTiming("2026-12-05", "2026-12-26")).toBe("12月5日（土）")
        expect(formatShortTiming("2027-01", "2026-12-26")).toBe("2027年1月ごろ")
        expect(formatShortTiming("", "2026-12-26")).toBe("")
    })
})

describe("formatCompactPlan", () => {
    it("回と時期だけにし、回が無ければ内容の名前で出す", () => {
        expect(formatCompactPlan({ label: "第1回 初回面談（資料集め）", timing: "2026-11" })).toBe("第1回 11月")
        expect(formatCompactPlan({ label: "第10回 申告と納付", timing: "2027-01-05" })).toBe("第10回 1/5（火）")
        expect(formatCompactPlan({ label: "第2回 財産の評価", timing: "" })).toBe("第2回")
        expect(formatCompactPlan({ label: "追加の打合せ", timing: "2026-12" })).toBe("追加の打合せ 12月")
    })
})

describe("resolveNextPlan", () => {
    it("次の回の名前と、工程表の時期を返す", () => {
        const progress = [row("step-1", "初回連絡"), row("plan-a", "初回面談"), row("plan-b", "第2回 資料のお預かり")]
        expect(resolveNextPlan(progress, schedule)).toEqual({ label: "第1回 初回面談", timing: "2026-11" })
        expect(resolveNextPlan([progress[0], { ...progress[1], date: "2026-11-05" }, progress[2]], schedule)).toEqual({ label: "第2回 資料のお預かり", timing: "2026-12-15" })
    })
    it("工程表から消えた回は、時期を空にする", () => {
        expect(resolveNextPlan([row("plan-x", "第9回 追加")], schedule)?.timing).toBe("")
    })
    it("工程表の無い案件・写していない案件・全部済んだ案件は出さない", () => {
        expect(resolveNextPlan([row("plan-a", "第1回")], null)).toBeNull()
        expect(resolveNextPlan([row("step-1", "初回連絡")], schedule)).toBeNull()
        expect(resolveNextPlan([row("plan-a", "第1回", "2026-11-05")], schedule)).toBeNull()
    })
})
