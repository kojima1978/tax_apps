import { AnalyticsRules } from "./AnalyticsRules"
import { formatCurrency, formatSignedCurrency, fiscalYearWareki } from "@/lib/analytics-utils"
import type { AnnualData } from "@/lib/analytics-utils"
import Link from "next/link"
import { ArrowUpRight, CircleDollarSign, CheckCircle2, Clock3 } from "lucide-react"
import { ANALYTICS_CONFIRMED_STATUSES, ANALYTICS_ESTIMATE_STATUSES, ANALYTICS_STATUS_CSV } from "@/types/constants"
import { appendSelectedYears } from "./drilldown-utils"
import { AnnualComparison } from "./AnnualComparison"
import { annualTotal, findPreviousYear, pickComparisonRows } from "./analytics-rows"

type StatusTableConfig = {
    title: string
    columns: { label: string; highlight?: boolean }[]
    getValues: (d: AnnualData) => number[]
}

const STATUS_TABLES: StatusTableConfig[] = [
    {
        title: "年度別 受託状況内訳",
        columns: [{ label: "受託", highlight: true }, { label: "見送り" }, { label: "見積" }],
        getValues: (d) => [d.acceptanceCounts.accepted, d.acceptanceCounts.rejected, d.acceptanceCounts.undecided],
    },
    {
        title: "年度別 ステータス内訳",
        columns: [{ label: "未着手" }, { label: "進行中" }, { label: "申告済以降", highlight: true }],
        getValues: (d) => [d.statusCounts.notStarted, d.statusCounts.ongoing, d.statusCounts.completed],
    },
]

const SUMMARY_CARDS = [
    { title: "売上の見通し", detail: "確定＋見込", cardClass: "bg-blue-700 text-white", valueClass: "text-2xl font-bold text-white lg:text-3xl", icon: CircleDollarSign, statuses: ANALYTICS_STATUS_CSV },
    { title: "確定売上", detail: "請求済・入金済", cardClass: "border-l-4 border-l-teal-600 bg-white", valueClass: "text-2xl font-bold text-teal-800 lg:text-3xl", icon: CheckCircle2, statuses: ANALYTICS_CONFIRMED_STATUSES.join(",") },
    { title: "見込売上", detail: "受託〜申告済", cardClass: "border-l-4 border-l-amber-500 bg-white", valueClass: "text-2xl font-bold text-amber-900 lg:text-3xl", icon: Clock3, statuses: ANALYTICS_ESTIMATE_STATUSES.join(",") },
] as const

interface SummaryTotals {
    grandTotalNet: number; grandTotalGross: number; grandCount: number
    salesTotalNet: number; salesTotalGross: number; salesCount: number; salesMissing: number
    estimateTotalNet: number; estimateTotalGross: number; estimateCount: number; estimateMissing: number
    grandReferralInternal: number; grandReferralExternal: number
    salesReferralInternal: number; salesReferralExternal: number
    estimateReferralInternal: number; estimateReferralExternal: number
}

interface OverviewTabProps {
    summaryTotals: SummaryTotals
    /** 選択に関係なく全年度分 */
    allYears: AnnualData[]
    yearLabel: string
    selectedYears: Set<number>
}

