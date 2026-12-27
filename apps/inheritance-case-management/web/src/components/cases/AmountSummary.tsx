import type { CaseListItem } from "@/types/shared"
import { formatCurrency } from "@/lib/analytics-utils"
import { calcGrossAmount } from "@/lib/case-amount-utils"

/** 一覧の「売上」。確定と見込をいつも並べ、無いほうは「未入力」と出す。売上として見る額（確定、無ければ見込）を濃くする。幅を決めて見出しと金額を近づけ、金額の右端は案件どうしでもそろえる */
export function AmountSummary({ caseData }: { caseData: CaseListItem }) {
    const confirmed = calcGrossAmount(caseData, "fee")
    const estimate = calcGrossAmount(caseData, "estimate")
    const rows = [
        { label: "確定", amount: confirmed, isMain: confirmed > 0 },
        { label: "見込", amount: estimate, isMain: confirmed <= 0 && estimate > 0 },
    ]
    return (
        <dl className="max-w-[6.75rem] space-y-0.5 text-xs leading-tight tabular-nums">
            {rows.map(({ label, amount, isMain }) => (
                <div key={label} className={`flex items-baseline justify-between gap-1 whitespace-nowrap ${isMain ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                    <dt>{label}</dt>
                    <dd>{amount > 0 ? formatCurrency(amount) : "未入力"}</dd>
                </div>
            ))}
        </dl>
    )
}
