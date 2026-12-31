"use client"

import { useCallback, useEffect, useState, useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { getAnalyticsCases } from "@/lib/api/cases"
import { getAssignees } from "@/lib/api/assignees"
import { calcNet, calcReferralFee, getAnalyticsBaseType, isAmountMissing, aggregateCases, computeRollingAnnual, computeUnpaid, LABEL_UNSET } from "@/lib/analytics-utils"
import { isAccepted } from "@/types/constants"
import { RefreshCw } from "lucide-react"
import { ErrorDisplay } from "@/components/ui/ErrorDisplay"
import { Button } from "@/components/ui/Button"
import { parseError } from "@/hooks/use-error-handler"
import { useRankingSort } from "@/hooks/use-ranking-sort"
import { YearFilter } from "./YearFilter"
import { TrendFilter } from "./TrendFilter"
import { OverviewTab } from "./OverviewTab"
import { BreakdownTab } from "./BreakdownTab"
import { ReferrerTab } from "./ReferrerTab"
import dynamic from "next/dynamic"
import { parseAnalyticsView, updateAnalyticsUrl, getCurrentMonth, ALL_DEPARTMENTS_VALUE, type AnalyticsTab as TabId } from "./analytics-view-state"
import type { DepartmentGroup } from "./analytics-rows"

const AnnualTrendTab = dynamic(() => import("./AnnualTrendTab").then(m => m.AnnualTrendTab), { ssr: false, loading: () => <div role="status" className="rounded-xl border bg-white p-8 text-center text-slate-600">年計表を読み込み中…</div> })

const TABS: { id: TabId; label: string }[] = [
    { id: "overview", label: "売上・件数" },
    { id: "trend", label: "年計表" },
    { id: "breakdown", label: "部門・担当者" },
    { id: "referrer", label: "外部紹介者" },
]

export default function AnalyticsPage() {
    const { data: loaded, dataUpdatedAt, isPending: isLoading, isFetching, error: loadError, refetch } = useQuery({
        queryKey: ["cases", "analytics"],
        queryFn: async () => {
            const [cases, assignees] = await Promise.all([getAnalyticsCases(), getAssignees()])
            return { cases, assignees }
        },
    })
    const data = useMemo(() => loaded?.cases ?? [], [loaded])
    const assigneesData = useMemo(() => loaded?.assignees ?? [], [loaded])
    const deptMap = useMemo(() => new Map(assigneesData.map(a => [a.name, a.department?.name || LABEL_UNSET])), [assigneesData])
    const currentYear = new Date().getFullYear()
    const [initialView] = useState(() => parseAnalyticsView(typeof window === "undefined" ? "" : window.location.search, currentYear, getCurrentMonth()))
    const [requestedYears, setSelectedYears] = useState<Set<number>>(() => new Set(initialView.years))
    const [activeTab, setActiveTab] = useState<TabId>(initialView.tab)
    const years = useMemo(() => Array.from(new Set(data.map(c => c.fiscalYear))).sort((a, b) => b - a), [data])
    const selectedYears = useMemo(() => {
        if (requestedYears.size === 0 || years.length === 0) return requestedYears
        const available = [...requestedYears].filter(year => years.includes(year))
        return new Set(available.length > 0 ? available : [years[0]])
    }, [requestedYears, years])
    const [annualBaseMonth, setAnnualBaseMonth] = useState(initialView.baseMonth)
    const [annualDepartment, setAnnualDepartment] = useState(initialView.department)

    const isAllYears = selectedYears.size === 0

    const filteredData = useMemo(() => {
        if (isAllYears) return data
        return data.filter(c => selectedYears.has(c.fiscalYear))
    }, [data, selectedYears, isAllYears])

    const yearLabel = useMemo(() => {
        if (isAllYears) return "全期間"
        const sorted = [...selectedYears].sort((a, b) => a - b)
        if (sorted.length === 1) return `${sorted[0]}年度`
        return `${sorted.join("・")}年度`
    }, [selectedYears, isAllYears])

    const aggregation = useMemo(() => aggregateCases(filteredData), [filteredData])
    // 前年度との差は、選んでいない年度とも比べる
    const allAnnualData = useMemo(() => aggregateCases(data).annualData, [data])

    const annualDepartmentOptions = useMemo(() => {
        const options = new Map<string, number>()
        const addOption = (name: string, sortOrder: number) => {
            const current = options.get(name)
            if (current == null || sortOrder < current) options.set(name, sortOrder)
        }

        assigneesData.forEach(a => {
            addOption(a.department?.name || LABEL_UNSET, a.department?.sortOrder ?? Number.MAX_SAFE_INTEGER)
        })

        data.forEach(c => {
            if (!c.assignee?.department?.name || (c.internalReferrerId != null && !c.internalReferrer?.department?.name)) {
                addOption(LABEL_UNSET, Number.MAX_SAFE_INTEGER)
            }
        })

        return Array.from(options.entries())
            .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], "ja"))
            .map(([name]) => name)
    }, [assigneesData, data])

    const validAnnualDepartment = annualDepartmentOptions.includes(annualDepartment) ? annualDepartment : ALL_DEPARTMENTS_VALUE
    const annualDepartmentName = validAnnualDepartment === ALL_DEPARTMENTS_VALUE ? undefined : validAnnualDepartment

    useEffect(() => {
        if (!loaded) return
        const query = updateAnalyticsUrl(window.location.search, { tab: activeTab, years: [...selectedYears], baseMonth: annualBaseMonth, department: validAnnualDepartment }, getCurrentMonth())
        if (window.location.search.slice(1) !== query) window.history.replaceState(window.history.state, "", `${window.location.pathname}?${query}`)
    }, [loaded, activeTab, selectedYears, annualBaseMonth, validAnnualDepartment])

    useEffect(() => {
        const onPopState = () => {
            const view = parseAnalyticsView(window.location.search, currentYear, getCurrentMonth())
            setActiveTab(view.tab); setSelectedYears(new Set(view.years)); setAnnualBaseMonth(view.baseMonth); setAnnualDepartment(view.department)
        }
        window.addEventListener("popstate", onPopState)
        return () => window.removeEventListener("popstate", onPopState)
    }, [currentYear])

    const rollingAnnualData = useMemo(
        () => activeTab === "trend" ? computeRollingAnnual(data, annualBaseMonth, annualDepartmentName, deptMap) : [],
        [activeTab, annualBaseMonth, annualDepartmentName, data, deptMap]
    )

    const unpaid = useMemo(() => computeUnpaid(data, annualDepartmentName, deptMap), [data, annualDepartmentName, deptMap])

    const handleAnnualBaseMonthChange = useCallback((value: string) => {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return
        const normalized = value > getCurrentMonth() ? getCurrentMonth() : value
        setAnnualBaseMonth(normalized)
    }, [])

    const { sorted: sortedCompanyRanking, sort: companySort, handleSort: handleCompanySort } = useRankingSort(aggregation.companyRanking)

    // 部門→担当者の階層。部門は台帳の表示順、担当者は登録順
    const departmentGroups = useMemo(() => {
        const assigneesByName = new Map(assigneesData.map(a => [a.name, a]))
        const groups = new Map<string, DepartmentGroup & { sortOrder: number }>()
        for (const ranking of aggregation.assigneeRanking) {
            // 「未設定」や台帳に無い名前は、未設定の部門の末尾に置く
            const assignee = assigneesByName.get(ranking.name)
            const departmentName = assignee?.department?.name || LABEL_UNSET
            const sortOrder = assignee?.department?.sortOrder ?? Number.MAX_SAFE_INTEGER
            if (!groups.has(departmentName)) groups.set(departmentName, { departmentName, sortOrder, assignees: [] })
            groups.get(departmentName)!.assignees.push({ ...ranking, assigneeId: assignee?.id ?? Number.MAX_SAFE_INTEGER })
        }
        return [...groups.values()]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map(({ departmentName, assignees }): DepartmentGroup => ({ departmentName, assignees: assignees.toSorted((a, b) => a.assigneeId - b.assigneeId) }))
    }, [aggregation.assigneeRanking, assigneesData])

    const summaryTotals = useMemo(() => {
        const acceptedCases = filteredData.filter(c => isAccepted(c.status))

        let salesTotalNet = 0, salesTotalGross = 0, salesCount = 0
        let estimateTotalNet = 0, estimateTotalGross = 0, estimateCount = 0
        let salesMissing = 0, estimateMissing = 0
        let salesReferralInternal = 0, salesReferralExternal = 0
        let estimateReferralInternal = 0, estimateReferralExternal = 0

        for (const c of acceptedCases) {
            const baseType = getAnalyticsBaseType(c)
            if (!baseType) continue

            const net = calcNet(c, baseType)
            const gross = baseType === "fee" ? (c.feeAmount || 0) : (c.estimateAmount || 0)
            const referral = calcReferralFee(c, baseType)
            const isInternal = c.internalReferrerId != null

            if (baseType === "fee") {
                salesTotalNet += net
                salesTotalGross += gross
                salesCount++
                if (isAmountMissing(c)) salesMissing++
                if (isInternal) salesReferralInternal += referral
                else salesReferralExternal += referral
            } else {
                estimateTotalNet += net
                estimateTotalGross += gross
                estimateCount++
                if (isAmountMissing(c)) estimateMissing++
                if (isInternal) estimateReferralInternal += referral
                else estimateReferralExternal += referral
            }
        }

        return {
            salesTotalNet, salesTotalGross, salesCount, salesMissing,
            salesReferralInternal, salesReferralExternal,
            estimateTotalNet, estimateTotalGross, estimateCount, estimateMissing,
            estimateReferralInternal, estimateReferralExternal,
            grandTotalNet: salesTotalNet + estimateTotalNet,
            grandTotalGross: salesTotalGross + estimateTotalGross,
            grandCount: salesCount + estimateCount,
            grandReferralInternal: salesReferralInternal + estimateReferralInternal,
            grandReferralExternal: salesReferralExternal + estimateReferralExternal,
        }
    }, [filteredData])

    if (isLoading) {
        return (
            <div className="container mx-auto py-10 px-4">
                <div className="flex items-center justify-center h-64">
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        データを読み込み中...
                    </div>
                </div>
            </div>
        )
    }

    if (loadError) {
        return <div className="container mx-auto px-4 py-10"><h1 className="text-xl font-bold">経営分析</h1><ErrorDisplay error={parseError(loadError)} onRetry={() => void refetch()} /></div>
    }

    return (
        <div className="case-workspace analytics-workspace mx-auto max-w-[1600px] space-y-3 px-3 py-4 text-sm lg:px-6">
            <div className="flex items-center justify-between gap-3">
                <h1 className="shrink-0 text-xl font-bold">経営分析</h1>
                <div className="flex items-center gap-2 sm:gap-3"><span role="status" className="text-xs text-slate-600">{isFetching ? "最新データを取得中…" : `最終更新 ${new Date(dataUpdatedAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" })}`}</span><Button type="button" variant="outline" aria-label="データを更新" className="min-h-11 px-3" disabled={isFetching} onClick={() => void refetch()}><RefreshCw className={`h-4 w-4 sm:mr-2 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" /><span className="hidden sm:inline">{isFetching ? "更新中…" : "データを更新"}</span></Button></div>
            </div>

            {/* Tab Navigation */}
            <div className="sticky top-14 z-20 lg:top-0 rounded-xl border bg-white">
            <div className="flex gap-1 p-1.5 sm:p-2" role="tablist" aria-label="分析の表示切替">
                {TABS.map((tab, index) => (
                    <button
                        key={tab.id}
                        type="button"
                        id={`analytics-tab-${tab.id}`}
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        aria-controls={`analytics-panel-${tab.id}`}
                        tabIndex={activeTab === tab.id ? 0 : -1}
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={event => {
                            const next = event.key === "ArrowRight" ? (index + 1) % TABS.length : event.key === "ArrowLeft" ? (index + TABS.length - 1) % TABS.length : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : null
                            if (next === null) return
                            event.preventDefault(); setActiveTab(TABS[next].id); document.getElementById(`analytics-tab-${TABS[next].id}`)?.focus()
                        }}
                        className={`min-h-11 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-1 py-2 text-[13px] font-semibold sm:flex-none sm:px-4 sm:text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring ${activeTab === tab.id ? "bg-blue-700 text-white" : "text-muted-foreground hover:bg-slate-50"}`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* 対象を選ぶ行。どのタブも同じ高さにして、切り替えても下の中身がずれないようにする */}
            <div className="border-t px-3 py-2">
                {activeTab === "trend"
                    ? <TrendFilter baseMonth={annualBaseMonth} onBaseMonthChange={handleAnnualBaseMonthChange} departmentOptions={annualDepartmentOptions} selectedDepartment={validAnnualDepartment} onDepartmentChange={setAnnualDepartment} />
                    : <YearFilter years={years} selected={selectedYears} onChange={setSelectedYears} mode={activeTab === "overview" ? "compare" : "total"} />}
            </div>
            </div>

            <div id={`analytics-panel-${activeTab}`} role="tabpanel" aria-labelledby={`analytics-tab-${activeTab}`} className="space-y-4">

            {activeTab === "overview" && (
                <OverviewTab
                    summaryTotals={summaryTotals}
                    allYears={allAnnualData}
                    yearLabel={yearLabel}
                    selectedYears={selectedYears}
                />
            )}

            {activeTab === "trend" && (
                <AnnualTrendTab
                    data={rollingAnnualData}
                    unpaid={unpaid}
                    baseMonth={annualBaseMonth}
                    selectedDepartment={validAnnualDepartment}
                />
            )}

            {activeTab === "breakdown" && (
                <BreakdownTab
                    departmentGroups={departmentGroups}
                    selectedYears={selectedYears}
                />
            )}

            {activeTab === "referrer" && (
                <ReferrerTab
                    companyRanking={sortedCompanyRanking}
                    companySort={companySort}
                    onCompanySort={handleCompanySort}
                    selectedYears={selectedYears}
                />
            )}
            </div>
        </div>
    )
}
