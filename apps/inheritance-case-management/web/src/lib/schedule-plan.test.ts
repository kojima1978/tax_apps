import { describe, expect, it } from "vitest"
import {
    addScheduleStep, addYearMonths, chooseScheduleWork, createDefaultScheduleSteps, currentScheduleIndex, INITIAL_SCHEDULE_WORKS,
    formatScheduleMonth, formatScheduleTiming, isDefaultSchedule, isMonthlySchedule, MAX_SCHEDULE_STEPS, resetScheduleSteps, resolveSchedulePlan, resolveScheduleTimings, restoreScheduleSteps, scheduleDeadline, scheduleMonthOptions, scheduleStepChange,
    scheduleTaskOptions, scheduleStepTitle, scheduleTasks, scheduleTimingWarnings, scheduleWorksErrors, dropEmptyScheduleTasks, moveById, moveScheduleWork, standardScheduleStep, standardScheduleWorks, toggleScheduleTask, type ScheduleTiming, type ScheduleWork,
} from "./schedule-plan"

const WORKS = INITIAL_SCHEDULE_WORKS
const stepsWith = (...timings: ScheduleTiming[]) =>
    timings.map((timing, index) => chooseScheduleWork(WORKS, { id: String(index), timing }, "extra"))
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

describe("時期の目安の選択肢", () => {
    it("初回の月から1年半分を順に並べる", () => {
        const months = scheduleMonthOptions("2026-11", "")
        expect(months).toHaveLength(18)
        expect([months[0], months[2], months.at(-1)]).toEqual(["2026-11", "2027-01", "2028-04"])
    })
    it("範囲の外の月を保存してあれば、時期の順に残す", () => {
        expect(scheduleMonthOptions("2026-11", "2026-09")[0]).toBe("2026-09")
        expect(scheduleMonthOptions("2026-11", "2029-01").at(-1)).toBe("2029-01")
        expect(scheduleMonthOptions("2026-11", "2027-01")).toHaveLength(18)
    })
    it("月を決めた回でも、「前回の翌月」なら何月になるかが分かる", () => {
        const plan = resolveSchedulePlan("2026-11", stepsWith(auto, { mode: "month", value: "2027-03" }, auto))
        expect(plan.map(({ auto }) => auto)).toEqual(["2026-11", "2026-12", "2027-04"])
    })
})

describe("決定した日付", () => {
    const steps = createDefaultScheduleSteps(WORKS)
    const decided = steps.map((step, index) => index === 1 ? { ...step, decidedDate: "2027-02-10" } : step)

    it("目安は残したまま予定はその日になり、後ろの回はそこから月1回で続く", () => {
        const plan = resolveSchedulePlan("2026-12", decided)
        expect(plan[1]).toMatchObject({ guide: "2027-01", timing: "2027-02-10" })
        expect(plan[2]).toMatchObject({ guide: "2027-03", timing: "2027-03" })
    })
    it("月1回と言えるのは、毎月続いているときだけ", () => {
        expect(isMonthlySchedule(resolveScheduleTimings("2026-12", steps))).toBe(true)
        expect(isMonthlySchedule(["2026-12-10", "2027-01"])).toBe(true)
        expect(isMonthlySchedule(resolveScheduleTimings("2026-12", decided))).toBe(false)
    })
    it("入れても標準のままで、内容を変えたり標準に戻したりしても消えない", () => {
        expect(isDefaultSchedule(WORKS, decided)).toBe(true)
        expect(chooseScheduleWork(WORKS, decided[1], "agreement").decidedDate).toBe("2027-02-10")
        expect(resetScheduleSteps(WORKS, decided.slice(1)).map(step => step.decidedDate)).toEqual([undefined, "2027-02-10", undefined, undefined, undefined])
    })
    it("保存した日付を読み戻し、以前の「日付を選ぶ」は目安の月と決定した日付に分ける", () => {
        expect(restoreScheduleSteps(WORKS, decided)).toEqual(decided)
        const [old, empty] = restoreScheduleSteps(WORKS, stepsWith({ mode: "date", value: "2027-02-10" }, { mode: "date", value: "" }))
        expect(old).toMatchObject({ timing: { mode: "month", value: "2027-02" }, decidedDate: "2027-02-10" })
        expect(empty.timing).toEqual(auto)
        expect(empty.decidedDate).toBeUndefined()
    })
})

