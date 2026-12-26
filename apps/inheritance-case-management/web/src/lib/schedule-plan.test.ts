import { describe, expect, it } from "vitest"
import {
    addScheduleStep, addYearMonths, currentScheduleIndex, DEFAULT_SCHEDULE_STEPS,
    formatScheduleMonth, MAX_SCHEDULE_STEPS, scheduleDeadline, scheduleOverrunWarning,
} from "./schedule-plan"

describe("工程表の時期", () => {
    it("月1回ずつ、年をまたいで進む", () => {
        expect([0, 1, 2].map(n => addYearMonths("2026-11", n))).toEqual(["2026-11", "2026-12", "2027-01"])
        expect(formatScheduleMonth("2027-01")).toBe("令和9年1月ごろ")
    })
    it("読めない月は空文字", () => {
        expect(addYearMonths("", 1)).toBe("")
        expect(formatScheduleMonth("")).toBe("")
    })
    it("今回は今日の月から決め、範囲の外は端に寄せる", () => {
        expect(currentScheduleIndex("2026-12", "2026-12-26", 5)).toBe(0)
        expect(currentScheduleIndex("2026-12", "2027-02-01", 5)).toBe(2)
        expect(currentScheduleIndex("2027-03", "2026-12-26", 5)).toBe(0)
        expect(currentScheduleIndex("2025-01", "2026-12-26", 5)).toBe(4)
    })
})

describe("回数の増減", () => {
    it("足した回は最後の回の手前に入る", () => {
        const steps = addScheduleStep(DEFAULT_SCHEDULE_STEPS, "extra")
        expect(steps).toHaveLength(DEFAULT_SCHEDULE_STEPS.length + 1)
        expect(steps.at(-2)?.id).toBe("extra")
        expect(steps.at(-1)?.id).toBe("filing")
    })
    it("上限を超えて足さない", () => {
        let steps = [...DEFAULT_SCHEDULE_STEPS]
        for (let i = 0; i < 20; i++) steps = addScheduleStep(steps, `extra-${i}`)
        expect(steps).toHaveLength(MAX_SCHEDULE_STEPS)
    })
})

describe("申告期限", () => {
    it("画面と同じ計算の期限（休みに当たれば休み明け）を返す", () => {
        expect(scheduleDeadline("2026-04-16T00:00:00.000Z")).toBe("2027-02-16")
        expect(scheduleDeadline("2026-01-31")).toBe("2026-11-30")
        expect(scheduleDeadline("2026-04-30")).toBe("2027-03-01")
        expect(scheduleDeadline("")).toBe("")
    })
    it("最後の回が期限の月を過ぎるときだけ注意を出す", () => {
        expect(scheduleOverrunWarning("2026-10", 5, "2027-02-16")).toBe("")
        expect(scheduleOverrunWarning("2026-11", 5, "2027-02-16")).toContain("令和9年3月ごろ")
        expect(scheduleOverrunWarning("2026-11", 5, "")).toBe("")
    })
})
