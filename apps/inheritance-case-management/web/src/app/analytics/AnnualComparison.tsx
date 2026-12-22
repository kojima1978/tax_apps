"use client"

import { useState } from "react"
import Link from "next/link"
import { formatCurrency, formatSignedCurrency, fiscalYearWareki, type AnnualData } from "@/lib/analytics-utils"
import { ANALYTICS_STATUS_CSV } from "@/types/constants"
import { annualTotal, findPreviousYear, pickComparisonRows } from "./analytics-rows"

function yearHref(year: number): string {
    return `/?${new URLSearchParams({ fiscalYear: String(year), status: ANALYTICS_STATUS_CSV, hideClosed: "false" })}`
}

const TABLE_HEADERS = ["売上（確定＋見込）", "前年度差", "確定", "見込", "件数", "平均単価"] as const

export function AnnualComparison({ allYears, selectedYears }: { allYears: AnnualData[]; selectedYears: Set<number> }) {
    const [metric, setMetric] = useState<"sales" | "count">("sales")
    const rows = pickComparisonRows(allYears, selectedYears)
    const showsContext = selectedYears.size === 1 && rows.length > 1
    const max = Math.max(1, ...rows.map(row => metric === "sales" ? Math.max(0, row.feeTotal) + Math.max(0, row.estimateTotal) : row.count))
    const rowTone = (year: number) => showsContext && selectedYears.has(year) ? "bg-blue-50" : ""

    return <section aria-labelledby="annual-comparison-heading" className="min-w-0 rounded-xl border bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div><h2 id="annual-comparison-heading" className="text-base font-semibold">年度別の比較</h2><p className="mt-1 text-xs text-slate-600">{showsContext ? "選んだ年度と、それより前の年度を並べています。" : ""}年度を選ぶと対象案件を開きます。</p></div>
            <div role="group" aria-label="年度比較の指標" className="flex rounded-lg bg-slate-100 p-1">{(["sales", "count"] as const).map(value => <button type="button" key={value} aria-pressed={metric === value} className={`min-h-11 rounded-md px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-blue-600 ${metric === value ? "bg-white text-blue-800 shadow-sm" : "text-slate-600"}`} onClick={() => setMetric(value)}>{value === "sales" ? "売上" : "件数"}</button>)}</div>
        </div>
        {rows.length === 0 ? <p className="py-6 text-center text-sm text-slate-600">対象年度の案件がありません。年度を変更して確認してください。</p> : <>
            {metric === "sales" && <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600"><span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-teal-600" />確定</span><span className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-amber-400" />見込</span></div>}
            <ul className="space-y-1">{rows.map(row => <li key={row.year} className={`grid grid-cols-[5.5rem_minmax(0,1fr)_7.5rem] items-center gap-2 rounded-md px-1 ${rowTone(row.year)}`}>
                <Link className="inline-flex min-h-11 items-center rounded font-semibold text-blue-800 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-blue-600" href={yearHref(row.year)}>{row.year}年度</Link>
                <div className="flex h-5 overflow-hidden rounded bg-slate-100" aria-hidden="true">
                    {metric === "sales" ? <><span className="bg-teal-600" style={{ width: `${Math.max(0, row.feeTotal) / max * 100}%` }} /><span className="bg-amber-400" style={{ width: `${Math.max(0, row.estimateTotal) / max * 100}%` }} /></> : <span className="bg-blue-600" style={{ width: `${row.count / max * 100}%` }} />}
                </div>
                <span className="text-right font-semibold tabular-nums">{metric === "sales" ? formatCurrency(annualTotal(row)) : `${row.count}件`}</span>
            </li>)}</ul>
            <div className="mt-4 overflow-x-auto rounded-lg border" role="region" aria-label="年度別の業績表" tabIndex={0}>
                <table className="w-full min-w-[760px] text-sm">
                    <caption className="sr-only">年度別の売上・前年度差・件数・平均単価</caption>
                    <thead className="bg-muted text-muted-foreground">
                        <tr>
                            <th scope="col" className="px-3 text-left font-medium">年度</th>
                            {TABLE_HEADERS.map(label => <th key={label} scope="col" className="whitespace-nowrap px-3 text-right font-medium">{label}</th>)}
                        </tr>
                    </thead>
                    <tbody className="divide-y">{rows.map(row => {
                        const previous = findPreviousYear(allYears, row.year)
                        return <tr key={row.year} className={rowTone(row.year)}>
                            <th scope="row" className="whitespace-nowrap px-3 text-left font-medium">{row.year}年度<span className="ml-1 text-xs font-normal text-muted-foreground">({fiscalYearWareki(row.year)})</span></th>
                            <td className="px-3 text-right font-bold">{formatCurrency(annualTotal(row))}</td>
                            <td className="px-3 text-right">{previous ? formatSignedCurrency(annualTotal(row) - annualTotal(previous)) : "—"}</td>
                            <td className="px-3 text-right">{formatCurrency(row.feeTotal)}</td>
                            <td className="px-3 text-right">{formatCurrency(row.estimateTotal)}</td>
                            <td className="px-3 text-right">{row.count}件</td>
                            <td className="px-3 text-right">{row.count > 0 ? formatCurrency(annualTotal(row) / row.count) : "—"}</td>
                        </tr>
                    })}</tbody>
                </table>
            </div>
        </>}
    </section>
}
