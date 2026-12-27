import { todayIsoDate } from "@/lib/date-utils"
import { formatCompactPlan, formatShortTiming, isTimingPast, type NextPlan } from "@/lib/next-plan"

/**
 * 案件一覧の「次の予定」。時期を過ぎていたら同じ行の末尾に「超過」と出す。
 * 表（compact）は行の高さを増やさないよう1行に収め（列が狭いときだけ「超過」を折り返す）、内容の名前は title と案件の画面にまかせる
 */
export function NextPlanNote({ plan, compact = false }: { plan: NextPlan; compact?: boolean }) {
    const today = todayIsoDate()
    const timing = formatShortTiming(plan.timing, today)
    const isPast = isTimingPast(plan.timing, today)
    const full = [plan.label, timing].filter(Boolean).join(" ")
    const past = isPast && <span className="whitespace-nowrap font-medium text-amber-800">超過</span>
    if (!compact) return <span className="break-words">{full} {past}</span>
    return (
        <div className="flex min-w-0 flex-wrap gap-x-1 whitespace-nowrap tabular-nums" title={`次の予定：${full}${isPast ? " 予定を過ぎています" : ""}`}>
            <span className="truncate">{formatCompactPlan(plan)}</span>{past}
        </div>
    )
}
