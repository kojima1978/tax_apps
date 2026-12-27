import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { cn } from "@/lib/utils"

type SortDirection = "asc" | "desc" | null

function SortIcon({ direction }: { direction: SortDirection }) {
    if (direction === "asc") return <ArrowUp className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
    if (direction === "desc") return <ArrowDown className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
    return <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-50" aria-hidden="true" />
}

interface SortableHeaderProps {
    label: string
    direction: SortDirection
    onToggle: () => void
}

/** 並べ替えの見出し。並びの向きは表の側の aria-sort が伝える */
export function SortableHeader({ label, direction, onToggle }: SortableHeaderProps) {
    return (
        <div className="flex">
            <Button
                variant="ghost"
                onClick={onToggle}
                className={cn("-ml-1.5 h-10 px-1.5 text-xs", direction && "font-bold text-foreground")}
                aria-label={`${label}で並べ替え`}
            >
                {label}
                <SortIcon direction={direction} />
            </Button>
        </div>
    )
}
