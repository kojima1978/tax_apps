import { describe, expect, it } from "vitest"
import type { AnnualData, RankingData } from "@/lib/analytics-utils"
import { assigneeFilter, findPreviousYear, nextBreakdownSort, pickComparisonRows, sharePercent, sortDepartmentGroups, sumBreakdown, type DepartmentGroup } from "./analytics-rows"

const person = (name: string, assigneeId: number, feeTotal: number, extra: Partial<RankingData> = {}) => ({ name, assigneeId, feeTotal, count: 1, ...extra })
const annual = (year: number, count = 1): AnnualData => ({
    year, feeTotal: 100, estimateTotal: 0, count,
    statusCounts: { completed: 0, ongoing: 0, notStarted: 0 },
    acceptanceCounts: { undecided: 0, accepted: 0, rejected: 0 },
})

const groups: DepartmentGroup[] = [
    { departmentName: "部門A", assignees: [person("担当1", 1, 100), person("担当2", 2, 300)] },
    { departmentName: "未設定", assignees: [person("未設定", Number.MAX_SAFE_INTEGER, 9000)] },
    { departmentName: "部門B", assignees: [person("担当3", 3, 700, { count: 0, referralCount: 4, referralFee: 700 })] },
]
const names = (list: DepartmentGroup[]) => list.map(g => [g.departmentName, ...g.assignees.map(a => a.name)])

describe("部門・担当者の表", () => {
    it("件数は担当と社内紹介の延べで数える", () => {
        expect(sumBreakdown([...groups[0].assignees, ...groups[2].assignees])).toMatchObject({ feeTotal: 1100, count: 6, referralCount: 4, referralFee: 700 })
    })
    it("部門と担当者を同じ項目で並べ、未設定は金額が大きくても末尾に置く", () => {
        expect(names(sortDepartmentGroups(groups, { key: "feeTotal", desc: true }))).toEqual([["部門B", "担当3"], ["部門A", "担当2", "担当1"], ["未設定", "未設定"]])
        expect(names(sortDepartmentGroups(groups, { key: "feeTotal", desc: false }))).toEqual([["部門A", "担当1", "担当2"], ["部門B", "担当3"], ["未設定", "未設定"]])
        expect(sortDepartmentGroups(groups, null)).toBe(groups)
    })
    it("見出しは多い順・少ない順・部署順の順に切り替わる", () => {
        const first = nextBreakdownSort(null, "count")
        expect(first).toEqual({ key: "count", desc: true })
        const second = nextBreakdownSort(first, "count")
        expect(second).toEqual({ key: "count", desc: false })
        expect(nextBreakdownSort(second, "count")).toBeNull()
        expect(nextBreakdownSort(second, "feeTotal")).toEqual({ key: "feeTotal", desc: true })
    })
    it("合計が0のときは構成比を出さない", () => {
        expect(sharePercent(25, 100)).toBe(25)
        expect(sharePercent(0, 0)).toBeNull()
    })
    it("台帳に無い名前を担当者未設定として開かない", () => {
        expect(assigneeFilter({ name: "担当1", assigneeId: 1 })).toEqual(["staffId", "1"])
        expect(assigneeFilter({ name: "未設定", assigneeId: Number.MAX_SAFE_INTEGER })).toEqual(["unassigned", "true"])
        expect(assigneeFilter({ name: "退職済", assigneeId: Number.MAX_SAFE_INTEGER })).toBeNull()
    })
})

describe("年度別の比較", () => {
    const all = [2019, 2021, 2022, 2023, 2024, 2025, 2026].map(year => annual(year))
    const years = (selected: number[]) => pickComparisonRows(all, new Set(selected)).map(row => row.year)
    it("1年度だけなら、その年度までの5年を新しい順に並べる", () => {
        expect(years([2025])).toEqual([2025, 2024, 2023, 2022, 2021])
        expect(years([2021])).toEqual([2021, 2019])
    })
    it("複数年度は選んだ年度だけ、全期間は全部", () => {
        expect(years([2022, 2026])).toEqual([2026, 2022])
        expect(years([])).toHaveLength(7)
    })
    it("前の年度が無い・集計対象が0件なら比べない", () => {
        expect(findPreviousYear(all, 2026)?.year).toBe(2025)
        expect(findPreviousYear(all, 2021)).toBeUndefined()
        expect(findPreviousYear([annual(2025, 0)], 2026)).toBeUndefined()
    })
})
