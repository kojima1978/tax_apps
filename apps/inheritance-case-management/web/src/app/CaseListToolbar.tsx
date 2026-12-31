"use client"

import Link from "next/link"
import { Download, MoreHorizontal, Plus, RefreshCw, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { DropdownMenu } from "@/components/ui/DropdownMenu"

interface CaseListToolbarProps {
    isFetching: boolean
    isExporting: boolean
    hasFilters: boolean
    selectedCount: number
    onRefresh: () => void
    onImport: () => void
    onExport: () => void
    onBulkDelete: () => void
}

export function CaseListToolbar({ isFetching, isExporting, hasFilters, selectedCount, onRefresh, onImport, onExport, onBulkDelete }: CaseListToolbarProps) {
    return <div className="flex flex-wrap items-center gap-2">
        {selectedCount > 0 && <Button variant="outline" disabled={isFetching} onClick={onBulkDelete} className="border-red-200 text-red-700 hover:bg-red-50">
            <Trash2 className="mr-2 h-4 w-4" />選択した{selectedCount}件を削除
        </Button>}
        <Button variant="ghost" size="icon" onClick={onRefresh} disabled={isFetching} aria-label={isFetching ? "案件一覧を更新中" : "案件一覧を更新"} className="hidden sm:inline-flex">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
        <DropdownMenu icon={MoreHorizontal} label="操作">
            <Button variant="ghost" onClick={onRefresh} disabled={isFetching} className="justify-start sm:hidden"><RefreshCw className="mr-2 h-4 w-4" />一覧を更新</Button>
            <Button variant="ghost" onClick={onImport} className="justify-start"><Upload className="mr-2 h-4 w-4" />CSV取込</Button>
            <Button variant="ghost" onClick={onExport} disabled={isExporting} className="justify-start"><Download className="mr-2 h-4 w-4" />{isExporting ? "出力中..." : hasFilters ? "CSV出力（絞り込み）" : "CSV出力"}</Button>
        </DropdownMenu>
        <Link href="/new" aria-label="新規案件" className="inline-flex h-11 items-center gap-1 rounded-lg bg-blue-700 px-3 sm:gap-2 sm:px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"><Plus className="h-4 w-4" aria-hidden="true" /><span>新規<span className="hidden sm:inline">案件</span></span></Link>
    </div>
}
