"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { ChevronRight, ChevronsUpDown } from "lucide-react"
import { AnalyticsRules } from "./AnalyticsRules"
import { SortHeader } from "./SortHeader"
import { formatCurrency, type RankingData } from "@/lib/analytics-utils"
import { appendAnalyticsStatuses, appendSelectedYears } from "./drilldown-utils"
import {
    assigneeFilter, nextBreakdownSort, sharePercent, sortDepartmentGroups, sumBreakdown,
    type AssigneeRankingData, type BreakdownSort, type BreakdownSortKey, type DepartmentGroup,
} from "./analytics-rows"

interface BreakdownTabProps {
    departmentGroups: DepartmentGroup[]
    selectedYears: Set<number>
}

const SORT_COLUMNS: { key: BreakdownSortKey; label: string }[] = [
    { key: "confirmedFee", label: "確定" },
    { key: "estimateFee", label: "見込" },
    { key: "feeTotal", label: "売上合計" },
    { key: "count", label: "延べ件数" },
]

function AssigneeName({ row, selectedYears }: { row: AssigneeRankingData; selectedYears: Set<number> }) {
    const filter = assigneeFilter(row)
    if (!filter) return <span>{row.name}</span>
    const params = new URLSearchParams([filter])
    appendAnalyticsStatuses(params)
    appendSelectedYears(params, selectedYears)
    return <Link href={`/?${params}`} className="text-blue-800 underline decoration-blue-300 underline-offset-4 hover:decoration-blue-800">{row.name}</Link>
}

/** 社内紹介分があるときだけ、担当分と分けて見せる */
function ReferralSplit({ rows }: { rows: RankingData[] }) {
    const totals = sumBreakdown(rows)
    if (totals.referralCount === 0) return null
    return <span className="block text-xs font-normal text-slate-600">担当 {formatCurrency(totals.assignedFee)}（{totals.assignedCount}件）・社内紹介 {formatCurrency(totals.referralFee)}（{totals.referralCount}件）</span>
}

function Share({ value, total }: { value: number; total: number }) {
    const share = sharePercent(value, total)
    return <>{share === null ? "—" : `${share.toFixed(1)}%`}</>
}

