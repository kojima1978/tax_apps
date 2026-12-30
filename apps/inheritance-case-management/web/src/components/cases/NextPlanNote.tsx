import { todayIsoDate } from "@/lib/date-utils"
import { formatShortTiming, isTimingPast, type NextPlan } from "@/lib/next-plan"

export function NextPlanNote({ plan, compact = false }: { plan: NextPlan; compact?: boolean }) {
    const today = todayIsoDate()
    const timing = formatShortTiming(plan.timing, today)
    const isPast = isTimingPast(plan.timing, today)
    return (
        <span title={compact ? plan.label : undefined} className={`min-w-0 break-words ${compact ? "block" : "inline"}`}>
            {!compact && <span className="block font-medium">次回：{plan.label}</span>}
            <span className="flex flex-wrap items-center gap-x-1 text-slate-600 tabular-nums">
                {timing || "日程未設定"}
                {isPast && <span className="rounded bg-amber-50 px-1 font-medium text-amber-800">予定超過</span>}
            </span>
        </span>
    )
}
