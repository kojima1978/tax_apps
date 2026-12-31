"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { readCaseListNavigation, saveCaseListNavigation } from "@/lib/case-list-navigation"
import { useRouter, useSearchParams } from "next/navigation"
import { createColumns } from "@/components/cases/columns"
import { FilterBar } from "@/components/cases/FilterBar"
import { KPICards } from "@/components/cases/KPICards"
import type { KPICardFilterKey } from "@/lib/kpi-utils"
import { BulkDeleteModal } from "@/components/BulkDeleteModal"
import dynamic from "next/dynamic"
import { TableSkeleton } from "@/components/ui/Skeleton"
import { useToast } from "@/components/ui/Toast"
import { useAsyncMasters } from "@/hooks/use-async-masters"
import { useCaseCount, useCaseCounts, useCaseKpis, useCases } from "@/hooks/use-cases"
import { useExportCSV } from "@/hooks/use-export-csv"
import { bulkDeleteCases } from "@/lib/api/cases"
import type { CasesQueryParams } from "@/lib/api/cases"
import { nextCaseSort, type CaseSort, type CaseSortKey } from "@/lib/case-sort"
import type { CaseListItem } from "@/types/shared"
import { ATTENTION_FILTERS, type AttentionFilter } from "@/types/constants"
import { Star } from "lucide-react"
import { CasePreviewPanel } from "@/components/cases/CasePreviewPanel"
import { formatCurrency } from "@/lib/analytics-utils"
import { CaseListTableSection } from "./CaseListTableSection"
import { CaseListToolbar } from "./CaseListToolbar"
import { CaseListPreferences } from "./CaseListPreferences"
import { CaseShortcuts } from "@/components/cases/CaseShortcuts"
import { useWorkspacePreferences } from "@/hooks/use-workspace-preferences"
import { LIST_VIEWS } from "@/lib/workspace-preferences"
import {
    applyKpiCardFilter,
    CASE_LIST_PAGE_SIZE,
    getActiveKpiFilter,
    getAllYearsParams,
    getCaseListKpiFilters,
    getEmptyListNotice,
    getHasCaseFilters,
    parseCaseListFilterValue,
    parseCaseListUrlParams,
    toCaseListUrlSearch,
} from "./case-list-utils"

const EMPTY_CASES: CaseListItem[] = []
const ImportCSVModal = dynamic(() => import("@/components/ImportCSVModal").then(module => module.ImportCSVModal), {
    loading: () => <div role="status" className="fixed inset-x-4 top-20 z-50 rounded-lg border bg-white p-4 shadow-lg">CSV取り込みを読み込み中…</div>,
})

export default function InheritanceMockupPage() {
    return (
        <Suspense fallback={<TableSkeleton />}>
            <InheritanceMockupPageContent />
        </Suspense>
    )
}

