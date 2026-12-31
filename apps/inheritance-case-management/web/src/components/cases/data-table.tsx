"use client"

import { memo } from "react"

import {
    ColumnDef,
    flexRender,
    getCoreRowModel,
    useReactTable,
} from "@tanstack/react-table"

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/ui/EmptyState"
import { Search, FolderOpen } from "lucide-react"
import type { CaseListItem } from "@/types/shared"
import { isHandlingEnded } from "@/types/constants"
import type { CaseSort, CaseSortKey } from "@/lib/case-sort"
import { SortableHeader } from "@/components/ui/SortableHeader"
import { CaseMobileList } from "./CaseMobileList"

type EmptyNoticeAction = { label: string; onClick: () => void }

/** 0件の理由が年度や終了案件の除外だと分かっているときの案内 */
export interface EmptyNotice {
    title: string
    description: string
    primaryAction: EmptyNoticeAction
    action?: EmptyNoticeAction
}

interface DataTableProps {
    columns: ColumnDef<CaseListItem>[]
    selectedIds: Set<number>
    onToggleSelected: (id: number) => void
    data: CaseListItem[]
    hasFilters?: boolean
    clearFiltersAction?: { label: string; onClick: () => void }
    /** 年度の外に該当があるとき、その件数と年度を外す操作 */
    allYears?: { count: number; onShow: () => void }
    emptyNotice?: EmptyNotice
    sort: CaseSort
    onToggleSort: (key: CaseSortKey) => void
    density?: "standard" | "compact"
    visibleColumnIds?: readonly string[]
    showFiscalYear: boolean
    onPreview: (item: CaseListItem) => void
}

/** 並べ替えられる列の id と、並べ替えの項目 */
const SORT_KEY_BY_COLUMN: Record<string, CaseSortKey> = {
    deceasedName: "deceasedName",
    dateOfDeath: "dateOfDeath",
    status: "status",
    assignee: "assignee",
    amount: "bestAmount",
}

function getAriaSort(columnId: string, sort: CaseSort): "ascending" | "descending" | "none" | undefined {
    const key = SORT_KEY_BY_COLUMN[columnId]
    if (!key) return undefined
    if (sort.sortBy !== key) return "none"
    return sort.sortOrder === "desc" ? "descending" : "ascending"
}

/** 幅を固定する列。表の枠が狭いとき（画面幅1240pxくらいまで）は、行を2段に収めるため連番を出さず余白も詰める */
const FIXED_COLUMN_WIDTHS: Record<string, string> = {
    select: "var(--select-width)",
    actions: "var(--actions-width)",
    rowNumber: "48px",
}
const FIXED_WIDTH_VARS = "[--select-width:52px] [--actions-width:104px] [--fixed-width:204px] @max-[1100px]:[--select-width:40px] @max-[1100px]:[--actions-width:96px] @max-[1100px]:[--fixed-width:136px]"

function getColumnClass(columnId: string): string {
    if (columnId === "select") return "@max-[1100px]:px-0.5"
    if (columnId === "rowNumber") return "@max-[1100px]:hidden"
    // 右寄せの売上と左寄せの特記事項が続けて読めないよう、特記事項の左を空ける
    if (columnId === "summary") return "pl-5 @max-[1100px]:pl-3 @max-[1100px]:pr-1.5"
    return "@max-[1100px]:px-1.5"
}

