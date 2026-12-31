"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"
import type { CaseListItem, CaseStatus } from "@/types/shared"
import { getDeadlineDate, getDeadlineStatus } from "@/lib/deadline-utils"
import { isDeadlineTracked, isHandlingEnded, STATUS_STYLES } from "@/types/constants"
import { AssigneeSummary } from "./AssigneeSummary"
import { AmountSummary } from "./AmountSummary"
import { NextPlanNote } from "./NextPlanNote"

interface CaseMobileListProps {
    selectedIds: Set<number>
    onToggleSelected: (id: number) => void
    data: CaseListItem[]
    visibleColumnIds?: readonly string[]
    /** 複数の年度が並ぶときだけ、案件ごとの年度を出す */
    showFiscalYear: boolean
    onPreview: (item: CaseListItem) => void
}

function formatDate(date: string | Date): string {
    const value = new Date(date)
    const month = String(value.getMonth() + 1).padStart(2, "0")
    const day = String(value.getDate()).padStart(2, "0")
    return `${value.getFullYear()}/${month}/${day}`
}

export function CaseMobileList({ data, selectedIds, onToggleSelected, visibleColumnIds, showFiscalYear, onPreview }: CaseMobileListProps) {
    const shows = (id: string) => !visibleColumnIds || visibleColumnIds.includes(id)
    return (
        <ul className="space-y-2 md:hidden" aria-label="案件一覧">
            {data.map((caseItem) => {
                const deadline = getDeadlineDate(caseItem.dateOfDeath)
                const deadlineStatus = getDeadlineStatus(deadline)
                const isEnded = isHandlingEnded(caseItem.status, caseItem.isUndivided)
                const tracked = isDeadlineTracked(caseItem.status, caseItem.isUndivided)

                return (
                    <li key={caseItem.id} data-case-id={caseItem.id} className="relative overflow-hidden rounded-xl border bg-card">
                        <label className="absolute left-2 top-2 z-10 flex h-11 w-11 items-center justify-center">
                            <input type="checkbox" aria-label={`${caseItem.deceasedName}様の案件を選択`} checked={selectedIds.has(caseItem.id)} onChange={() => onToggleSelected(caseItem.id)} className="h-5 w-5 accent-blue-700" />
                        </label>
                        <Link
                            href={`/${caseItem.id}`}
                            aria-label={`${caseItem.deceasedName}様の案件詳細を開く`}
                            className={`block p-3 pl-14 transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${isEnded ? "opacity-65" : ""}`}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    {caseItem.deceasedNameKana && (
                                        <p className="truncate text-xs text-muted-foreground">{caseItem.deceasedNameKana}</p>
                                    )}
                                    <p className="truncate text-base font-bold">{caseItem.deceasedName}</p>
                                    {caseItem.matchedHeirNames && (
                                        <p className="break-words text-xs text-slate-600">相続人 {caseItem.matchedHeirNames.join("、")}</p>
                                    )}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    {shows("status") && <span className={`rounded-full border px-2 py-1 text-xs font-medium ${STATUS_STYLES[caseItem.status as CaseStatus].bg} ${STATUS_STYLES[caseItem.status as CaseStatus].text}`}>
                                        {caseItem.status}
                                    </span>}
                                    <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                </div>
                            </div>

                            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                                {shows("dateOfDeath") && <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <dt className="text-xs text-muted-foreground">申告期限</dt>
                                    <dd className={`flex items-center gap-2 font-medium tabular-nums ${tracked ? deadlineStatus.className : "text-muted-foreground"}`}>
                                        {formatDate(deadline)}
                                        {tracked && <span className={`rounded px-1.5 py-0.5 text-xs ${deadlineStatus.badgeClassName}`}>{deadlineStatus.badge}</span>}
                                    </dd>
                                </div>}
                                {/* 担当・売上は値の側に「担当」「確定」などの見出しが付いている */}
                                {shows("assignee") && <div className="min-w-0">
                                    <dt className="sr-only">担当</dt>
                                    <dd><AssigneeSummary caseData={caseItem} /></dd>
                                </div>}
                                {shows("amount") && <div className="min-w-0">
                                    <dt className="sr-only">売上</dt>
                                    <dd><AmountSummary caseData={caseItem} /></dd>
                                </div>}
                                {shows("summary") && (caseItem.summary || showFiscalYear) && <div className="col-span-2 flex min-w-0 items-baseline gap-2">
                                    <dt className="shrink-0 text-xs text-muted-foreground">{caseItem.summary ? "特記事項" : "年度"}</dt>
                                    <dd className="truncate">{[caseItem.summary, showFiscalYear && `${caseItem.fiscalYear}年度`].filter(Boolean).join("・")}</dd>
                                </div>}
                                {shows("paymentDates") && <div className="col-span-2 flex flex-wrap items-baseline gap-x-2">
                                    <dt className="shrink-0 text-xs text-muted-foreground">請求・入金日</dt>
                                    <dd className="tabular-nums">{caseItem.billedDate ? formatDate(caseItem.billedDate) : "未入力"} / {caseItem.paidDate ? formatDate(caseItem.paidDate) : "未入力"}</dd>
                                </div>}
                            </dl>
                        </Link>
                        <div className="flex items-center justify-between gap-2 border-t pl-14 pr-2">
                            {shows("status") && tracked && caseItem.nextPlan ? <Link href={`/${caseItem.id}?tab=progress`} className="flex min-h-11 min-w-0 items-center text-sm text-blue-800 hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                                <NextPlanNote plan={caseItem.nextPlan} compact />
                            </Link> : <span />}
                            <button type="button" onClick={() => onPreview(caseItem)} className="min-h-11 shrink-0 rounded-lg px-2 text-sm text-blue-800 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">案件概要{caseItem.hasMemo ? "・メモ" : ""}</button>
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}
