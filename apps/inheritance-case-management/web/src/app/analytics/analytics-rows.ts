import { LABEL_UNSET, pinBottomCompare, type AnnualData, type RankingData } from "@/lib/analytics-utils"

export type AssigneeRankingData = RankingData & { assigneeId: number }

export type DepartmentGroup = {
    departmentName: string
    assignees: AssigneeRankingData[]
}

export type BreakdownTotals = Record<
    "feeTotal" | "count" | "confirmedFee" | "estimateFee" | "assignedFee" | "assignedCount" | "referralFee" | "referralCount",
    number
>

/** 1人分の行、または部門の合計。件数は担当と社内紹介の延べ件数 */
export function sumBreakdown(rows: RankingData[]): BreakdownTotals {
    const totals: BreakdownTotals = { feeTotal: 0, count: 0, confirmedFee: 0, estimateFee: 0, assignedFee: 0, assignedCount: 0, referralFee: 0, referralCount: 0 }
    for (const row of rows) {
        totals.feeTotal += row.feeTotal
        totals.count += row.count + (row.referralCount ?? 0)
        totals.confirmedFee += row.confirmedFee ?? 0
        totals.estimateFee += row.estimateFee ?? 0
        totals.assignedFee += row.assignedFee ?? 0
        totals.assignedCount += row.assignedCount ?? 0
        totals.referralFee += row.referralFee ?? 0
        totals.referralCount += row.referralCount ?? 0
    }
    return totals
}

export type BreakdownSortKey = "confirmedFee" | "estimateFee" | "feeTotal" | "count"
/** null は部署の表示順・担当者の登録順 */
export type BreakdownSort = { key: BreakdownSortKey; desc: boolean } | null

/** 見出しを押すたびに、多い順 → 少ない順 → 部署順 */
export function nextBreakdownSort(current: BreakdownSort, key: BreakdownSortKey): BreakdownSort {
    if (current?.key !== key) return { key, desc: true }
    return current.desc ? { key, desc: false } : null
}

/** 部門どうしと、部門の中の担当者を同じ項目で並べる。「未設定」は常に末尾 */
export function sortDepartmentGroups(groups: DepartmentGroup[], sort: BreakdownSort): DepartmentGroup[] {
    if (!sort) return groups
    const compare = (aName: string, a: RankingData[], bName: string, b: RankingData[]) =>
        pinBottomCompare(aName, bName) || (sumBreakdown(a)[sort.key] - sumBreakdown(b)[sort.key]) * (sort.desc ? -1 : 1)
    return groups
        .map(group => ({ ...group, assignees: group.assignees.toSorted((a, b) => compare(a.name, [a], b.name, [b])) }))
        .toSorted((a, b) => compare(a.departmentName, a.assignees, b.departmentName, b.assignees))
}

/** 構成比（％）。合計が0以下のときは出せない */
export function sharePercent(value: number, total: number): number | null {
    return total > 0 ? value / total * 100 : null
}

/** 担当者の案件一覧を開ける条件。台帳に無い名前は絞り込めないので null */
export function assigneeFilter(row: { name: string; assigneeId: number }): [key: string, value: string] | null {
    if (row.assigneeId !== Number.MAX_SAFE_INTEGER) return ["staffId", String(row.assigneeId)]
    return row.name === LABEL_UNSET ? ["unassigned", "true"] : null
}

/** 1年度だけ選んでいるときに、比べる相手として並べる年数（選んだ年度を含む） */
export const COMPARISON_YEAR_SPAN = 5

/** 年度別の比較に出す行（新しい順）。1年度だけなら直近の年度も並べ、複数・全期間なら選んだ年度だけ */
export function pickComparisonRows(allYears: AnnualData[], selectedYears: Set<number>): AnnualData[] {
    const sorted = allYears.toSorted((a, b) => b.year - a.year)
    if (selectedYears.size === 0) return sorted
    if (selectedYears.size > 1) return sorted.filter(row => selectedYears.has(row.year))
    const [year] = selectedYears
    return sorted.filter(row => row.year <= year && row.year > year - COMPARISON_YEAR_SPAN)
}

export function annualTotal(row: AnnualData): number {
    return row.feeTotal + row.estimateTotal
}

/** 前の年度の行。間の年度が抜けているときは比べない */
export function findPreviousYear(allYears: AnnualData[], year: number): AnnualData | undefined {
    return allYears.find(row => row.year === year - 1 && row.count > 0)
}
