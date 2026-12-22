import { RankingTable } from "./RankingTable"
import { AnalyticsRules } from "./AnalyticsRules"
import { formatCurrency, LABEL_NONE, type CompanyRankingData } from "@/lib/analytics-utils"
import { appendAnalyticsStatuses, appendSelectedYears } from "./drilldown-utils"

interface ReferrerTabProps {
    companyRanking: CompanyRankingData[]
    companySort: { col: string; desc: boolean }
    onCompanySort: (col: string) => void
    selectedYears: Set<number>
}

function buildCompanyHref(companyName: string, selectedYears: Set<number>): string {
    const params = new URLSearchParams()
    if (companyName === LABEL_NONE) {
        params.set("noReferrer", "true")
    } else {
        params.set("referrerCompany", companyName)
    }
    appendAnalyticsStatuses(params)
    appendSelectedYears(params, selectedYears)
    return `/?${params.toString()}`
}

export function ReferrerTab({ companyRanking, companySort, onCompanySort, selectedYears }: ReferrerTabProps) {
    const referred = companyRanking.filter(row => row.name !== LABEL_NONE)
    const feeTotal = referred.reduce((sum, row) => sum + row.feeTotal, 0)
    const countTotal = referred.reduce((sum, row) => sum + row.count, 0)

    return (
        <div className="space-y-3">
            <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b pb-2">
                <h2 className="text-lg font-semibold">外部紹介者</h2>
                <span className="font-semibold tabular-nums">紹介料合計 {formatCurrency(feeTotal)}</span>
                <span className="tabular-nums text-slate-600">紹介のあった案件 {countTotal}件</span>
            </div>
            <p className="text-sm text-slate-600">会社名から対象案件を開けます。支店の内訳は左の矢印で開きます。</p>
            <AnalyticsRules referral />
            <RankingTable
                data={companyRanking}
                onSort={onCompanySort}
                sortState={companySort}
                buildHref={(name) => buildCompanyHref(name, selectedYears)}
            />
        </div>
    )
}
