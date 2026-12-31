import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "./Button"
import Link from "next/link"

interface EmptyStateAction {
    label: string
    icon?: LucideIcon
    onClick?: () => void
    href?: string
}

interface EmptyStateProps {
    icon: LucideIcon
    title: string
    description?: string
    action?: EmptyStateAction
    /** 先に勧めたい操作。action の前に並べる */
    primaryAction?: EmptyStateAction
    /** 枠の中の一覧で使う小さめの余白 */
    compact?: boolean
}

function ActionLabel({ label, icon: ActionIcon }: EmptyStateAction) {
    return <>{ActionIcon && <ActionIcon className="mr-1 h-3.5 w-3.5" />}{label}</>
}

export function EmptyState({ icon: Icon, title, description, action, primaryAction, compact = false }: EmptyStateProps) {
    const actions = [primaryAction, action].filter((item): item is EmptyStateAction => Boolean(item))
    return (
        <div className={cn("flex flex-col items-center justify-center px-4", compact ? "py-6" : "py-12")}>
            <Icon className={cn("text-muted-foreground/40", compact ? "mb-2 h-8 w-8" : "mb-4 h-12 w-12")} />
            <h3 className="text-base font-medium text-muted-foreground mb-1">{title}</h3>
            {description && (
                <p className="text-sm text-muted-foreground/70 mb-4">{description}</p>
            )}
            {actions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                    {actions.map(item => item.href ? (
                        <Link key={item.label} href={item.href}>
                            <Button variant="outline" size="sm"><ActionLabel {...item} /></Button>
                        </Link>
                    ) : item.onClick ? (
                        <Button key={item.label} variant="outline" size="sm" onClick={item.onClick}><ActionLabel {...item} /></Button>
                    ) : null)}
                </div>
            )}
        </div>
    )
}