describe("標準の作業", () => {
    it("はじめの回はすべて登録済みの作業で、名前と作業が入っている", () => {
        const steps = createDefaultScheduleSteps(WORKS)
        expect(steps.map(step => step.workId)).toEqual(["documents", "valuation", "division", "review", "filing"])
        for (const step of steps) {
            expect(step.title).not.toBe("")
            expect(scheduleTasks(step, "client").length).toBeGreaterThan(0)
            expect(scheduleTasks(step, "office").length).toBeGreaterThan(0)
        }
    })
    it("標準工程から変えたかどうかが分かり、元の選び方に戻せば標準と見なす", () => {
        const steps = createDefaultScheduleSteps(WORKS)
        expect(isDefaultSchedule(WORKS, steps)).toBe(true)
        expect(isDefaultSchedule(WORKS, addScheduleStep(WORKS, steps, "extra"))).toBe(false)
        expect(isDefaultSchedule(WORKS, steps.map((step, i) => i ? step : { ...step, timing: { mode: "month", value: "2027-01" } }))).toBe(false)
        const off = toggleScheduleTask(WORKS, steps[0], "office", "内容の確認")
        expect(isDefaultSchedule(WORKS, [off, ...steps.slice(1)])).toBe(false)
        expect(isDefaultSchedule(WORKS, [toggleScheduleTask(WORKS, off, "office", "内容の確認"), ...steps.slice(1)])).toBe(true)
    })
    it("設定で並び・標準の印・作業を変えると、はじめの回と「標準に戻す」の判定がそれに従う", () => {
        const works: ScheduleWork[] = [
            { id: "b", title: "申告", isStandard: true, client: [{ name: "納付", standard: false }], office: [{ name: "提出", standard: true }] },
            { id: "x", title: "任意", isStandard: false, client: [], office: [] },
            { id: "a", title: "準備", isStandard: true, client: [], office: [] },
        ]
        const steps = createDefaultScheduleSteps(works)
        expect(steps.map(step => [step.title, step.client, step.office])).toEqual([["申告", [], ["提出"]], ["準備", [], []]])
        expect(isDefaultSchedule(works, steps)).toBe(true)
        expect(isDefaultSchedule(WORKS, steps)).toBe(false)
        expect(addScheduleStep(works, steps, "new")[1]).toMatchObject({ id: "new", workId: "", title: "" })
    })
    it("内容を選び直すと作業が入れ替わり、時期は残る", () => {
        const step = { ...chooseScheduleWork(WORKS, { id: "a", timing: { mode: "month", value: "2027-05" } }, "documents"), clientOther: "メモ" }
        const next = chooseScheduleWork(WORKS, step, "filing")
        expect(next).toMatchObject({ id: "a", title: "申告と納付", client: ["相続税の納付"], clientOther: "", timing: { mode: "month", value: "2027-05" } })
        expect(chooseScheduleWork(WORKS, step, "")).toMatchObject({ workId: "", title: "", client: [], office: [] })
    })
    it("作業の付け外しは候補の順に並び、自由入力は最後に付く", () => {
        let step = chooseScheduleWork(WORKS, { id: "a", timing: auto }, "agreement")
        step = toggleScheduleTask(WORKS, step, "client", "内容のご確認")
        expect(step.client).toEqual(["署名と実印の押印", "印鑑証明書のご用意"])
        step = toggleScheduleTask(WORKS, step, "client", "内容のご確認")
        expect(scheduleTasks({ ...step, clientOther: " 委任状 " }, "client")).toEqual(["内容のご確認", "署名と実印の押印", "印鑑証明書のご用意", "委任状"])
    })
})

describe("標準から直した回の印", () => {
    const steps = createDefaultScheduleSteps(WORKS)

    it("標準のままなら印は無く、直した回だけ「変更」になる", () => {
        expect(steps.map(step => scheduleStepChange(WORKS, step))).toEqual(steps.map(() => null))
        const changed = toggleScheduleTask(WORKS, steps[0], "office", "内容の確認")
        expect(scheduleStepChange(WORKS, changed)).toBe("変更")
        expect(scheduleStepChange(WORKS, { ...steps[1], timing: { mode: "month", value: "2027-03" } })).toBe("変更")
        expect(standardScheduleStep(WORKS, changed)).toEqual(steps[0])
    })

    it("内容を選び直した回も、元の標準の内容に戻せる", () => {
        const changed = chooseScheduleWork(WORKS, steps[0], "agreement")
        expect(scheduleStepChange(WORKS, changed)).toBe("変更")
        expect(standardScheduleStep(WORKS, changed)?.title).toBe(steps[0].title)
    })

    it("足した回は「追加」で、ほかの回の印は変わらない", () => {
        const added = addScheduleStep(WORKS, steps, "new")
        expect(added.map(step => scheduleStepChange(WORKS, step))).toEqual([null, null, null, null, "追加", null])
        expect(standardScheduleStep(WORKS, added[4])).toBeUndefined()
    })
})

