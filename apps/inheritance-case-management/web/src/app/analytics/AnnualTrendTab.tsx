"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { formatCurrency, formatSignedCount, formatSignedCurrency, LABEL_UNSET } from "@/lib/analytics-utils"
import type { RollingAnnualPoint } from "@/lib/analytics-utils"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { RulesDisclosure } from "./AnalyticsRules"
import { ALL_DEPARTMENTS_VALUE, getCurrentMonth } from "./analytics-view-state"
import { formatMan, pickMonthTicks, shiftMonth, shortMonth } from "./trend-utils"

interface AnnualTrendTabProps {
    data: RollingAnnualPoint[]
    /** 請求済・未入金。基準月に関係なく、いまの分 */
    unpaid: { fee: number; count: number }
    baseMonth: string
    onBaseMonthChange: (value: string) => void
    departmentOptions: string[]
    selectedDepartment: string
    onDepartmentChange: (value: string) => void
}

const CHART_DEFS = [
    { name: "売上", annualKey: "feeTotal", monthlyKey: "monthlyFee", stroke: "#1d4ed8", yAxisFormatter: formatMan, yAxisWidth: 60 },
    { name: "件数", annualKey: "count", monthlyKey: "monthlyCount", stroke: "#0f766e", yAxisFormatter: String, yAxisWidth: 36 },
] as const

/** 部門は担当者の所属で絞り込む。「未設定」は一覧に同じ条件が無いので付けない */
function buildMonthHref(point: RollingAnnualPoint, department: string | null): string {
    const params = new URLSearchParams({
        status: "入金済",
        paidFrom: point.monthStart,
        paidTo: point.monthEnd,
        fiscalYear: "all",
    })
    if (department) params.set("department", department)
    return `/?${params.toString()}`
}

function buildUnpaidHref(department: string | null): string {
    const params = new URLSearchParams({ status: "請求済", fiscalYear: "all" })
    if (department) params.set("department", department)
    return `/?${params}`
}

const NO_PAYMENT = <span className="text-slate-400">—</span>

