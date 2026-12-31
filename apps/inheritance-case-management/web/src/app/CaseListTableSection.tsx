"use client"

import type { ColumnDef } from "@tanstack/react-table"
import { RefreshCw } from "lucide-react"
import { DataTable, type EmptyNotice } from "@/components/cases/data-table"
import { Pagination } from "@/components/cases/Pagination"
import { ErrorDisplay } from "@/components/ui/ErrorDisplay"
import { TableSkeleton } from "@/components/ui/Skeleton"
import { parseError } from "@/hooks/use-error-handler"
import type { CaseListItem } from "@/types/shared"
import type { CaseSort, CaseSortKey } from "@/lib/case-sort"

interface CaseListPagination {
    page: number
    pageSize: number
    total: number
    totalPages: number
}

interface CaseListTableSectionProps {
    isLoading: boolean
    isError: boolean
    error: unknown
    isFetching: boolean
    selectedIds: Set<number>
    onToggleSelected: (id: number) => void
    cases: CaseListItem[]
    columns: ColumnDef<CaseListItem>[]
    hasFilters: boolean
    density?: "standard" | "compact"
    visibleColumnIds?: readonly string[]
    showFiscalYear: boolean
    onPreview: (item: CaseListItem) => void
    pagination?: CaseListPagination
    clearFiltersAction: { label: string; onClick: () => void }
    allYears?: { count: number; onShow: () => void }
    emptyNotice?: EmptyNotice
    sort: CaseSort
    onToggleSort: (key: CaseSortKey) => void
    onRetry: () => void
    onPageChange: (page: number) => void
}

export function CaseListTableSection({
    isLoading,
    isError,
    error,
    isFetching,
    cases,
    selectedIds,
    onToggleSelected,
    columns,
    hasFilters,
    density,
    visibleColumnIds,
    showFiscalYear,
    onPreview,
    pagination,
    clearFiltersAction,
    allYears,
    emptyNotice,
    sort,
    onToggleSort,
    onRetry,
    onPageChange,
}: CaseListTableSectionProps) {
    if (isLoading) {
        return <TableSkeleton rows={10} />
    }

    if (isError) {
        return <ErrorDisplay error={parseError(error)} onRetry={onRetry} />
    }

    return (
        <div className="relative">
            {isFetching && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]" role="status" aria-live="polite">
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        更新中...
                    </div>
                </div>
            )}
            <DataTable
                columns={columns}
                density={density}
                visibleColumnIds={visibleColumnIds}
                showFiscalYear={showFiscalYear}
                onPreview={onPreview}
                data={cases}
                selectedIds={selectedIds}
                onToggleSelected={onToggleSelected}
                hasFilters={hasFilters}
                clearFiltersAction={clearFiltersAction}
                allYears={allYears}
                emptyNotice={emptyNotice}
                sort={sort}
                onToggleSort={onToggleSort}
            />

            {pagination && (
                <Pagination
                    page={pagination.page}
                    pageSize={pagination.pageSize}
                    total={pagination.total}
                    totalPages={pagination.totalPages}
                    onPageChange={onPageChange}
                />
            )}
        </div>
    )
}
