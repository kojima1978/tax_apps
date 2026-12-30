import type { CaseListItem, CaseStatus } from "@/types/shared"
import { isDeadlineTracked, STATUS_STYLES } from "@/types/constants"
import Link from "next/link"
import { NextPlanNote } from "./NextPlanNote"

/** 一覧の「進捗」。ほかの列と同じ2行までに収める（「4/8 段階」はステータス名と重なるので出さない） */
export function ProgressSummary({ caseData }: { caseData: CaseListItem }) {
    const statusStyle = STATUS_STYLES[caseData.status as CaseStatus]

    return (
        <div className="min-w-0 leading-tight">
            <span className={`inline-flex items-center gap-1 rounded-full border border-black/10 px-1.5 py-0.5 text-[11px] font-medium ${statusStyle.bg} ${statusStyle.text}`}>
                <span className={`h-1 w-1 rounded-full ${statusStyle.dot}`} />
                {caseData.status}
            </span>
            {caseData.nextPlan && isDeadlineTracked(caseData.status, caseData.isUndivided) && (
                <Link href={`/${caseData.id}?tab=progress`} aria-label={`次の予定：${caseData.nextPlan.label}・進捗を開く`} className="mt-1 block rounded text-xs text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <NextPlanNote plan={caseData.nextPlan} compact />
                </Link>
            )}
        </div>
    )
}
