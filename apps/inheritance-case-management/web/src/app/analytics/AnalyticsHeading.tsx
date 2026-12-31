import type { ReactNode } from "react"

/** タブの中の見出し。どのタブも同じ高さで始まるよう、行の高さと余白はここだけで決める */
export function AnalyticsHeading({ title, note, children }: { title: string; note: string; children?: ReactNode }) {
    return <div className="space-y-2">
        <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b pb-1 sm:pb-0">
            <h2 className="text-lg font-semibold">{title}</h2>
            {children}
        </div>
        <p className="text-sm text-slate-600">{note}</p>
    </div>
}
