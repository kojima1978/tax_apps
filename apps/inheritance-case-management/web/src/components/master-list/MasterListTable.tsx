import React, { type ReactNode } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SortableHeader } from "@/components/ui/SortableHeader"
import { cn } from "@/lib/utils"
import { RowActionButtons } from "@/components/master-list/MasterListActions"
import type { ColumnDef, MasterListItem } from "@/components/master-list/types"

/** 画面が狭いと表が横に流れるので、操作の列だけ右端に留めて、横に動かさなくても押せるようにする。 */
const ACTION_CELL_CLASS = "max-xl:sticky max-xl:right-0 max-xl:bg-slate-50"

const BADGE_CLASS = "rounded border px-1.5 text-[11px] font-normal leading-5"

interface MasterListTableProps<T extends MasterListItem> {
    columns: ColumnDef<T>[]
    filteredItems: T[]
    rowChanges: Map<number, "added" | "changed">
    editingId: number | null
    getItemLabel: (item: T) => string
    renderEditRow: (item: T) => ReactNode
    onStartEdit: (item: T) => void
    onToggleActive: (id: number) => void
    onPermanentDelete: (id: number) => void
    sortFields: string[]
    sortField: string | null
    sortOrder: "asc" | "desc"
    onSort: (field: string) => void
    groupBy?: (item: T) => string
}

/** 無効・未保存は、行の色だけでなく言葉でも出す。 */
function RowMarks({ active, change }: { active: boolean; change?: "added" | "changed" }) {
    if (active && !change) return null
    return (
        <div className="mt-1 flex flex-wrap gap-1">
            {!active && <span className={cn(BADGE_CLASS, "text-muted-foreground")}>無効</span>}
            {change && (
                <span className={cn(BADGE_CLASS, "border-primary/40 text-primary")}>
                    {change === "added" ? "追加・未保存" : "変更・未保存"}
                </span>
            )}
        </div>
    )
}

export function MasterListTable<T extends MasterListItem>({
    columns,
    filteredItems,
    rowChanges,
    editingId,
    getItemLabel,
    renderEditRow,
    onStartEdit,
    onToggleActive,
    onPermanentDelete,
    sortFields,
    sortField,
    sortOrder,
    onSort,
    groupBy,
}: MasterListTableProps<T>) {
    return (
        /* 狭い画面では列を潰さず横スクロールさせる（table-fixed は幅が足りないと1文字ずつ折り返す） */
        <div className="border-y overflow-x-auto">
            {/* 罫線はセルに引く。行に引くと、右端に留めた操作列の地の色に隠れて途切れる */}
            <Table className="table-fixed border-separate border-spacing-0 min-w-[600px] [&_td]:border-b [&_th]:border-b [&_tbody>tr:last-child>td]:border-b-0 max-md:[&_td]:px-2 max-md:[&_th]:px-2">
                <TableHeader>
                    <TableRow>
                        {columns.map(col => {
                            const direction = sortField === col.key ? sortOrder : null
                            const isSortable = sortFields.includes(col.key)
                            return (
                                <TableHead
                                    key={col.key}
                                    className="w-[var(--col-narrow)] md:w-[var(--col)]"
                                    style={{ "--col": col.width ?? "auto", "--col-narrow": col.narrowWidth ?? col.width ?? "auto" } as React.CSSProperties}
                                    aria-sort={isSortable && direction ? (direction === "asc" ? "ascending" : "descending") : undefined}
                                >
                                    {isSortable
                                        ? <SortableHeader label={col.label} direction={direction} onToggle={() => onSort(col.key)} />
                                        : <span className="text-xs">{col.label}</span>}
                                </TableHead>
                            )
                        })}
                        <TableHead className={cn("w-[84px] md:w-[130px]", ACTION_CELL_CLASS)}><span className="sr-only">操作</span></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {filteredItems.map((item, idx) => {
                        const groupLabel = groupBy?.(item)
                        const prevGroupLabel = idx > 0 ? groupBy?.(filteredItems[idx - 1]) : undefined
                        const showGroupHeader = groupBy && groupLabel !== prevGroupLabel
                        return (
                            <React.Fragment key={item.id}>
                                {showGroupHeader && (
                                    <TableRow className="bg-muted/30">
                                        <TableCell colSpan={columns.length + 1} className="py-1.5 px-3 text-xs font-semibold text-muted-foreground tracking-wide">
                                            {groupLabel}
                                        </TableCell>
                                    </TableRow>
                                )}
                                <TableRow className={item.active === false ? "bg-slate-100" : ""}>
                                    {editingId === item.id ? (
                                        <TableCell colSpan={columns.length + 1} className="bg-muted/10 p-0 align-top">
                                            {renderEditRow(item)}
                                        </TableCell>
                                    ) : (
                                        <>
                                            {columns.map((col, i) => (
                                                <TableCell key={col.key} className={cn("whitespace-normal break-words align-middle", i === 0 && "font-medium", col.cellClassName)}>
                                                    {col.renderCell ? col.renderCell(item) : String((item as Record<string, unknown>)[col.key] || "-")}
                                                    {i === 0 && <RowMarks active={item.active !== false} change={rowChanges.get(item.id)} />}
                                                </TableCell>
                                            ))}
                                            <TableCell className={cn("py-1 text-right align-middle max-md:!px-1", ACTION_CELL_CLASS, item.active === false && "max-xl:bg-slate-100")}>
                                                <RowActionButtons
                                                    item={item}
                                                    label={getItemLabel(item)}
                                                    onStartEdit={onStartEdit}
                                                    onToggleActive={onToggleActive}
                                                    onPermanentDelete={onPermanentDelete}
                                                />
                                            </TableCell>
                                        </>
                                    )}
                                </TableRow>
                            </React.Fragment>
                        )
                    })}
                </TableBody>
            </Table>
        </div>
    )
}
