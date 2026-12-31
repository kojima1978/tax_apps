"use client"

import { useEffect, type ReactNode } from "react"
import { Bookmark, ChevronRight } from "lucide-react"
import { useWorkspacePreferences } from "@/hooks/use-workspace-preferences"
import { addRecentCase, toggleFavorite } from "@/lib/workspace-preferences"
import { useToast } from "@/components/ui/Toast"
import type { InheritanceCase } from "@/types/shared"
import { getMissingCaseInputs, type MissingCaseInput } from "./case-workspace-utils"

/** 見出しのお気に入りボタン。開いた案件を「最近」に記録するのもここ */
export function CaseFavoriteButton({ id, name }: { id: number; name: string }) {
    const { preferences, updatePreferences } = useWorkspacePreferences()
    const toast = useToast()
    // Record the displayed name; recent entries and favorites share the latest name.
    useEffect(() => {
        if (id > 0) updatePreferences(p => addRecentCase(p, { id, name }))
    }, [id, name, updatePreferences])
    const favorite = preferences.favorites.some(c => c.id === id)
    const label = favorite ? "お気に入り登録済み" : "お気に入りに登録"
    return (
        <button type="button" aria-pressed={favorite} aria-label={label} title={label} className="flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-md border bg-card text-xs hover:bg-muted sm:px-3 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => {
            if (!updatePreferences(p => toggleFavorite(p, { id, name }))) toast.error("お気に入りを保存できませんでした")
        }}><Bookmark className={`h-4 w-4 ${favorite ? "fill-current" : ""}`} /><span className="hidden sm:inline">{label}</span></button>
    )
}

/** 開閉の見出し。印は工程表・工程メモの開閉と同じ */
function CheckSummary({ className, children }: { className: string; children: ReactNode }) {
    return (
        <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden ${className}`}>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />{children}
        </summary>
    )
}

/** 入力の不足・確認事項。何も無ければ出さない（入力欄を上に寄せる） */
export function CaseWorkspaceSummary({ data, onNavigate }: { data: InheritanceCase; onNavigate: (item: MissingCaseInput) => void }) {
    const missing = getMissingCaseInputs(data)
    const actions = missing.filter(item => item.priority !== "review")
    const reviews = missing.filter(item => item.priority === "review")
    if (missing.length === 0) return null
    const reviewList = (label: string) => (
        <details className="group"><CheckSummary className="text-muted-foreground">{label} · {reviews.length}項目</CheckSummary><div className="flex flex-wrap gap-1 pb-2">{reviews.map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border bg-slate-50 px-2.5 text-sm hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div></details>
    )
    // 急ぎの不足が無ければ1行だけにして、入力欄を上に寄せる
    if (actions.length === 0) return <div className="rounded-lg border bg-card px-3">{reviewList("入力チェック：確認事項")}</div>
    return (
        <div className="space-y-2 rounded-lg border bg-card p-3">
            <h2 className="text-sm font-semibold">入力チェック <span className="font-normal text-muted-foreground">{missing.length}項目を確認</span></h2>
            <div className="space-y-2" aria-label="入力不足の確認項目">
                <div><p className="mb-1 text-sm font-medium text-amber-900">要対応 · {actions.length}項目</p><div className="flex flex-wrap gap-1">{actions.slice(0, 3).map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border border-amber-200 bg-amber-50 px-2.5 text-sm text-amber-900 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div>
                    {actions.length > 3 && <details className="group mt-1"><CheckSummary className="text-amber-900">残り{actions.length - 3}項目を表示</CheckSummary><div className="flex flex-wrap gap-1">{actions.slice(3).map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border border-amber-200 bg-amber-50 px-2.5 text-sm text-amber-900 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div></details>}
                </div>
                {reviews.length > 0 && reviewList("確認事項")}
            </div>
        </div>
    )
}
