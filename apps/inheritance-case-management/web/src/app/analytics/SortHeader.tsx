import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"

/** 並べ替えできる見出し。押せることが分かるよう、選んでいない列にも印を出す */
export function SortHeader({ label, state, align = "right", onClick }: {
    label: string
    state: "asc" | "desc" | null
    align?: "right" | "center"
    onClick: () => void
}) {
    const Icon = state === "desc" ? ArrowDown : state === "asc" ? ArrowUp : ArrowUpDown
    return (
        <th scope="col" className={`px-3 !py-0.5 ${align === "right" ? "text-right" : "text-center"}`} aria-sort={state === "desc" ? "descending" : state === "asc" ? "ascending" : "none"}>
            <button type="button" onClick={onClick} className={`-mx-1 inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-blue-600 ${state ? "text-blue-800" : ""}`}>
                {label}<Icon className={`h-3.5 w-3.5 ${state ? "" : "opacity-60"}`} aria-hidden="true" />
            </button>
        </th>
    )
}
