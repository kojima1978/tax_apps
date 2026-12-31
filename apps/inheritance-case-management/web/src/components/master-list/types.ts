import type { ReactNode } from "react"

export type { MasterListItem } from "@/lib/master-list-changes"

export interface ColumnDef<T> {
    key: string
    label: string
    width?: string
    cellClassName?: string
    renderCell?: (item: T) => ReactNode
}
