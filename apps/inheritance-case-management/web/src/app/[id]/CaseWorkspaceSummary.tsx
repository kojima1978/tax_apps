"use client"

import { useEffect } from "react"
import { Bookmark } from "lucide-react"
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
    return (
        <button type="button" aria-pressed={favorite} className="flex min-h-10 shrink-0 items-center gap-1 rounded-md border px-3 text-xs hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" onClick={() => {
            if (!updatePreferences(p => toggleFavorite(p, { id, name }))) toast.error("お気に入りを保存できませんでした")
        }}><Bookmark className={`h-4 w-4 ${favorite ? "fill-current" : ""}`} />{favorite ? "お気に入り登録済み" : "お気に入りに登録"}</button>
    )
}

/** 入力の不足・確認事項。何も無ければ出さない（入力欄を上に寄せる） */
export function CaseWorkspaceSummary({ data, onNavigate }: { data: InheritanceCase; onNavigate: (item: MissingCaseInput) => void }) {
    const missing = getMissingCaseInputs(data)
    const actions = missing.filter(item => item.priority !== "review")
    const reviews = missing.filter(item => item.priority === "review")
    if (missing.length === 0) return null
    const reviewList = (label: string) => (
        <details><summary className="min-h-11 cursor-pointer py-2.5 text-sm text-muted-foreground">{label} · {reviews.length}項目</summary><div className="flex flex-wrap gap-1 pb-2">{reviews.map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border bg-slate-50 px-2.5 text-sm hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div></details>
    )
    // 急ぎの不足が無ければ1行だけにして、入力欄を上に寄せる
    if (actions.length === 0) return <div className="rounded-lg border bg-card px-3">{reviewList("入力チェック：確認事項")}</div>
    return (
        <div className="space-y-2 rounded-lg border bg-card p-3">
            <h2 className="text-sm font-semibold">入力チェック <span className="font-normal text-muted-foreground">{missing.length}項目を確認</span></h2>
            <div className="space-y-2" aria-label="入力不足の確認項目">
                <div><p className="mb-1 text-sm font-medium text-amber-900">要対応 · {actions.length}項目</p><div className="flex flex-wrap gap-1">{actions.slice(0, 3).map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border border-amber-200 bg-amber-50 px-2.5 text-sm text-amber-900 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div>
                    {actions.length > 3 && <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 text-sm text-amber-900">残り{actions.length - 3}項目を表示</summary><div className="flex flex-wrap gap-1">{actions.slice(3).map(item => <button key={item.label} type="button" className="min-h-11 rounded-md border border-amber-200 bg-amber-50 px-2.5 text-sm text-amber-900 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onNavigate(item)}>{item.label} →</button>)}</div></details>}
                </div>
                {reviews.length > 0 && reviewList("確認事項")}
            </div>
        </div>
    )
}