export function BreakdownTab({ departmentGroups, selectedYears }: BreakdownTabProps) {
    const [expanded, setExpanded] = useState<Set<string>>(new Set())
    const [sort, setSort] = useState<BreakdownSort>(null)

    const groups = useMemo(() => sortDepartmentGroups(departmentGroups, sort), [departmentGroups, sort])
    const overall = useMemo(() => sumBreakdown(departmentGroups.flatMap(group => group.assignees)), [departmentGroups])
    const isAllExpanded = groups.length > 0 && groups.every(group => expanded.has(group.departmentName))

    const toggleAll = () => setExpanded(isAllExpanded ? new Set() : new Set(groups.map(group => group.departmentName)))
    const toggle = (name: string) => {
        setExpanded(prev => {
            const next = new Set(prev)
            if (next.has(name)) next.delete(name)
            else next.add(name)
            return next
        })
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-2">
                <h2 className="text-lg font-semibold">部門・担当者</h2>
                <span className="font-semibold tabular-nums">合計 {formatCurrency(overall.feeTotal)}</span>
                <button
                    type="button"
                    disabled={groups.length === 0}
                    onClick={toggleAll}
                    className="ml-auto flex min-h-11 items-center gap-1 rounded-md px-3 text-sm text-blue-800 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                >
                    <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {isAllExpanded ? "担当者をすべて閉じる" : "担当者をすべて開く"}
                </button>
            </div>
            <p className="text-sm text-slate-600">担当分と社内紹介分の合計です。件数は担当と社内紹介の延べで、担当者名から対象案件を開けます。</p>
            <AnalyticsRules />
            {groups.length === 0 ? <div className="rounded-xl border bg-white p-8 text-center text-slate-600">選択年度の部門・担当者実績はありません。</div> : <>
                <div className="space-y-3 md:hidden" aria-label="部門・担当者のモバイル表示">
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                        並び順
                        <select className="h-11 rounded-lg border bg-white px-3 text-slate-900" value={sort?.key ?? ""} onChange={event => setSort(event.target.value ? { key: event.target.value as BreakdownSortKey, desc: true } : null)}>
                            <option value="">部署順</option>
                            {SORT_COLUMNS.map(col => <option key={col.key} value={col.key}>{col.label}が多い順</option>)}
                        </select>
                    </label>
                    {groups.map(group => {
                        const totals = sumBreakdown(group.assignees)
                        const isOpen = expanded.has(group.departmentName)
                        const panelId = `department-mobile-${encodeURIComponent(group.departmentName)}`
                        return <section key={group.departmentName} className="overflow-hidden rounded-xl border bg-white">
                            <button type="button" className="flex min-h-14 w-full items-center gap-3 bg-slate-50 px-4 py-3 text-left focus-visible:ring-2 focus-visible:ring-blue-600" aria-expanded={isOpen} aria-controls={panelId} onClick={() => toggle(group.departmentName)}>
                                <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden="true" />
                                <span className="min-w-0 flex-1 font-semibold">{group.departmentName}<span className="block text-xs font-normal text-slate-600">{totals.count}件・構成比 <Share value={totals.feeTotal} total={overall.feeTotal} /></span></span>
                                <span className="font-bold tabular-nums">{formatCurrency(totals.feeTotal)}</span>
                            </button>
                            <p className="border-t px-4 py-2 text-xs text-slate-600">確定 {formatCurrency(totals.confirmedFee)}・見込 {formatCurrency(totals.estimateFee)}</p>
                            <ul id={panelId} hidden={!isOpen} className="divide-y border-t">{group.assignees.map(row => <li key={row.name} className="px-4 py-3">
                                <div className="flex items-center justify-between gap-3"><span className="inline-flex min-h-11 items-center font-semibold"><AssigneeName row={row} selectedYears={selectedYears} /></span><span className="text-right font-semibold tabular-nums">{formatCurrency(row.feeTotal)}<span className="block text-xs font-normal text-slate-600">{sumBreakdown([row]).count}件</span></span></div>
                                <p className="text-xs text-slate-600">確定 {formatCurrency(row.confirmedFee ?? 0)}・見込 {formatCurrency(row.estimateFee ?? 0)}</p>
                                <ReferralSplit rows={[row]} />
                            </li>)}</ul>
                        </section>
                    })}
                </div>
                <div className="hidden overflow-x-auto rounded-lg border bg-card shadow-sm md:block" role="region" aria-label="部門・担当者の実績表" tabIndex={0}>
                    <table className="w-full min-w-[700px] text-left text-sm">
                        <caption className="sr-only">部門・担当者別の確定売上・見込売上・構成比・延べ件数</caption>
                        <colgroup>
                            <col />
                            <col className="w-[130px]" />
                            <col className="w-[130px]" />
                            <col className="w-[140px]" />
                            <col className="w-[84px]" />
                            <col className="w-[104px]" />
                        </colgroup>
                        <thead className="bg-muted text-muted-foreground">
                            <tr>
                                <th scope="col" className="px-3">部門 / 担当者</th>
                                {SORT_COLUMNS.flatMap(col => {
                                    const header = <SortHeader key={col.key} label={col.label} state={sort?.key === col.key ? sort.desc ? "desc" : "asc" : null} onClick={() => setSort(current => nextBreakdownSort(current, col.key))} />
                                    return col.key === "feeTotal" ? [header, <th key="share" scope="col" className="px-3 text-right">構成比</th>] : [header]
                                })}
                            </tr>
                        </thead>
                        {groups.map(group => (
                            <DepartmentRows
                                key={group.departmentName}
                                group={group}
                                overallFee={overall.feeTotal}
                                isOpen={expanded.has(group.departmentName)}
                                onToggle={() => toggle(group.departmentName)}
                                selectedYears={selectedYears}
                            />
                        ))}
                        <tfoot className="border-t-2 bg-muted font-semibold">
                            <tr><th scope="row" className="px-3 text-left">合計</th><NumberCells rows={departmentGroups.flatMap(group => group.assignees)} overallFee={overall.feeTotal} /></tr>
                        </tfoot>
                    </table>
                </div>
            </>}
        </div>
    )
}

function NumberCells({ rows, overallFee }: { rows: RankingData[]; overallFee: number }) {
    const totals = sumBreakdown(rows)
    return <>
        <td className="px-3 text-right">{formatCurrency(totals.confirmedFee)}</td>
        <td className="px-3 text-right">{formatCurrency(totals.estimateFee)}</td>
        <td className="px-3 text-right font-semibold">{formatCurrency(totals.feeTotal)}</td>
        <td className="px-3 text-right"><Share value={totals.feeTotal} total={overallFee} /></td>
        <td className="px-3 text-right">{totals.count}件</td>
    </>
}

function DepartmentRows({ group, overallFee, isOpen, onToggle, selectedYears }: { group: DepartmentGroup; overallFee: number; isOpen: boolean; onToggle: () => void; selectedYears: Set<number> }) {
    return (
        <tbody className="divide-y border-b">
            <tr className="bg-muted/40 font-semibold">
                <th scope="row" className="px-1 !py-0.5 text-left">
                    <button type="button" onClick={onToggle} aria-expanded={isOpen} className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600">
                        <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`} aria-hidden="true" />
                        <span>{group.departmentName}<span className="ml-2 text-xs font-normal text-slate-600">{group.assignees.length}名</span>{isOpen && <ReferralSplit rows={group.assignees} />}</span>
                    </button>
                </th>
                <NumberCells rows={group.assignees} overallFee={overallFee} />
            </tr>
            {isOpen && group.assignees.map(row => (
                <tr key={row.name}>
                    <th scope="row" className="pl-9 pr-3 text-left font-medium"><AssigneeName row={row} selectedYears={selectedYears} /><ReferralSplit rows={[row]} /></th>
                    <NumberCells rows={[row]} overallFee={overallFee} />
                </tr>
            ))}
        </tbody>
    )
}