describe("保存した工程表を開く", () => {
    const [first] = createDefaultScheduleSteps(WORKS)
    it("保存したまま開けば、標準工程は標準工程のまま", () => {
        const saved = JSON.parse(JSON.stringify(createDefaultScheduleSteps(WORKS)))
        expect(restoreScheduleSteps(WORKS, saved)).toEqual(createDefaultScheduleSteps(WORKS))
        expect(isDefaultSchedule(WORKS, restoreScheduleSteps(WORKS, saved))).toBe(true)
    })
    it("登録から外れた作業も、印を外すまで残る", () => {
        const step = { ...first, client: ["前の版の作業", ...first.client] }
        expect(scheduleTaskOptions(WORKS, step, "client").at(-1)).toBe("前の版の作業")
        const toggled = toggleScheduleTask(WORKS, step, "client", first.client[0])
        expect(toggled.client).toContain("前の版の作業")
        expect(toggleScheduleTask(WORKS, toggled, "client", "前の版の作業").client).not.toContain("前の版の作業")
    })
    it("設定で名前を変えても保存した名前のまま残し、登録から消えた内容は自由入力として残す", () => {
        expect(restoreScheduleSteps(WORKS, [{ ...first, title: "前の名前" }])[0]).toMatchObject({ workId: first.workId, title: "前の名前" })
        expect(restoreScheduleSteps(WORKS, [{ ...first, workId: "removed", title: "前の名前" }])[0]).toMatchObject({ workId: "", title: "前の名前" })
    })
})

describe("設定の標準工程の検査", () => {
    const edit = (patch: Partial<ScheduleWork>) => WORKS.map((work, index) => index === 0 ? { ...work, ...patch } : work)
    it("初期の内容はそのまま保存できる", () => {
        expect(scheduleWorksErrors(WORKS)).toEqual([])
        expect(new Set(WORKS.map(work => work.id)).size).toBe(WORKS.length)
    })
    it("名前の空欄・重複、作業の空欄・重複を知らせる", () => {
        expect(scheduleWorksErrors(edit({ title: " " }))).toEqual(["内容の名前を入れてください。"])
        expect(scheduleWorksErrors(edit({ title: "資料集め " }))).toEqual(["「資料集め」が2つあります。名前を変えてください。"])
        expect(scheduleWorksErrors(edit({ client: [{ name: "", standard: true }, { name: "", standard: true }] }))).toEqual(["「初回のご説明」の「お客様が行うこと」に、空の作業があります。"])
        expect(scheduleWorksErrors(edit({ office: [{ name: "確認", standard: true }, { name: "確認 ", standard: false }] }))).toEqual(["「初回のご説明」の「当事務所が行うこと」に、同じ作業が2つあります。"])
    })
    it("名前の無い作業の欄は、保存の前に除ける", () => {
        const works = dropEmptyScheduleTasks(edit({ client: [{ name: " ", standard: true }, { name: "確認", standard: false }] }))
        expect(works[0].client).toEqual([{ name: "確認", standard: false }])
        expect(scheduleWorksErrors(works)).toEqual([])
        expect(dropEmptyScheduleTasks(WORKS)).toEqual(WORKS)
    })
    it("標準工程の中で動かしても、間にある「必要に応じて」の内容は動かない", () => {
        const works = moveScheduleWork(WORKS, "valuation", "documents")
        expect(works.map(work => work.id).slice(0, 4)).toEqual(["kickoff", "valuation", "final-income-tax", "documents"])
        expect(works).toHaveLength(WORKS.length)
        const far = moveScheduleWork(WORKS, "filing", "documents")
        expect(standardScheduleWorks(far).map(work => work.id)).toEqual(["filing", "documents", "valuation", "division", "review"])
        expect(far.filter(work => !work.isStandard)).toEqual(WORKS.filter(work => !work.isStandard))
        expect(far[0].id).toBe("kickoff")
        // 別のまとまりへは動かさない
        expect(moveScheduleWork(WORKS, "valuation", "kickoff")).toEqual(WORKS)
        expect(moveScheduleWork(WORKS, "valuation", "無い")).toEqual(WORKS)
        expect(moveScheduleWork(WORKS, "無い", "valuation")).toEqual(WORKS)
    })
    it("標準工程は1回から10回まで", () => {
        expect(scheduleWorksErrors(WORKS.map(work => ({ ...work, isStandard: false })))).toHaveLength(1)
        expect(scheduleWorksErrors(WORKS.map(work => ({ ...work, isStandard: true })))).toEqual([])
        expect(scheduleWorksErrors([...WORKS, { id: "z", title: "もう1つ", isStandard: false, client: [], office: [] }].map(work => ({ ...work, isStandard: true })))[0]).toContain("いま11回")
    })
})

