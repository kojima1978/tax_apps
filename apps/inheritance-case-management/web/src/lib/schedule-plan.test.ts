import { describe, expect, it } from "vitest"
import {
    addScheduleStep, addYearMonths, chooseScheduleWork, createDefaultScheduleSteps, currentScheduleIndex, DEFAULT_SCHEDULE_WORK_IDS,
    formatScheduleMonth, formatScheduleTiming, isDefaultSchedule, MAX_SCHEDULE_STEPS, resolveScheduleTimings, restoreScheduleSteps, SCHEDULE_WORKS, scheduleDeadline,
    scheduleTaskOptions, scheduleTasks, scheduleTimingWarnings, toggleScheduleTask, type ScheduleTiming,
} from "./schedule-plan"

const stepsWith = (...timings: ScheduleTiming[]) =>
    timings.map((timing, index) => chooseScheduleWork({ id: String(index), timing }, "extra"))
const auto: ScheduleTiming = { mode: "auto" }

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

describe("時期の選び方", () => {
    it("途中の回を決めると、後ろの回はそこから月1回で続く", () => {
        const steps = stepsWith(auto, { mode: "date", value: "2027-02-10" }, auto, { mode: "month", value: "2027-06" }, auto)
        expect(resolveScheduleTimings("2026-12", steps)).toEqual(["2026-12", "2027-02-10", "2027-03", "2027-06", "2027-07"])
    })
    it("未入力の回があっても後ろの回は1か月ずつ進む", () => {
        expect(resolveScheduleTimings("2026-12", stepsWith(auto, { mode: "date", value: "" }, auto))).toEqual(["2026-12", "", "2027-02"])
        expect(resolveScheduleTimings("", stepsWith(auto, auto))).toEqual(["", ""])
    })
    it("日付は曜日まで、月は「ごろ」で出す", () => {
        expect(formatScheduleTiming("2027-01-15")).toBe("令和9年1月15日（金）")
        expect(formatScheduleTiming("2027-01")).toBe("令和9年1月ごろ")
        expect(formatScheduleTiming("")).toBe("")
    })
})

describe("標準の作業", () => {
    it("はじめの回はすべて登録済みの作業で、名前と作業が入っている", () => {
        const steps = createDefaultScheduleSteps()
        expect(steps.map(step => step.workId)).toEqual([...DEFAULT_SCHEDULE_WORK_IDS])
        for (const step of steps) {
            expect(step.title).not.toBe("")
            expect(scheduleTasks(step, "client").length).toBeGreaterThan(0)
            expect(scheduleTasks(step, "office").length).toBeGreaterThan(0)
        }
    })
    it("標準工程から変えたかどうかが分かり、元の選び方に戻せば標準と見なす", () => {
        const steps = createDefaultScheduleSteps()
        expect(isDefaultSchedule(steps)).toBe(true)
        expect(isDefaultSchedule(addScheduleStep(steps, "extra"))).toBe(false)
        expect(isDefaultSchedule(steps.map((step, i) => i ? step : { ...step, timing: { mode: "month", value: "2027-01" } }))).toBe(false)
        const off = toggleScheduleTask(steps[0], "office", "内容の確認")
        expect(isDefaultSchedule([off, ...steps.slice(1)])).toBe(false)
        expect(isDefaultSchedule([toggleScheduleTask(off, "office", "内容の確認"), ...steps.slice(1)])).toBe(true)
    })
    it("登録に重複や、候補より多い標準の数が無い", () => {
        expect(new Set(SCHEDULE_WORKS.map(work => work.id)).size).toBe(SCHEDULE_WORKS.length)
        for (const { client, office } of SCHEDULE_WORKS) for (const side of [client, office]) {
            expect(new Set(side.tasks).size).toBe(side.tasks.length)
            expect(side.standard).toBeLessThanOrEqual(side.tasks.length)
        }
    })
    it("内容を選び直すと作業が入れ替わり、時期は残る", () => {
        const step = { ...chooseScheduleWork({ id: "a", timing: { mode: "month", value: "2027-05" } }, "documents"), clientOther: "メモ" }
        const next = chooseScheduleWork(step, "filing")
        expect(next).toMatchObject({ id: "a", title: "申告と納付", client: ["相続税の納付"], clientOther: "", timing: { mode: "month", value: "2027-05" } })
        expect(chooseScheduleWork(step, "")).toMatchObject({ workId: "", title: "", client: [], office: [] })
    })
    it("作業の付け外しは候補の順に並び、自由入力は最後に付く", () => {
        let step = chooseScheduleWork({ id: "a", timing: auto }, "agreement")
        step = toggleScheduleTask(step, "client", "内容のご確認")
        expect(step.client).toEqual(["署名と実印の押印", "印鑑証明書のご用意"])
        step = toggleScheduleTask(step, "client", "内容のご確認")
        expect(scheduleTasks({ ...step, clientOther: " 委任状 " }, "client")).toEqual(["内容のご確認", "署名と実印の押印", "印鑑証明書のご用意", "委任状"])
    })
})

