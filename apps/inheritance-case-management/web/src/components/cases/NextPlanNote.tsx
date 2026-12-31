import { todayIsoDate } from "@/lib/date-utils"
import { formatCompactTiming, formatShortTiming, isTimingPast, type NextPlan } from "@/lib/next-plan"

/** 次の予定。一覧（compact）は行を高くしないよう、時期と「超過」だけを1行で出す */
export function NextPlanNote({ plan, compact = false }: { plan: NextPlan; compact?: boolean }) {
    const today = todayIsoDate()
    const timing = (compact ? formatCompactTiming : formatShortTiming)(plan.timing, today)
    const isPast = isTimingPast(plan.timing, today)
    return (
        <span title={compact ? plan.label : undefined} className={`min-w-0 break-words ${compact ? "block" : "inline"}`}>
            {!compact && <span className="block font-medium">次回：{plan.label}</span>}
            <span className="flex flex-wrap items-center gap-x-1 text-slate-600 tabular-nums">
                {timing || "日程未設定"}
                {isPast && <span className="rounded bg-amber-50 px-1 font-medium text-amber-800">{compact ? "超過" : "予定超過"}</span>}
            </span>
        </span>
    )
}
