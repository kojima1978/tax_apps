import type { ReactNode } from "react"
import { ChevronRight } from "lucide-react"

interface FoldSectionProps {
    title: string
    /** 見出しの横に添える控え（件数・保存の状態など） */
    note?: ReactNode
    /** 見出しの右端 */
    trailing?: ReactNode
    defaultOpen?: boolean
    children: ReactNode
}

/** 工程表（お客様用）と工程メモ（社内用）を同じ見た目・同じ操作で開閉する枠。閉じても入力は消えない */
export function FoldSection({ title, note, trailing, defaultOpen = false, children }: FoldSectionProps) {
    return (
        <details open={defaultOpen} className="group rounded-lg border bg-card/50 p-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5 text-sm font-semibold">
                <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
                {title}
                {note && <span className="ml-1 text-xs font-normal text-muted-foreground">{note}</span>}
                {trailing && <span className="ml-auto text-xs font-normal text-muted-foreground">{trailing}</span>}
            </summary>
            <div className="mt-3">{children}</div>
        </details>
    )
}