describe("保存した工程表を開く", () => {
    const [first] = createDefaultScheduleSteps()
    it("保存したまま開けば、標準工程は標準工程のまま", () => {
        const saved = JSON.parse(JSON.stringify(createDefaultScheduleSteps()))
        expect(restoreScheduleSteps(saved)).toEqual(createDefaultScheduleSteps())
        expect(isDefaultSchedule(restoreScheduleSteps(saved))).toBe(true)
    })
    it("登録から外れた作業も、印を外すまで残る", () => {
        const step = { ...first, client: ["前の版の作業", ...first.client] }
        expect(scheduleTaskOptions(step, "client").at(-1)).toBe("前の版の作業")
        const toggled = toggleScheduleTask(step, "client", first.client[0])
        expect(toggled.client).toContain("前の版の作業")
        expect(toggleScheduleTask(toggled, "client", "前の版の作業").client).not.toContain("前の版の作業")
    })
    it("内容の名前は今の登録に合わせ、登録から消えた内容は自由入力として残す", () => {
        expect(restoreScheduleSteps([{ ...first, title: "前の名前" }])[0].title).toBe(first.title)
        expect(restoreScheduleSteps([{ ...first, workId: "removed", title: "前の名前" }])[0]).toMatchObject({ workId: "", title: "前の名前" })
    })
})

describe("回数の増減", () => {
    it("足した回は最後の回の手前に入る", () => {
        const steps = addScheduleStep(createDefaultScheduleSteps(), "extra")
        expect(steps).toHaveLength(DEFAULT_SCHEDULE_WORK_IDS.length + 1)
        expect(steps.at(-2)?.id).toBe("extra")
        expect(steps.at(-1)?.id).toBe("filing")
    })
    it("上限を超えて足さない", () => {
        let steps = createDefaultScheduleSteps()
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
    it("期限を過ぎる回があるときだけ注意を出す（月だけの回は月で、日付の回は日で比べる）", () => {
        expect(scheduleTimingWarnings(["2027-01", "2027-02"], "2027-02-16")).toEqual([])
        expect(scheduleTimingWarnings(["2027-02-16"], "2027-02-16")).toEqual([])
        expect(scheduleTimingWarnings(["2027-02-17"], "2027-02-16")[0]).toContain("令和9年2月17日（水）")
        expect(scheduleTimingWarnings(["2027-02", "2027-03"], "2027-02-16")[0]).toContain("第2回（令和9年3月ごろ）")
        expect(scheduleTimingWarnings(["2027-03"], "")).toEqual([])
    })
    it("時期の未入力と、前後の入れ替わりを知らせる", () => {
        expect(scheduleTimingWarnings(["2027-03-10", "2027-03-01"], "")).toEqual(["第2回が第1回より前の時期になっています。"])
        expect(scheduleTimingWarnings(["2027-03-10", "2027-03"], "")).toEqual([])
        expect(scheduleTimingWarnings(["2027-03", ""], "")).toEqual(["第2回の時期を入れてください。"])
    })
})
