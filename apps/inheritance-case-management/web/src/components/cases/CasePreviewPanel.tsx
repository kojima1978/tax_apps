"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import type { CaseListItem } from "@/types/shared"
import { getCase } from "@/lib/api/cases"
import { getDeadlineDate, getDeadlineStatus } from "@/lib/deadline-utils"
import { STATUS_STYLES, isDeadlineTracked } from "@/types/constants"
import { Modal } from "@/components/ui/Modal"
import { StatusBadge } from "@/components/ui/StatusBadge"
import { AmountSummary } from "./AmountSummary"
import { AssigneeSummary } from "./AssigneeSummary"
import { NextPlanNote } from "./NextPlanNote"
import { CASES_QUERY_KEY } from "@/hooks/use-cases"

export function CasePreviewPanel({ item, onClose }: { item: CaseListItem; onClose: () => void }) {
    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: [...CASES_QUERY_KEY, "preview", item.id],
        queryFn: () => getCase(item.id),
    })
    const deadline = getDeadlineDate(item.dateOfDeath)
    const deadlineStatus = getDeadlineStatus(deadline)
    return (
        <Modal isOpen onClose={onClose} title="案件概要" panelClassName="ml-auto h-full max-h-[95vh] max-w-lg" bodyClassName="flex-1">
            <div className="space-y-5">
                <div>
                    <p className="text-sm text-slate-500">{item.deceasedNameKana}</p>
                    <h3 className="mb-2 text-xl font-semibold">{item.deceasedName} 様</h3>
                    <StatusBadge label={item.status} style={STATUS_STYLES[item.status]} />
                    <span className="ml-3 text-sm text-slate-600">{item.fiscalYear}年度</span>
                </div>
                <section className="space-y-2 rounded-lg border bg-slate-50 p-4">
                    <h4 className="text-xs font-semibold text-slate-600">申告期限</h4>
                    <p className={`text-lg font-semibold ${isDeadlineTracked(item.status, item.isUndivided) ? deadlineStatus.className : ""}`}>{deadline.toISOString().slice(0, 10)} {isDeadlineTracked(item.status, item.isUndivided) && <span className={`rounded px-2 py-1 text-xs ${deadlineStatus.badgeClassName}`}>{deadlineStatus.badge}</span>}</p>
                    <p className="text-sm text-slate-600">相続開始日 {item.dateOfDeath}</p>
                </section>
                <section className="space-y-2 rounded-lg border p-4">
                    <h4 className="text-xs font-semibold text-slate-600">次の予定</h4>
                    {item.nextPlan ? <NextPlanNote plan={item.nextPlan} /> : <p className="text-sm text-slate-500">予定未設定</p>}
                    <Link href={`/${item.id}?tab=progress`} className="inline-block rounded text-sm font-medium text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-ring">進捗を開く →</Link>
                </section>
                <div className="grid grid-cols-2 gap-3">
                    <section className="space-y-2 rounded-lg border p-3"><h4 className="text-xs font-semibold text-slate-600">担当・紹介者</h4><AssigneeSummary caseData={item} /></section>
                    <section className="space-y-2 rounded-lg border p-3"><h4 className="text-xs font-semibold text-slate-600">報酬</h4><AmountSummary caseData={item} /></section>
                </div>
                <section className="space-y-2 rounded-lg border p-4">
                    <h4 className="text-xs font-semibold text-slate-600">特記事項・メモ</h4>
                    <p className="text-sm font-medium">{item.summary || "特記事項なし"}</p>
                    {isLoading ? <p role="status" className="text-sm text-slate-500">メモを読み込み中…</p> : isError ? <button type="button" className="text-sm text-blue-700 underline" onClick={() => void refetch()}>メモの取得を再試行</button> : <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{data?.memo || "メモなし"}</p>}
                </section>
                <Link href={`/${item.id}`} className="flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 focus-visible:ring-2 focus-visible:ring-ring">案件詳細を編集</Link>
            </div>
        </Modal>
    )
}
