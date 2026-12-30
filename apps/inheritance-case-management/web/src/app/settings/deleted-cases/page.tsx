"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, FileX2 } from "lucide-react"
import { AuditLogList, formatDateTime } from "@/components/AuditLogList"
import { EmptyState } from "@/components/ui/EmptyState"
import { ErrorDisplay } from "@/components/ui/ErrorDisplay"
import { Input } from "@/components/ui/Input"
import { getAssignees } from "@/lib/api/assignees"
import { getDeletedCaseLogs, getDeletedCases } from "@/lib/api/cases"
import { getReferrers } from "@/lib/api/masters"
import { cn } from "@/lib/utils"
import type { DeletedCase } from "@/types/shared"

/** 開いたときに1件ぶんの履歴を読み込む */
function DeletedCaseHistory({ logId }: { logId: number }) {
    const { data, isError, refetch } = useQuery({
        queryKey: ["deleted-case-logs", logId],
        queryFn: async () => {
            // 履歴の担当者・紹介者は番号で残っているので、氏名に直すためにマスタも読む
            const [logs, assignees, referrers] = await Promise.all([getDeletedCaseLogs(logId), getAssignees(), getReferrers()])
            return { logs, assignees, referrers }
        },
    })
    if (isError) return <ErrorDisplay compact error="履歴を読み込めませんでした" onRetry={() => { void refetch() }} />
    if (!data) return <p className="py-4 text-center text-sm text-muted-foreground">読み込み中...</p>
    return <AuditLogList {...data} />
}

function DeletedCaseRow({ item }: { item: DeletedCase }) {
    const [isOpen, setIsOpen] = useState(false)
    const panelId = `deleted-case-${item.logId}`
    return (
        <li className="rounded-xl border border-slate-200 bg-white">
            <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setIsOpen(open => !open)}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="min-w-0 break-words font-semibold text-slate-900">{item.deceasedName ?? "氏名の記録なし"}</span>
                    <span className="text-sm text-slate-600">{formatDateTime(item.deletedAt)} に削除</span>
                    <span className="text-sm text-slate-600">{item.deletedBy ? `削除した人：${item.deletedBy}` : "削除した人の記録なし"}</span>
                </span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
            </button>
            <div id={panelId} hidden={!isOpen} className="border-t border-slate-200 px-4 py-3">
                {isOpen && <DeletedCaseHistory logId={item.logId} />}
            </div>
        </li>
    )
}

export default function DeletedCasesPage() {
    const [search, setSearch] = useState("")
    const { data, isError, refetch } = useQuery({ queryKey: ["deleted-cases"], staleTime: 0, queryFn: getDeletedCases })

    // 姓と名の間の空白の有無で見つからないことがないよう、空白を除いて比べる
    const normalize = (text: string) => text.normalize("NFKC").replace(/\s/g, "").toLowerCase()
    const keyword = normalize(search)
    const items = data?.filter(item => normalize(`${item.deceasedName ?? ""} ${item.deletedBy ?? ""}`).includes(keyword)) ?? []

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 lg:py-10">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">削除した案件</h1>
            <p className="mb-5 mt-2 text-sm leading-relaxed text-slate-600">
                行を押すと、作成から削除までの変更履歴が開きます。見られるのは履歴だけで、案件を元に戻すことはできません。
            </p>
            {isError ? (
                <ErrorDisplay error="削除した案件を読み込めませんでした" onRetry={() => { void refetch() }} />
            ) : !data ? (
                <p className="py-10 text-center text-sm text-muted-foreground">読み込み中...</p>
            ) : data.length === 0 ? (
                <EmptyState icon={FileX2} title="削除した案件はありません" />
            ) : (
                <>
                    <div className="mb-3 flex flex-wrap items-center gap-3">
                        <Input
                            type="search"
                            aria-label="削除した案件を探す"
                            placeholder="被相続人・削除した人で探す"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full sm:w-72"
                        />
                        <span className="text-sm text-slate-600" aria-live="polite">{keyword ? `${data.length}件中 ${items.length}件` : `${data.length}件`}</span>
                    </div>
                    {items.length === 0
                        ? <p className="py-10 text-center text-sm text-slate-600">当てはまる案件はありません</p>
                        : <ul className="space-y-2">{items.map(item => <DeletedCaseRow key={item.logId} item={item} />)}</ul>}
                </>
            )}
        </div>
    )
}