describe("回の並べ替え", () => {
    const steps = createDefaultScheduleSteps(WORKS)
    const ids = (items: readonly { id: string }[]) => items.map(item => item.id)
    it("上にも下にも、間の回をずらして動かす", () => {
        expect(ids(moveById(steps, "division", "documents"))).toEqual(["division", "documents", "valuation", "review", "filing"])
        expect(ids(moveById(steps, "documents", "division"))).toEqual(["valuation", "division", "documents", "review", "filing"])
        expect(moveById(steps, "documents", "無い")).toEqual(steps)
    })
    it("時期の目安は並び順で決まり、決定した日付は回と一緒に動く", () => {
        const decided = steps.map(step => step.id === "valuation" ? { ...step, decidedDate: "2027-02-10" } : step)
        const moved = moveById(decided, "division", "valuation")
        expect(resolveScheduleTimings("2027-01", moved).slice(0, 3)).toEqual(["2027-01", "2027-02", "2027-02-10"])
        expect(isDefaultSchedule(WORKS, moved)).toBe(false)
        // 順番だけなら、内容を変えた印は付けない
        expect(moved.map(step => scheduleStepChange(WORKS, step))).toEqual([null, null, null, null, null])
    })
})

describe("回数の増減", () => {
    it("足した回は最後の回の手前に入る", () => {
        const steps = addScheduleStep(WORKS, createDefaultScheduleSteps(WORKS), "extra")
        expect(steps).toHaveLength(standardScheduleWorks(WORKS).length + 1)
        expect(steps.at(-2)?.id).toBe("extra")
        expect(steps.at(-1)?.id).toBe("filing")
    })
    it("1回だけの工程表では、第1回（初回面談）を動かさず次に足す", () => {
        const [first] = createDefaultScheduleSteps(WORKS)
        expect(addScheduleStep(WORKS, [first], "extra").map(step => step.id)).toEqual([first.id, "extra"])
    })
    it("上限を超えて足さない", () => {
        let steps = createDefaultScheduleSteps(WORKS)
        for (let i = 0; i < 20; i++) steps = addScheduleStep(WORKS, steps, `extra-${i}`)
        expect(steps).toHaveLength(MAX_SCHEDULE_STEPS)
    })
})

describe("標準工程の中身", () => {
    it("第1回から第3回まで資料のご用意が続き、第4回からは入らない", () => {
        const hasDocuments = createDefaultScheduleSteps(WORKS).map(step => step.client.some(task => task.includes("資料のご用意")))
        expect(hasDocuments).toEqual([true, true, true, false, false])
    })
    it("第1回だけ、初回面談だと分かる名前にする", () => {
        expect(scheduleStepTitle({ title: "資料集め" }, 0)).toBe("初回面談（資料集め）")
        expect(scheduleStepTitle({ title: "初回面談のご説明" }, 0)).toBe("初回面談のご説明")
        expect(scheduleStepTitle({ title: " " }, 0)).toBe("初回面談")
        expect(scheduleStepTitle({ title: "資料集め" }, 1)).toBe("資料集め")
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
        expect(scheduleTimingWarnings(["2027-02-17"], "2027-02-16")[0].message).toContain("令和9年2月17日（水）")
        expect(scheduleTimingWarnings(["2027-02", "2027-03"], "2027-02-16")).toEqual([{ index: 1, message: expect.stringContaining("第2回（令和9年3月ごろ）") }])
        expect(scheduleTimingWarnings(["2027-03"], "")).toEqual([])
    })
    it("時期の未入力と、前後の入れ替わりを知らせる", () => {
        expect(scheduleTimingWarnings(["2027-03-10", "2027-03-01"], "")).toEqual([{ index: 1, message: "第2回が第1回より前の時期になっています。" }])
        expect(scheduleTimingWarnings(["2027-03-10", "2027-03"], "")).toEqual([])
        expect(scheduleTimingWarnings(["2027-03", ""], "")).toEqual([{ index: 1, message: "第2回の時期を入れてください。" }])
    })
})
