"use client"

import type { ReactNode } from "react"
import { getDeadlineDate, getDeadlineStatus } from "@/lib/deadline-utils"
import { formatWareki } from "@/lib/japanese-era"
import { STATUS_STYLES, isDeadlineTracked, isHandlingEnded } from "@/types/constants"
import type { CaseStatus, InheritanceCase } from "@/types/shared"

/**
 * 案件詳細の見出し。見出しが「案件詳細」だけだと、どの案件を開いているのかが
 * ファーストビューに1つも出ない状態だった（被相続人名が出ていなかった）。
 */
export function CaseDetailHeader({ formData, actions }: { formData: InheritanceCase; actions?: ReactNode }) {
    const statusStyle = STATUS_STYLES[formData.status as CaseStatus]
    const deadline = formData.dateOfDeath ? getDeadlineDate(formData.dateOfDeath) : null
    const deadlineStatus = deadline ? getDeadlineStatus(deadline) : null
    const ended = isHandlingEnded(formData.status, formData.isUndivided)
    const showRemaining = !!deadlineStatus && isDeadlineTracked(formData.status, formData.isUndivided)

    return (
        <div className="mb-2 border-b pb-2">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                {/* スマホは「氏名とお気に入り」「状態と期限」の2段。sm 以上は1段に並べる */}
                <div className="min-w-0 flex-1 sm:max-w-full sm:flex-none">
                    {formData.deceasedNameKana && (
                        <div className="truncate text-[11px] text-muted-foreground">{formData.deceasedNameKana}</div>
                    )}
                    <h1 className="truncate text-xl font-bold tracking-tight">
                        {formData.deceasedName || "(氏名未入力)"}
                        <span className="ml-1 text-xs font-normal text-muted-foreground">様の案件</span>
                    </h1>
                </div>
                <div className="order-2 flex w-full flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-xs sm:order-none sm:w-auto">
                    {statusStyle && (
                        <span className={`inline-flex items-center gap-1 rounded-full border border-black/10 px-2 py-0.5 font-medium ${statusStyle.bg} ${statusStyle.text}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                            {formData.status}
                        </span>
                    )}
                    {deadline && (
                        <span className="inline-flex items-center gap-1">
                            <span className="text-muted-foreground">申告期限</span>
                            <span className={`tabular-nums ${ended ? "text-muted-foreground line-through" : showRemaining ? deadlineStatus.className : ""}`}>
                                {formatWareki(deadline.toISOString().slice(0, 10))}
                            </span>
                            {showRemaining && (
                                <span className={`rounded px-1 py-0.5 font-medium ${deadlineStatus.badgeClassName}`}>{deadlineStatus.badge}</span>
                            )}
                        </span>
                    )}
                    {formData.isUndivided && (
                        <span className="rounded-full border border-black/10 bg-white px-2 py-0.5 text-muted-foreground">未分割</span>
                    )}
                    <span className="text-muted-foreground">{formData.fiscalYear}年度</span>
                </div>
                {actions && <div className="order-1 ml-auto sm:order-none">{actions}</div>}
            </div>
        </div>
    )
}
