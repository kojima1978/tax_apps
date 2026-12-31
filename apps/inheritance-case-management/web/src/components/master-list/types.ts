import type { ReactNode } from "react"

export type { MasterListItem } from "@/lib/master-list-changes"

export interface ColumnDef<T> {
    key: string
    label: string
    width?: string
    /** 狭い画面での幅。右端に固定した操作列の下へ、先頭の2列が隠れないように使う */
    narrowWidth?: string
    cellClassName?: string
    renderCell?: (item: T) => ReactNode
}
