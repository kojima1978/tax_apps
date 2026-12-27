import type { ProgressStep } from "@/types/shared"
import { copyScheduleToProgress, isScheduleProgress, progressStepLabel, scheduleProgressId, splitRound } from "./progress-utils"
import { resolveScheduleTimings, weekdayMark, type ScheduleStep } from "./schedule-plan"

/** 案件一覧に出す「次の予定」。timing は `YYYY-MM`（月だけ）か `YYYY-MM-DD`。未入力は空文字 */
export interface NextPlan {
    label: string
    timing: string
}

/** 次に進める工程。工程表から写した回があればその中で、無ければ全体で、まだ完了していない最初の行 */
export function findNextStep<T extends Pick<ProgressStep, "id" | "date">>(progress: readonly T[]): T | undefined {
    const planned = progress.filter(isScheduleProgress)
    return (planned.length > 0 ? planned : progress).find(step => !step.date)
}

/** 工程表の「今回」。工程メモでまだ完了していない最初の回（次の予定と同じ回）。全部済んでいれば最後の回 */
export function findCurrentScheduleId(progress: readonly ProgressStep[], steps: readonly Pick<ScheduleStep, "id" | "title">[]): string {
    // まだ写していない予定も、写したときと同じ行（初回面談・N回目訪問）の完了日で見る
    const doneIds = new Set(copyScheduleToProgress(progress, steps).filter(row => row.date).map(row => row.id))
    return (steps.find(step => !doneIds.has(scheduleProgressId(step))) ?? steps.at(-1))?.id ?? ""
}

/** 予定の時期を過ぎたか。月だけの予定は、その月が終わるまで過ぎたことにしない */
export const isTimingPast = (timing: string, today: string): boolean =>
    timing !== "" && timing < today.slice(0, timing.length)

/** 一覧に出す短い時期。`2026-11` → `11月ごろ`、`2027-01-15` → `1月15日（金）`。今年でなければ年を付ける */
export function formatShortTiming(timing: string, today: string): string {
    const [year, month, day] = timing.split("-").map(Number)
    if (!month) return ""
    const prefix = timing.slice(0, 4) === today.slice(0, 4) ? "" : `${year}年`
    return prefix + (day ? `${month}月${day}日${weekdayMark(timing)}` : `${month}月ごろ`)
}

/** `2026-12-15` → `12/15（火）` */
export const formatCompactDate = (isoDate: string): string => `${Number(isoDate.slice(5, 7))}/${Number(isoDate.slice(8))}${weekdayMark(isoDate)}`

/** 一覧の表に1行で出す予定。`第1回 11月` / `第2回 12/15（火）`。回の無い工程は内容の名前で出す */
export function formatCompactPlan({ label, timing }: NextPlan): string {
    const { round, title } = splitRound(label)
    const [, month, day] = timing.split("-").map(Number)
    return [round || title, month && (day ? formatCompactDate(timing) : `${month}月`)].filter(Boolean).join(" ")
}

/** 工程表の回と、工程メモの行の id を対応させた予定の時期 */
export function planTimings(schedule: { startMonth: string; steps: readonly ScheduleStep[] }): Map<string, string> {
    const timings = resolveScheduleTimings(schedule.startMonth, schedule.steps)
    return new Map(schedule.steps.map((step, index) => [scheduleProgressId(step), timings[index]]))
}

/** 一覧に出す次の予定。工程表から予定を写していない案件と、予定が全部済んだ案件は null */
export function resolveNextPlan(
    progress: readonly ProgressStep[],
    schedule: { startMonth: string; steps: readonly ScheduleStep[] } | null,
): NextPlan | null {
    if (!schedule || !progress.some(isScheduleProgress)) return null
    const step = findNextStep(progress)
    return step ? { label: progressStepLabel(step), timing: planTimings(schedule).get(step.id) ?? "" } : null
}
