import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

/** 押すと下に開くボタンの束。狭い画面ではアイコンだけにする。中のボタンを押す・外へ移る・Escape で閉じる */
export function DropdownMenu({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
    return (
        <details className="relative" onKeyDown={e => {
            if (e.key === "Escape") { e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus() }
        }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
            <summary className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-lg border bg-white px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><Icon className="h-4 w-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">{label}</span></summary>
            <div className="absolute right-0 z-40 mt-2 flex w-60 flex-col rounded-xl border bg-white p-2 shadow-lg" onClick={e => {
                const menu = e.currentTarget.closest("details")
                if (menu && (e.target as HTMLElement).closest("button")) menu.open = false
            }}>{children}</div>
        </details>
    )
}
