import type { LucideIcon } from "lucide-react"
import { Button } from "./Button"
import Link from "next/link"

interface EmptyStateAction {
    label: string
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
}

export function EmptyState({ icon: Icon, title, description, action, primaryAction }: EmptyStateProps) {
    const actions = [primaryAction, action].filter((item): item is EmptyStateAction => Boolean(item))
    return (
        <div className="flex flex-col items-center justify-center py-12 px-4">
            <Icon className="h-12 w-12 text-muted-foreground/40 mb-4" />
            <h3 className="text-base font-medium text-muted-foreground mb-1">{title}</h3>
            {description && (
                <p className="text-sm text-muted-foreground/70 mb-4">{description}</p>
            )}
            {actions.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                    {actions.map(item => item.href ? (
                        <Link key={item.label} href={item.href}>
                            <Button variant="outline" size="sm">{item.label}</Button>
                        </Link>
                    ) : item.onClick ? (
                        <Button key={item.label} variant="outline" size="sm" onClick={item.onClick}>{item.label}</Button>
                    ) : null)}
                </div>
            )}
        </div>
    )
}
