"use client"

import Link from "next/link"
import { CalendarClock, ChevronRight, CircleDollarSign, UserRound } from "lucide-react"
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
                    <li key={caseItem.id} data-case-id={caseItem.id} className="relative">
                        <label className="absolute left-2 top-2 z-10 flex h-11 w-11 items-center justify-center">
                            <input type="checkbox" aria-label={`${caseItem.deceasedName}様の案件を選択`} checked={selectedIds.has(caseItem.id)} onChange={() => onToggleSelected(caseItem.id)} className="h-5 w-5 accent-blue-700" />
                        </label>
                        <Link
                            href={`/${caseItem.id}`}
                            aria-label={`${caseItem.deceasedName}様の案件詳細を開く`}
                            className={`block rounded-xl border bg-card p-4 pl-14 shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${isEnded ? "opacity-65" : ""}`}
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

                            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                                {shows("dateOfDeath") && <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <CalendarClock className="h-4 w-4" aria-hidden="true" />
                                        申告期限
                                    </dt>
                                    <dd className={`mt-1 font-medium tabular-nums ${tracked ? deadlineStatus.className : "text-muted-foreground"}`}>
                                        {formatDate(deadline)}
                                        {tracked && <span className={`mt-1 block w-fit rounded px-1.5 py-0.5 text-xs ${deadlineStatus.badgeClassName}`}>{deadlineStatus.badge}</span>}
                                    </dd>
                                </div>}
                                {shows("assignee") && <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <UserRound className="h-4 w-4" aria-hidden="true" />
                                        担当
                                    </dt>
                                    <dd className="mt-1"><AssigneeSummary caseData={caseItem} /></dd>
                                </div>}
                                {shows("amount") && <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <CircleDollarSign className="h-4 w-4" aria-hidden="true" />
                                        売上
                                    </dt>
                                    <dd className="mt-1"><AmountSummary caseData={caseItem} /></dd>
                                </div>}
                                {shows("summary") && <div>
                                    <dt className="text-xs text-muted-foreground">{showFiscalYear ? "年度・特記事項" : "特記事項"}</dt>
                                    <dd className="mt-1 truncate font-medium">{showFiscalYear && `${caseItem.fiscalYear}年度・`}{caseItem.summary || "なし"}</dd>
                                </div>}
                                {shows("paymentDates") && <div className="col-span-2">
                                    <dt className="text-xs text-muted-foreground">請求・入金日</dt>
                                    <dd className="mt-1 font-medium tabular-nums">請求 {caseItem.billedDate ? formatDate(caseItem.billedDate) : "未入力"} / 入金 {caseItem.paidDate ? formatDate(caseItem.paidDate) : "未入力"}</dd>
                                </div>}
                            </dl>
                        </Link>
                        <button type="button" onClick={() => onPreview(caseItem)} className="mt-1 min-h-10 rounded-lg border bg-white px-4 text-sm text-blue-800 hover:bg-blue-50">案件概要{caseItem.hasMemo ? "・メモ" : ""}</button>
                        {shows("status") && tracked && caseItem.nextPlan && <Link href={`/${caseItem.id}?tab=progress`} className="mt-1 block rounded-lg border bg-blue-50 px-4 py-3 text-sm text-blue-800 hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                            <NextPlanNote plan={caseItem.nextPlan} compact />
                        </Link>}
                    </li>
                )
            })}
        </ul>
    )
}