export function OverviewTab({ summaryTotals, allYears, yearLabel, selectedYears }: OverviewTabProps) {
    const s = summaryTotals
    const rows = pickComparisonRows(allYears, selectedYears)
    const previous = selectedYears.size === 1 ? findPreviousYear(allYears, [...selectedYears][0]) : undefined

    const cardData: { net: number; count: number; missing: number; gross: number; referralFee: number; refInternal: number; refExternal: number }[] = [
        { net: s.grandTotalNet, count: s.grandCount, missing: 0, gross: s.grandTotalGross, referralFee: s.grandTotalGross - s.grandTotalNet, refInternal: s.grandReferralInternal, refExternal: s.grandReferralExternal },
        { net: s.salesTotalNet, count: s.salesCount, missing: s.salesMissing, gross: s.salesTotalGross, referralFee: s.salesTotalGross - s.salesTotalNet, refInternal: s.salesReferralInternal, refExternal: s.salesReferralExternal },
        { net: s.estimateTotalNet, count: s.estimateCount, missing: s.estimateMissing, gross: s.estimateTotalGross, referralFee: s.estimateTotalGross - s.estimateTotalNet, refInternal: s.estimateReferralInternal, refExternal: s.estimateReferralExternal },
    ]

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{yearLabel}の売上サマリー</h2><span className="text-xs text-slate-600">税抜・社外紹介手数料控除後</span></div>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {SUMMARY_CARDS.map((card, i) => {
                    const params = new URLSearchParams({ status: card.statuses, hideClosed: "false" })
                    appendSelectedYears(params, selectedYears)
                    const missingParams = new URLSearchParams(params)
                    missingParams.set("attention", "amountMissing")
                    return (
                    <div key={card.detail} className={`flex min-w-0 flex-col rounded-xl border p-4 ${card.cardClass}`}>
                        <div className={`mb-3 flex items-start justify-between gap-2 ${i === 0 ? "text-white" : "text-slate-600"}`}>
                            <div><span className="block text-sm font-semibold">{card.title}</span><span className={`mt-1 block text-xs ${i === 0 ? "text-blue-100" : "text-slate-600"}`}>{card.detail}</span></div>
                            <card.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                            <div className={`${card.valueClass} break-all tabular-nums`}>{formatCurrency(cardData[i].net)}</div>
                            <div className={`text-sm ${i === 0 ? "text-blue-100" : "text-slate-600"}`}>{cardData[i].count} 件</div>
                        </div>
                        {/* 確定・見込の差は出さない。請求が進むほど見込から確定へ移るので、増減が良し悪しにならない */}
                        {i === 0 && previous && <p className="mt-1 text-xs tabular-nums text-blue-100">{previous.year}年度との差 {formatSignedCurrency(cardData[i].net - annualTotal(previous))}</p>}
                        {cardData[i].missing > 0 && <Link href={`/?${missingParams}`} className="inline-flex min-h-11 items-center gap-1 self-start rounded-md text-sm font-medium text-amber-900 underline decoration-amber-400 underline-offset-4 hover:decoration-amber-900 focus-visible:ring-2 focus-visible:ring-blue-600">金額未入力 {cardData[i].missing}件（0円で集計）</Link>}
                        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                        <details className={`text-xs ${i === 0 ? "text-blue-100" : "text-slate-600"}`}>
                            <summary className="min-h-11 w-fit cursor-pointer py-3">計算内訳</summary>
                            <div className="space-y-1 pt-2">
                                <p>{i === 2 ? "見積総額" : i === 0 ? "報酬・見積総額" : "報酬総額"}：{formatCurrency(cardData[i].gross)}</p>
                                <p>社外紹介手数料：−{formatCurrency(cardData[i].refExternal)}</p>
                            </div>
                        </details>
                        <Link href={`/?${params}`} className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-offset-2 ${i === 0 ? "text-white hover:bg-blue-600 focus-visible:ring-white" : "text-blue-800 hover:bg-blue-50 focus-visible:ring-blue-600"}`}>対象案件を見る<ArrowUpRight className="h-4 w-4" /></Link>
                        </div>
                    </div>
                )})}
            </div>
            <AnnualComparison allYears={allYears} selectedYears={selectedYears} />

            {/* 年度別の内訳。比較の表と同じ年度を同じ順に並べる */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {STATUS_TABLES.map((table) => (
                    <div key={table.title} className="bg-card rounded-lg border overflow-hidden">
                        <div className="p-3 bg-muted border-b text-sm font-medium text-muted-foreground">{table.title}</div>
                        <table className="w-full text-center text-xs">
                            <thead className="text-muted-foreground border-b bg-card">
                                <tr>
                                    <th className="p-2">年度</th>
                                    {table.columns.map((col) => (
                                        <th key={col.label} className={`p-2 ${col.highlight ? "text-foreground font-bold" : "text-muted-foreground"}`}>{col.label}</th>
                                    ))}
                                    <th className="p-2">合計</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rows.map(d => {
                                    const values = table.getValues(d)
                                    return (
                                        <tr key={d.year} className={selectedYears.size === 1 && selectedYears.has(d.year) ? "bg-blue-50" : ""}>
                                            <td className="p-2 font-medium">{d.year}年度<span className="text-muted-foreground text-xs ml-1">({fiscalYearWareki(d.year)})</span></td>
                                            {values.map((v, i) => <td key={i} className="p-2">{v}</td>)}
                                            <td className="p-2 font-bold">{values.reduce((a, b) => a + b, 0)}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                ))}
            </div>
            <AnalyticsRules />
        </div>
    )
}