function InheritanceMockupPageContent() {
    const toast = useToast()
    const router = useRouter()
    const searchParams = useSearchParams()
    const { preferences, updatePreferences } = useWorkspacePreferences()
    const visibleColumnIds: readonly string[] = preferences.columns ?? LIST_VIEWS[preferences.listView].columns

    const [queryParams, setQueryParams] = useState<CasesQueryParams>(() => parseCaseListUrlParams(searchParams))
    const [searchInput, setSearchInput] = useState(() => searchParams.get("search") || "")

    useEffect(() => {
        const qs = toCaseListUrlSearch(queryParams)
        const current = searchParams.toString()
        if (qs !== current) {
            router.replace(qs ? `?${qs}` : "/", { scroll: false })
        }
    }, [queryParams, router, searchParams])

    useEffect(() => {
        const onPopState = () => {
            const sp = new URLSearchParams(window.location.search)
            setQueryParams(parseCaseListUrlParams(sp))
            setSearchInput(sp.get("search") || "")
        }
        window.addEventListener("popstate", onPopState)
        return () => window.removeEventListener("popstate", onPopState)
    }, [])

    const { data, isLoading, isError, error, refetch, isFetching } = useCases(queryParams)
    // 年度の外にも該当があることを知らせる（年度で絞ったまま検索したときのため）
    const { data: allYearsCount, refetch: refetchAllYears } = useCaseCount(useMemo(() => getAllYearsParams(queryParams), [queryParams]))
    const { exportCSV, isExporting } = useExportCSV()
    // 狭い画面では絞り込みの欄を閉じておき、最初の案件を1画面目に出す
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
    const [showImportModal, setShowImportModal] = useState(false)
    const [preview, setPreview] = useState<CaseListItem | null>(null)
    const [showBulkDelete, setShowBulkDelete] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const cases = data?.data ?? EMPTY_CASES
    const restoredPosition = useRef(false)
    useEffect(() => {
        if (isLoading || isFetching || restoredPosition.current) return
        const context = readCaseListNavigation()
        if (!context || context.query !== toCaseListUrlSearch(queryParams)) { restoredPosition.current = true; return }
        const frame = requestAnimationFrame(() => {
            restoredPosition.current = true
            document.querySelectorAll(`[data-case-id="${context.openedId}"]`).forEach(row => row.setAttribute("data-last-opened", "true"))
            window.scrollTo({ top: context.scrollY, behavior: "instant" })
        })
        return () => cancelAnimationFrame(frame)
    }, [isLoading, isFetching, queryParams])
    const [selection, setSelection] = useState<{ data: typeof data; ids: Set<number> }>({ data: undefined, ids: new Set() })
    // A newly fetched result clears selection, preventing hidden/stale targets.
    const selectedIds = useMemo(() => selection.data === data ? selection.ids : new Set<number>(), [selection, data])
    const onToggleSelected = useCallback((id: number) => {
        setSelection(prev => {
            const ids = new Set(prev.data === data ? prev.ids : [])
            if (ids.has(id)) ids.delete(id); else ids.add(id)
            return { data, ids }
        })
    }, [data])
    const allSelected = cases.length > 0 && cases.every(c => selectedIds.has(c.id))
    const onToggleAll = useCallback(() => setSelection({ data, ids: allSelected ? new Set() : new Set(cases.map(c => c.id)) }), [data, cases, allSelected])
    const [deleteTargets, setDeleteTargets] = useState<CaseListItem[]>([])
    const pagination = data?.pagination
    const sort = useMemo<CaseSort>(() => ({ sortBy: queryParams.sortBy, sortOrder: queryParams.sortOrder }), [queryParams.sortBy, queryParams.sortOrder])
    const handleSortChange = useCallback((next: CaseSort) => setQueryParams(prev => ({ ...prev, ...next, page: 1 })), [])
    const handleToggleSort = useCallback((key: CaseSortKey) => setQueryParams(prev => ({ ...prev, ...nextCaseSort(prev, key), page: 1 })), [])
    const hiddenByYear = !isFetching && allYearsCount !== undefined && pagination !== undefined && allYearsCount > pagination.total
    const showAllYears = useCallback(() => setQueryParams(prev => ({ ...prev, fiscalYear: undefined, fiscalYears: undefined, page: 1 })), [])
    const allYears = useMemo(() => hiddenByYear ? { count: allYearsCount, onShow: showAllYears } : undefined, [hiddenByYear, allYearsCount, showAllYears])

    const rowNumberOffset = ((queryParams.page || 1) - 1) * (queryParams.pageSize || CASE_LIST_PAGE_SIZE)
    // 1つの年度に絞っていれば全行同じなので、年度は出さない
    const showFiscalYear = !queryParams.fiscalYear
    const tableColumns = useMemo(
        () => createColumns({ rowNumberOffset, selectedIds, onToggleSelected, allSelected, onToggleAll, showFiscalYear, onPreview: setPreview }).filter(column => {
            const id = column.id ?? ("accessorKey" in column ? column.accessorKey : "")
            return !["dateOfDeath", "status", "assignee", "amount", "paymentDates", "summary"].includes(String(id)) || visibleColumnIds.includes(String(id))
        }),
        [rowNumberOffset, selectedIds, onToggleSelected, allSelected, onToggleAll, showFiscalYear, visibleColumnIds]
    )

    const kpiFilters = useMemo(() => getCaseListKpiFilters(queryParams), [queryParams])
    const { data: kpiData, refetch: refetchKpis } = useCaseKpis(
        Object.keys(kpiFilters).length > 0 ? kpiFilters : undefined
    )

    const emptyNotice = useMemo(() => {
        const notice = getEmptyListNotice(queryParams, kpiData?.total)
        if (!notice) return undefined
        const [primaryAction, action] = notice.actions.map(key => key === "allYears"
            ? { label: "全年度を見る", onClick: showAllYears }
            : { label: "終了案件も表示", onClick: () => setQueryParams(prev => ({ ...prev, hideClosed: false, page: 1 })) })
        return { title: notice.title, description: notice.description, primaryAction, action }
    }, [queryParams, kpiData?.total, showAllYears])

    const quickFilters = Object.entries(ATTENTION_FILTERS) as [keyof typeof ATTENTION_FILTERS, string][]
    const quickFilterParams = (params: CasesQueryParams, attention: AttentionFilter | undefined): CasesQueryParams => ({
        ...params,
        attention,
        status: undefined, unassigned: undefined,
        ...(attention === "unassigned" ? { assigneeId: undefined, staffId: undefined, department: undefined } : {}),
        deadlineSoon: undefined, deadlineOverdue: undefined,
        caseAddedFrom: undefined, caseAddedTo: undefined, caseCompletedFrom: undefined, caseCompletedTo: undefined,
        hideClosed: true, page: 1,
    })
    const quickCounts = useCaseCounts(quickFilters.map(([key]) => ({
        ...quickFilterParams(queryParams, key), pageSize: 1, sortBy: undefined, sortOrder: undefined,
    })))
    const { assignees, departments, refetch: refetchMasters } = useAsyncMasters()
    const activeKpiFilter = useMemo(() => queryParams.attention ? null : getActiveKpiFilter(queryParams), [queryParams])
    const hasFilters = useMemo(() => getHasCaseFilters(queryParams), [queryParams])
    // 画面に出している案件と同じものを書き出す（終了案件を除外しているだけのときも）
    const exportsFiltered = hasFilters || Boolean(queryParams.hideClosed)

    useEffect(() => {
        const focusSearch = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector('[aria-modal="true"]')) {
                event.preventDefault()
                document.getElementById("case-search")?.focus()
            }
        }
        window.addEventListener("keydown", focusSearch)
        return () => window.removeEventListener("keydown", focusSearch)
    }, [])
    const saveFavoriteAssignee = () => {
        const id = queryParams.assigneeId
        if (!id) return
        if (!updatePreferences(current => ({
            ...current, favoriteAssigneeIds: current.favoriteAssigneeIds.includes(id)
                ? current.favoriteAssigneeIds.filter(item => item !== id)
                : [id, ...current.favoriteAssigneeIds].slice(0, 12),
        }))) toast.error("担当者の設定を保存できませんでした")
    }

    const handleSearch = useCallback(() => {
        setQueryParams((prev) => (prev.search ?? "") === searchInput ? prev : ({ ...prev, search: searchInput, page: 1 }))
    }, [searchInput])

    const handleFilterChange = useCallback((key: keyof CasesQueryParams, value: string | undefined) => {
        const parsed = parseCaseListFilterValue(key, value)
        setQueryParams((prev) => ({
            ...prev,
            ...(key === "status" || key === "assigneeId" && prev.attention === "unassigned" ? { attention: undefined } : {}),
            ...(key === "assigneeId" ? { unassigned: undefined, staffId: undefined } : {}),
            ...(key === "fiscalYear" ? { fiscalYears: undefined } : {}),
            [key]: parsed,
            page: 1,
        }))
    }, [])

    const handleKpiFilterClick = useCallback((filter: KPICardFilterKey) => {
        setQueryParams((prev) => applyKpiCardFilter({ ...prev, attention: undefined }, filter))
    }, [])

    const handleClearAll = useCallback(() => {
        setQueryParams({ page: 1, pageSize: CASE_LIST_PAGE_SIZE, hideClosed: false })
        setSearchInput("")
    }, [])

    const canSearchWithoutFilters = !isFetching && pagination?.total === 0
        && searchInput === queryParams.search && Boolean(searchInput.trim())
        && getHasCaseFilters({ ...queryParams, search: undefined })

    const handleSearchWithoutFilters = useCallback(() => {
        setQueryParams(({ pageSize, search, sortBy, sortOrder }) => ({
            page: 1, pageSize, search, sortBy, sortOrder, hideClosed: false,
        }))
    }, [])

    const clearFiltersAction = useMemo(() => canSearchWithoutFilters
        ? { label: "絞り込みを解除して検索", onClick: handleSearchWithoutFilters }
        : { label: "フィルタをクリア", onClick: handleClearAll },
    [canSearchWithoutFilters, handleSearchWithoutFilters, handleClearAll])

    const handleResetDefaults = useCallback(() => {
        setQueryParams(parseCaseListUrlParams(new URLSearchParams()))
        setSearchInput("")
        toast.success("初期表示に戻しました（全年度・終了案件を除外）")
    }, [toast])

    const refetchAll = useCallback(() => {
        void refetch()
        void refetchKpis()
        quickCounts.forEach(count => void count.refetch())
        if (getAllYearsParams(queryParams)) void refetchAllYears()
    }, [refetch, refetchKpis, refetchAllYears, queryParams, quickCounts])

    const handleBulkDelete = useCallback(async () => {
        setIsDeleting(true)
        try {
            await bulkDeleteCases(deleteTargets.map(c => c.id))
            setSelection({ data: undefined, ids: new Set() })
            setShowBulkDelete(false)
            refetchAll()
        } catch {
            toast.error("一括削除に失敗しました")
        } finally {
            setIsDeleting(false)
        }
    }, [deleteTargets, refetchAll, toast])

    return (
        <div className="case-workspace mx-auto max-w-[2000px] px-3 py-4 lg:px-6 2xl:px-8" onClickCapture={event => {
            const anchor = (event.target as HTMLElement).closest("a")
            if (!anchor) return
            const match = new URL(anchor.href).pathname.match(/\/(\d+)\/?$/)
            if (!match) return
            const openedId = Number(match[1])
            if (!cases.some(item => item.id === openedId)) return
            saveCaseListNavigation({ query: toCaseListUrlSearch(queryParams), scrollY: window.scrollY, openedId, cases: cases.map(item => ({ id: item.id, name: item.deceasedName })) })
        }}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 sm:mb-3">
                <h1 className="text-xl font-bold">相続税申告案件一覧</h1>
                <CaseListToolbar
                    isFetching={isFetching}
                    isExporting={isExporting}
                    hasFilters={exportsFiltered}
                    selectedCount={selectedIds.size}
                    onRefresh={refetchAll}
                    onImport={() => setShowImportModal(true)}
                    onExport={() => {
                        void exportCSV(exportsFiltered ? queryParams : undefined)
                    }}
                    onBulkDelete={() => {
                        setDeleteTargets(cases.filter(c => selectedIds.has(c.id)))
                        setShowBulkDelete(true)
                    }}
                />
            </div>

            {kpiData && (
                <KPICards
                    data={kpiData}
                    scopeLabel={queryParams.fiscalYear ? `${queryParams.fiscalYear}年度` : queryParams.fiscalYears ? `${queryParams.fiscalYears.replaceAll(",", "・")}年度` : "全年度"}
                    activeFilter={activeKpiFilter}
                    onFilterClick={handleKpiFilterClick}
                />
            )}

            <div className="mb-4 rounded-xl border border-slate-200 bg-white" aria-label="案件の検索ツール">
            <FilterBar
                queryParams={queryParams}
                searchInput={searchInput}
                setSearchInput={setSearchInput}
                onSearch={handleSearch}
                mobileOpen={mobileFiltersOpen}
                onToggleMobile={() => setMobileFiltersOpen(open => !open)}
                onFilterChange={handleFilterChange}
                onClearAll={handleClearAll}
                onResetDefaults={handleResetDefaults}
                assignees={assignees}
                departments={departments}
                totalCount={pagination?.total}
                isUpdating={isFetching}
                hasFilters={hasFilters}
                fiscalYears={kpiData?.fiscalYears}
                allYears={allYears}
                onSortChange={handleSortChange}
                shortcuts={<>
                    <CaseListPreferences params={{ ...queryParams, search: searchInput }} onApply={params => { setQueryParams(params); setSearchInput(params.search ?? "") }} />
                    <CaseShortcuts />
                </>}
            />

            {(preferences.favoriteAssigneeIds.length > 0 || queryParams.assigneeId) && <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2 sm:px-4" role="group" aria-label="よく使う担当者">
                <span className="text-xs font-medium text-slate-600">よく使う担当者</span>
                {preferences.favoriteAssigneeIds.map(id => {
                    const staff = assignees.find(item => item.id === id)
                    return staff && <button key={id} type="button" aria-pressed={queryParams.assigneeId === id} className={`min-h-9 rounded-md border px-3 text-xs font-medium ${queryParams.assigneeId === id ? "bg-blue-100 text-blue-800" : "bg-white hover:bg-slate-100"}`} onClick={() => handleFilterChange("assigneeId", queryParams.assigneeId === id ? undefined : String(id))}>{staff.name}</button>
                })}
                {queryParams.assigneeId && <button type="button" onClick={saveFavoriteAssignee} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-white px-3 text-xs text-blue-800 hover:bg-blue-50"><Star className={`h-3.5 w-3.5 ${preferences.favoriteAssigneeIds.includes(queryParams.assigneeId) ? "fill-blue-600" : ""}`} />{preferences.favoriteAssigneeIds.includes(queryParams.assigneeId) ? "登録解除" : "選択中の担当者を登録"}</button>}
            </div>}
            <div className={`${mobileFiltersOpen || preferences.savedSearches.length > 0 ? "flex" : "hidden"} flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-b-xl border-t bg-slate-50/70 px-3 py-1.5 sm:px-4 md:flex`}>
                <div className={`${mobileFiltersOpen ? "flex" : "hidden"} min-w-0 flex-wrap items-center gap-x-1 gap-y-1 md:flex`} role="group" aria-label="対応待ち案件">
                    <span className="mr-1 text-xs font-medium text-slate-600">対応待ち</span>
                    {quickFilters.map(([key, label], index) => {
                        const active = queryParams.attention === key
                        const count = quickCounts[index].data
                        return <button key={key} type="button" aria-pressed={active} className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring ${active ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : `bg-white hover:bg-blue-50 ${count ? "text-slate-700" : "text-slate-500"}`}`} onClick={() => setQueryParams(prev => quickFilterParams(prev, active ? undefined : key))}>
                            {label}<span className={`tabular-nums ${count ? "rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900" : ""}`}>{count === undefined ? "—" : `${count}件`}</span>
                        </button>
                    })}
                </div>
            {preferences.savedSearches.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="保存した検索条件">
                {preferences.savedSearches.slice(0, 3).map(item => <button type="button" key={item.id} className="min-h-11 max-w-full truncate rounded-lg px-2.5 text-xs text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => { const params = parseCaseListUrlParams(new URLSearchParams(item.query)); setQueryParams(params); setSearchInput(params.search ?? "") }}>{item.name}</button>)}
            </div>}
            </div>
            </div>

            {selectedIds.size > 0 && <div className="mb-2 flex items-center gap-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900" aria-live="polite">
                <span>{selectedIds.size}件を選択中</span>
                <button type="button" className="min-h-11 px-2 underline" onClick={() => setSelection({ data, ids: new Set() })}>選択を解除</button>
            </div>}
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div role="group" aria-label="業務別の一覧表示" className="inline-flex flex-wrap rounded-lg border bg-white p-0.5">
                    {Object.entries(LIST_VIEWS).map(([key, view]) => <button key={key} type="button" aria-pressed={preferences.listView === key && !preferences.columns} className={`min-h-9 rounded-md px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring ${preferences.listView === key && !preferences.columns ? "bg-blue-100 text-blue-800" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => { if (!updatePreferences(current => ({ ...current, listView: key as keyof typeof LIST_VIEWS, columns: undefined }))) toast.error("表示設定を保存できませんでした") }}>{view.label}</button>)}
                </div>
                {data?.amountTotals && <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-slate-600" role="group" aria-label="検索条件に一致する全件の売上合計" title="表示対象の全件（ほかのページも含む）の合計です。紹介料を引く前の金額です。">
                    <span>売上合計 <strong className="text-sm tabular-nums text-slate-900">{formatCurrency(data.amountTotals.total)}</strong></span>
                    <span className="tabular-nums">確定 {formatCurrency(data.amountTotals.confirmed)}</span>
                    <span className="tabular-nums">見込 {formatCurrency(data.amountTotals.estimate)}</span>
                </div>}
                <div className="ml-auto hidden items-center gap-2 md:flex">
                <span className="text-xs text-slate-600">表示密度</span>
                <div role="group" aria-label="一覧の表示密度" className="inline-flex rounded-lg border bg-white p-0.5">
                    {(["standard", "compact"] as const).map(density => <button key={density} type="button" aria-pressed={preferences.density === density}
                        className={`min-h-9 rounded-md px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring ${preferences.density === density ? "bg-blue-100 text-blue-800" : "text-slate-600 hover:bg-slate-100"}`}
                        onClick={() => { if (!updatePreferences(current => ({ ...current, density }))) toast.error("表示設定を保存できませんでした") }}>
                        {density === "standard" ? "標準" : "コンパクト"}
                    </button>)}
                </div>
                </div>
            </div>
            <CaseListTableSection
                isLoading={isLoading}
                isError={isError}
                error={error}
                isFetching={isFetching}
                cases={cases}
                selectedIds={selectedIds}
                onToggleSelected={onToggleSelected}
                columns={tableColumns}
                hasFilters={hasFilters}
                density={preferences.density}
                visibleColumnIds={visibleColumnIds}
                showFiscalYear={showFiscalYear}
                onPreview={setPreview}
                pagination={pagination}
                clearFiltersAction={clearFiltersAction}
                allYears={allYears}
                emptyNotice={emptyNotice}
                sort={sort}
                onToggleSort={handleToggleSort}
                onRetry={() => {
                    void refetch()
                }}
                onPageChange={(newPage) => setQueryParams((prev) => ({ ...prev, page: newPage }))}
            />

            {preview && <CasePreviewPanel item={preview} onClose={() => setPreview(null)} />}
            {showImportModal && <ImportCSVModal
                isOpen={showImportModal}
                onClose={() => setShowImportModal(false)}
                onImportComplete={() => {
                    refetchAll()
                    void refetchMasters()
                }}
            />}

            <BulkDeleteModal
                isOpen={showBulkDelete}
                onClose={() => setShowBulkDelete(false)}
                onConfirm={handleBulkDelete}
                totalCount={deleteTargets.length}
                filterDescription={deleteTargets.map(c => c.deceasedName).join("、")}
                isDeleting={isDeleting}
            />
        </div>
    )
}
