"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { formatCurrency, LABEL_NONE, type CompanyRankingData } from "@/lib/analytics-utils"
import { SortHeader } from "./SortHeader"

const SORT_LABELS = { feeTotal: "紹介料合計", count: "件数" } as const
type SortKey = keyof typeof SORT_LABELS

interface RankingTableProps {
    data: CompanyRankingData[]
    onSort: (col: string) => void
    sortState: { col: string; desc: boolean }
    buildHref: (name: string) => string
}

/** 「なし」だけだと会社名に見えるので、紹介者の無い案件だと分かる名前で出す */
function companyLabel(name: string): string {
    return name === LABEL_NONE ? "紹介者なし" : name
}

export function RankingTable({ data, onSort, sortState, buildHref }: RankingTableProps) {
    const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())

    const toggle = (name: string) => {
        setExpandedRows(current => {
            const next = new Set(current)
            if (next.has(name)) next.delete(name)
            else next.add(name)
            return next
        })
    }

    const renderSort = (key: SortKey) => <SortHeader label={SORT_LABELS[key]} state={sortState.col === key ? sortState.desc ? "desc" : "asc" : null} onClick={() => onSort(key)} />
    const renderName = (name: string) => <Link href={buildHref(name)} className="text-blue-800 underline decoration-blue-300 underline-offset-4 hover:decoration-blue-800">{companyLabel(name)}</Link>

    if (data.length === 0) return <p className="rounded-xl border bg-white p-8 text-center text-slate-600">選択年度の紹介者実績はありません。</p>

    return (
        <>
        <div className="space-y-3 md:hidden" aria-label="紹介者実績のモバイル表示">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="紹介者の並べ替え"><span className="text-sm text-slate-600">並べ替え</span>{(Object.keys(SORT_LABELS) as SortKey[]).map(key => <button key={key} type="button" aria-pressed={sortState.col === key} className={`min-h-11 rounded-lg border px-3 text-sm text-blue-800 focus-visible:ring-2 focus-visible:ring-blue-600 ${sortState.col === key ? "border-blue-300 bg-blue-50" : "bg-white"}`} onClick={() => onSort(key)}>{SORT_LABELS[key]}{sortState.col === key ? sortState.desc ? " ↓" : " ↑" : ""}</button>)}</div>
            {data.map(row => <article key={row.name} className="rounded-xl border bg-white p-4">
                <div className="flex items-center justify-between gap-3"><h3 className="flex min-h-11 items-center text-base font-semibold">{renderName(row.name)}</h3><p className="text-right font-bold tabular-nums">{formatCurrency(row.feeTotal)}<span className="block text-xs font-normal text-slate-600">{row.count}件</span></p></div>
                <p className="text-xs text-slate-600">確定 {formatCurrency(row.confirmedFee ?? 0)}・見込 {formatCurrency(row.estimateFee ?? 0)}</p>
                {row.departments.length > 0 && <details className="mt-1 text-sm"><summary className="min-h-11 cursor-pointer py-3 text-blue-800">支店の内訳（{row.departments.length}支店）</summary><ul className="divide-y">{row.departments.map(dept => <li key={dept.name} className="flex flex-wrap justify-between gap-2 py-3"><span>{dept.name}</span><span className="tabular-nums">{formatCurrency(dept.feeTotal)} / {dept.count}件</span></li>)}</ul></details>}
            </article>)}
        </div>
        <div className="hidden overflow-x-auto rounded-lg border bg-card shadow-sm md:block" role="region" aria-label="紹介者別実績表" tabIndex={0}>
            <table className="w-full min-w-[680px] text-left text-sm">
                <caption className="sr-only">紹介会社別の紹介料（確定・見込・合計）と件数</caption>
                <colgroup>
                    <col />
                    <col className="w-[140px]" />
                    <col className="w-[140px]" />
                    <col className="w-[150px]" />
                    <col className="w-[100px]" />
                </colgroup>
                <thead className="bg-muted text-muted-foreground">
                    <tr>
                        <th scope="col" className="px-3">会社名</th>
                        <th scope="col" className="px-3 text-right">確定</th>
                        <th scope="col" className="px-3 text-right">見込</th>
                        {renderSort("feeTotal")}
                        {renderSort("count")}
                    </tr>
                </thead>
                <tbody className="divide-y">
                    {data.map(row => {
                        const isExpanded = expandedRows.has(row.name)
                        return <Fragment key={row.name}>
                            <tr>
                                <th scope="row" className="px-1 !py-0.5 text-left font-semibold">
                                    <div className="flex min-h-11 items-center gap-1">
                                        {row.departments.length > 0 ? (
                                            <button
                                                type="button"
                                                className="inline-flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600"
                                                aria-label={`${row.name}の支店を${isExpanded ? "閉じる" : "表示"}`}
                                                aria-expanded={isExpanded}
                                                onClick={() => toggle(row.name)}
                                            >
                                                <ChevronRight className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-90" : ""}`} aria-hidden="true" />
                                            </button>
                                        ) : <span className="w-9 shrink-0" aria-hidden="true" />}
                                        {renderName(row.name)}
                                    </div>
                                </th>
                                <td className="px-3 text-right">{formatCurrency(row.confirmedFee ?? 0)}</td>
                                <td className="px-3 text-right">{formatCurrency(row.estimateFee ?? 0)}</td>
                                <td className="px-3 text-right font-semibold">{formatCurrency(row.feeTotal)}</td>
                                <td className="px-3 text-right">{row.count}件</td>
                            </tr>
                            {isExpanded && row.departments.map(dept => (
                                <tr key={dept.name} className="bg-muted/30">
                                    <th scope="row" className="pl-14 pr-3 text-left font-normal">{dept.name}</th>
                                    <td className="px-3 text-right">{formatCurrency(dept.confirmedFee ?? 0)}</td>
                                    <td className="px-3 text-right">{formatCurrency(dept.estimateFee ?? 0)}</td>
                                    <td className="px-3 text-right">{formatCurrency(dept.feeTotal)}</td>
                                    <td className="px-3 text-right">{dept.count}件</td>
                                </tr>
                            ))}
                        </Fragment>
                    })}
                </tbody>
            </table>
        </div>
        </>
    )
}