export function AnnualTrendTab({
    data,
    unpaid,
    baseMonth,
    onBaseMonthChange,
    departmentOptions,
    selectedDepartment,
    onDepartmentChange,
}: AnnualTrendTabProps) {

    const [chartMode, setChartMode] = useState<"annual" | "monthly">("annual")
    const modeLabel = chartMode === "annual" ? "直近12か月累計" : "月間実績"
    const ticks = pickMonthTicks(data.map(point => point.label))
    const isAllDepartments = selectedDepartment === ALL_DEPARTMENTS_VALUE
    const linkDepartment = isAllDepartments || selectedDepartment === LABEL_UNSET ? null : selectedDepartment
    const currentMonth = getCurrentMonth()
    const newestFirst = [...data].reverse()
    const latest = data.at(-1)
    const previous = data.at(-2)
    const yearAgo = data.at(-13)
    // 前年の12か月に1件も無いときは、差を出しても当期の金額がそのまま並ぶだけになる
    const yearAgoDetail = (diff: (from: RollingAnnualPoint) => string) => yearAgo && yearAgo.count > 0 ? `前年同月差 ${diff(yearAgo)}` : "前年同月は実績なし"

    return (
        <div className="space-y-4">
            <div className="space-y-3">
                <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-end sm:justify-between">
                    <h2 className="text-lg font-semibold">年計表（移動年計）</h2>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                        <label className="grid gap-1 text-xs font-medium text-muted-foreground" htmlFor="annual-department">
                            部門
                            <select
                                id="annual-department"
                                value={selectedDepartment}
                                onChange={event => onDepartmentChange(event.target.value)}
                                className="h-11 rounded-md border bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <option value={ALL_DEPARTMENTS_VALUE}>全部門</option>
                                {departmentOptions.map(name => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                        </label>
                        <div className="flex items-end gap-1.5">
                            <button
                                type="button"
                                onClick={() => onBaseMonthChange(shiftMonth(baseMonth, -1))}
                                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border bg-background transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label="基準月を1か月戻す"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-muted-foreground" htmlFor="annual-base-month">
                                基準月
                                <span className="relative">
                                    <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2" />
                                    <input
                                        id="annual-base-month"
                                        type="month"
                                        value={baseMonth}
                                        max={currentMonth}
                                        onChange={event => onBaseMonthChange(event.target.value)}
                                        className="h-11 w-full min-w-0 rounded-md border bg-background pl-8 pr-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    />
                                </span>
                            </label>
                            <button
                                type="button"
                                onClick={() => onBaseMonthChange(shiftMonth(baseMonth, 1))}
                                disabled={baseMonth >= currentMonth}
                                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border bg-background transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                                aria-label="基準月を1か月進める"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => onBaseMonthChange(currentMonth)}
                                disabled={baseMonth === currentMonth}
                                className="h-11 shrink-0 cursor-pointer rounded-md border bg-background px-2.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                当月
                            </button>
                        </div>
                    </div>
                </div>

                {latest && <section aria-label="基準月の実績サマリー" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {[
                        { label: "直近12か月の売上", value: formatCurrency(latest.feeTotal), detail: yearAgoDetail(from => formatSignedCurrency(latest.feeTotal - from.feeTotal)), primary: true },
                        { label: "直近12か月の件数", value: `${latest.count}件`, detail: yearAgoDetail(from => formatSignedCount(latest.count - from.count)) },
                        { label: `${latest.label}の売上`, value: formatCurrency(latest.monthlyFee), detail: previous ? `前月差 ${formatSignedCurrency(latest.monthlyFee - previous.monthlyFee)}` : "" },
                        { label: `${latest.label}の件数`, value: `${latest.monthlyCount}件`, detail: previous ? `前月差 ${formatSignedCount(latest.monthlyCount - previous.monthlyCount)}` : "" },
                    ].map(item => <div key={item.label} className={`min-w-0 rounded-xl border p-3 sm:p-4 ${item.primary ? "bg-blue-700 text-white" : "bg-white"}`}><h3 className="text-sm font-medium">{item.label}</h3><p className="mt-2 break-all text-lg font-bold sm:text-2xl tabular-nums">{item.value}</p><p className={`mt-2 text-xs ${item.primary ? "text-blue-100" : "text-slate-600"}`}>{item.detail}</p></div>)}
                </section>}

                {unpaid.count > 0 && <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl border bg-white px-3 py-1 sm:px-4">
                    <p className="py-1"><span className="font-semibold">請求済・未入金 <span className="tabular-nums">{unpaid.count}件　{formatCurrency(unpaid.fee)}</span></span><span className="block text-xs text-slate-600">いま入金を待っている分です。入金日が無いので、この画面の売上・件数には入っていません。</span></p>
                    <Link href={buildUnpaidHref(linkDepartment)} className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-blue-800 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600 sm:px-2">{isAllDepartments ? "対象案件を見る" : linkDepartment ? "担当者がこの部門の案件を見る" : "全部門の対象案件を見る"}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
                </div>}

                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="グラフの集計単位">
                    {([['annual', '直近12か月累計'], ['monthly', '月間実績']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={chartMode === value} onClick={() => setChartMode(value)} className={`min-h-11 rounded-lg px-3 text-sm ${chartMode === value ? "bg-blue-50 text-blue-800 ring-1 ring-blue-200" : "bg-white"}`}>{label}</button>)}
                </div>
                <div className="grid gap-4 xl:grid-cols-2">
                {CHART_DEFS.map((chart) => (
                    <div key={chart.name} className="min-w-0 space-y-2">
                        <h3 className="text-base font-semibold">{modeLabel}の{chart.name}</h3>
                        <div className="bg-card rounded-lg border p-2 sm:p-4">
                            <ResponsiveContainer width="100%" height={240}>
                                <LineChart data={data} margin={{ top: 10, right: 24, left: 0, bottom: 5 }} accessibilityLayer>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                    <XAxis dataKey="label" tick={{ fontSize: 12 }} ticks={ticks} interval={0} tickFormatter={shortMonth} />
                                    <YAxis
                                        tickFormatter={chart.yAxisFormatter}
                                        tick={{ fontSize: 12 }}
                                        allowDecimals={false}
                                        width={chart.yAxisWidth}
                                    />
                                    <Tooltip
                                        formatter={(value: number) => [chart.name === "売上" ? formatCurrency(value) : `${value}件`, `${modeLabel}の${chart.name}`]}
                                        labelFormatter={(label) => chartMode === "annual" ? `${label} までの12か月` : label}
                                    />
                                    <Line
                                        type="linear"
                                        dataKey={chartMode === "annual" ? chart.annualKey : chart.monthlyKey}
                                        name={`${modeLabel}の${chart.name}`}
                                        stroke={chart.stroke}
                                        strokeWidth={2.5}
                                        isAnimationActive={false}
                                        dot={{ r: 3 }}
                                        activeDot={{ r: 5 }}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                ))}
                </div>
                <section className="space-y-2" aria-labelledby="annual-monthly-list-heading">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <h3 id="annual-monthly-list-heading" className="text-lg font-medium">基準月から過去24か月</h3>
                        <span className="text-xs text-muted-foreground">{isAllDepartments ? "月を選ぶと対象案件を開きます。" : linkDepartment ? "月を選ぶと、担当者がこの部門の案件を開きます（社内紹介分は含みません）。" : "月を選ぶと、全部門の案件を開きます。"}</span>
                    </div>
                    <p className="text-xs text-slate-600 md:hidden">表は横にスクロールできます。数値の単位は円・件です。</p>
                    <div className="overflow-x-auto rounded-lg border bg-card" role="region" aria-label="月別実績表・横スクロール可能" tabIndex={0}>
                        <table className="min-w-[640px] w-full table-fixed text-left text-sm">
                            <caption className="sr-only">基準月までの24か月の月間実績と直近12か月累計</caption>
                            <colgroup>
                                <col className="w-[16%]" />
                                <col className="w-[23%]" />
                                <col className="w-[15%]" />
                                <col className="w-[28%]" />
                                <col className="w-[18%]" />
                            </colgroup>
                            <thead className="bg-muted text-muted-foreground">
                                <tr>
                                    <th className="px-2 py-2 font-medium">月</th>
                                    <th className="px-2 py-2 text-right font-medium">月間売上</th>
                                    <th className="px-2 py-2 text-right font-medium">月間件数</th>
                                    <th className="px-2 py-2 text-right font-medium">直近12か月売上</th>
                                    <th className="px-2 py-2 text-right font-medium">直近12か月件数</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {newestFirst.map(point => (
                                    <tr key={point.monthStart} className="transition-colors hover:bg-muted/40">
                                        <td className="px-2 py-2 font-medium">
                                            <Link
                                                href={buildMonthHref(point, linkDepartment)}
                                                className="text-blue-800 underline decoration-blue-300 underline-offset-4 hover:decoration-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                {point.label}
                                            </Link>
                                        </td>
                                        <td className="px-2 py-2 text-right font-semibold tabular-nums">{point.monthlyCount === 0 ? NO_PAYMENT : formatCurrency(point.monthlyFee)}</td>
                                        <td className="px-2 py-2 text-right font-semibold tabular-nums">{point.monthlyCount === 0 ? NO_PAYMENT : `${point.monthlyCount}件`}</td>
                                        <td className="px-2 py-2 text-right tabular-nums">{formatCurrency(point.feeTotal)}</td>
                                        <td className="px-2 py-2 text-right tabular-nums">{point.count}件</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                <RulesDisclosure>
                    <li>対象：入金済で入金日が入力されている案件。入金日の月に計上します。</li>
                    <li>金額：確定報酬額から社外紹介手数料を控除した金額です（税抜）。</li>
                    <li>部門を選んだとき：社内紹介分は紹介した側の部門に付け、件数は担当と社内紹介の延べです。</li>
                    <li>直近12か月累計：各月を含む過去12か月の合計です。月間の「—」は入金の無い月です。</li>
                    <li>請求済・未入金：基準月に関係なく、いま請求済の案件すべてです。</li>
                </RulesDisclosure>
            </div>
        </div>
    )
}
