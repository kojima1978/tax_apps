import { todayIsoDate } from "@/lib/date-utils"
import { formatShortTiming, isTimingPast, type NextPlan } from "@/lib/next-plan"

/** 案件一覧の「次の予定」。時期を過ぎていたら、その下に文字で出す */
export function NextPlanNote({ plan, withPrefix = true }: { plan: NextPlan; withPrefix?: boolean }) {
    const today = todayIsoDate()
    const timing = formatShortTiming(plan.timing, today)
    return (
        <>
            <span className="block break-words">{withPrefix && "次："}{plan.label}{timing && <span className="whitespace-nowrap">（{timing}）</span>}</span>
            {isTimingPast(plan.timing, today) && <span className="mt-0.5 block font-medium text-amber-800">予定を過ぎています</span>}
        </>
    )
}