function DataTableComponent({
    columns,
    data,
    selectedIds,
    onToggleSelected,
    hasFilters,
    clearFiltersAction,
    allYears,
    emptyNotice,
    sort,
    onToggleSort,
    density = "standard",
    visibleColumnIds,
    showFiscalYear,
    onPreview,
}: DataTableProps) {
    // eslint-disable-next-line react-hooks/incompatible-library
    const table = useReactTable({
        data,
        columns,
        getCoreRowModel: getCoreRowModel(),
    })

    const rows = table.getRowModel().rows
    const flexibleWidth = table.getAllLeafColumns().filter(column => !(column.id in FIXED_COLUMN_WIDTHS)).reduce((sum, column) => sum + column.getSize(), 0)
    const minWidth = columns.length > 6 ? 885 : 680
    // table-layout: fixed の列は「% の入った calc」を無視して均等割りにするので、表の枠の幅（cqw）から計算する
    const getColumnWidth = (column: { id: string; getSize: () => number }) => FIXED_COLUMN_WIDTHS[column.id]
        ?? `calc((max(100cqw, ${minWidth}px) - var(--fixed-width)) * ${column.getSize() / flexibleWidth})`
    const emptyState = emptyNotice ? (
        <EmptyState icon={FolderOpen} {...emptyNotice} />
    ) : hasFilters ? (
        <EmptyState
            icon={Search}
            title="条件に一致する案件がありません"
            description={allYears ? `ほかの年度には${allYears.count}件あります` : "検索条件やフィルタを変更してください"}
            primaryAction={allYears ? { label: `全年度で探す（${allYears.count}件）`, onClick: allYears.onShow } : undefined}
            action={clearFiltersAction}
        />
    ) : (
        <EmptyState
            icon={FolderOpen}
            title="案件が登録されていません"
            description="新規案件を登録してください"
            action={{ label: "新規案件登録", href: "/new" }}
        />
    )

    return (
        <div className="w-full">
            {rows.length > 0 && <CaseMobileList data={data} selectedIds={selectedIds} onToggleSelected={onToggleSelected} visibleColumnIds={visibleColumnIds} showFiscalYear={showFiscalYear} onPreview={onPreview} />}
            {rows.length === 0 && <div className="rounded-xl border md:hidden">{emptyState}</div>}
            <div className="@container hidden w-full overflow-x-auto rounded-md border bg-white md:block lg:overflow-visible">
                {/* 見出しは画面の上端に固定する。横スクロールの枠の中では効かないので、列が収まる lg 以上だけ枠を外す */}
                <Table containerClassName="lg:overflow-visible" className={cn("w-full table-fixed", FIXED_WIDTH_VARS, density === "standard" ? "case-list-readable text-sm" : "text-xs")} style={{ minWidth }}>
                    <TableHeader>
                        {table.getHeaderGroups().map((headerGroup) => (
                            <TableRow key={headerGroup.id}>
                                {headerGroup.headers.map((header) => {
                                    const sortKey = SORT_KEY_BY_COLUMN[header.column.id]
                                    const label = header.column.columnDef.header
                                    return (
                                    <TableHead
                                        key={header.id}
                                        aria-sort={getAriaSort(header.column.id, sort)}
                                        className={cn("h-11 bg-slate-100 px-2 py-2 text-xs lg:sticky lg:top-0 lg:z-[5] lg:shadow-[inset_0_-1px_0_#cbd5e1]", getColumnClass(header.column.id))}
                                        style={{ width: getColumnWidth(header.column) }}
                                    >
                                        {sortKey && typeof label === "string"
                                            ? <SortableHeader
                                                label={label}
                                                direction={sort.sortBy === sortKey ? sort.sortOrder ?? "asc" : null}
                                                onToggle={() => onToggleSort(sortKey)}
                                            />
                                            : flexRender(label, header.getContext())}
                                    </TableHead>
                                    )
                                })}
                            </TableRow>
                        ))}
                    </TableHeader>
                    <TableBody>
                        {rows.length ? (
                            rows.map((row, index) => {
                                const caseRow = row.original
                                const isEnded = isHandlingEnded(caseRow.status, caseRow.isUndivided)
                                return (
                                <TableRow
                                    key={row.id}
                                    data-case-id={caseRow.id}
                                    data-state={selectedIds.has(caseRow.id) ? "selected" : undefined}
                                    className={cn(
                                        index % 2 === 1 && "bg-muted/30",
                                        isEnded && "opacity-50"
                                    )}
                                >
                                    {row.getVisibleCells().map((cell) => (
                                        <TableCell
                                            key={cell.id}
                                            className={cn("px-2 py-2 align-top text-xs leading-snug", getColumnClass(cell.column.id))}
                                            style={{ width: getColumnWidth(cell.column) }}
                                        >
                                            {flexRender(
                                                cell.column.columnDef.cell,
                                                cell.getContext()
                                            )}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            )})
                        ) : (
                            <TableRow>
                                <TableCell
                                    colSpan={columns.length}
                                    className="h-48"
                                >
                                    {emptyState}
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}

export const DataTable = memo(DataTableComponent)
