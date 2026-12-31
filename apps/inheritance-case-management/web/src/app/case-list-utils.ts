import type { CasesQueryParams } from "@/lib/api/cases"
import { calcGrossAmount } from "@/lib/case-amount-utils"
import { ATTENTION_KEYS, ATTENTION_LABELS, COMPLETED_STATUSES, FILTER_KEYS, ONGOING_STATUSES } from "@/types/constants"
import { isCaseSortKey } from "@/lib/case-sort"
import type { CaseListItem } from "@/types/shared"
import type { KPICardFilterKey } from "@/lib/kpi-utils"

export const CASE_LIST_PAGE_SIZE = 100
export const DATE_FILTER_KEYS = ["caseAddedFrom", "caseAddedTo", "caseCompletedFrom", "caseCompletedTo", "billedFrom", "billedTo", "paidFrom", "paidTo"] as const

// KPIカード（手続中・完了）のステータス絞り込み値
export const ONGOING_STATUS = ONGOING_STATUSES.join(",")
export const COMPLETED_STATUS_CSV = [...COMPLETED_STATUSES].join(",")

// KPIカードが設定しうるステータス値。この値と完全一致する場合のみ「カード由来」とみなす
const KPI_CARD_STATUS_VALUES: readonly string[] = [ONGOING_STATUS, COMPLETED_STATUS_CSV]

// KPI集計に渡さない絞り込みキー（カードの数値を互いに独立させる）
const KPI_QUICK_FILTER_KEYS = [
    "deadlineSoon",
    "deadlineOverdue",
    "attention",
    "caseAddedFrom",
    "caseAddedTo",
    "caseCompletedFrom",
    "caseCompletedTo",
] as const

// 各KPIカードが占有するクエリパラメータ。カード切替時はこの範囲だけを解除する
type KpiCardFilterKeys = "status" | "hideClosed" | "deadlineSoon" | "deadlineOverdue" | "caseAddedFrom" | "caseAddedTo" | "caseCompletedFrom" | "caseCompletedTo"
const KPI_CARD_OWNED_KEYS: Record<KPICardFilterKey, readonly KpiCardFilterKeys[]> = {
    total: ["hideClosed"],
    ongoing: ["status", "hideClosed"],
    completed: ["status", "hideClosed"],
    deadlineSoon: ["deadlineSoon", "hideClosed"],
    deadlineOverdue: ["deadlineOverdue", "hideClosed"],
    addedThisMonth: ["caseAddedFrom", "caseAddedTo", "hideClosed"],
    completedThisMonth: ["caseCompletedFrom", "caseCompletedTo", "hideClosed"],
}
const BOOLEAN_FILTER_KEYS = ["unassigned", "noReferrer", "deadlineSoon", "deadlineOverdue"] as const
const NUMBER_FILTER_KEYS = ["assigneeId", "internalReferrerId", "staffId", "fiscalYear"] as const

type FilterOnlyQueryParams = Omit<CasesQueryParams, "page" | "pageSize" | "sortBy" | "sortOrder">
type NamedMaster = { id: number; name: string }

export interface CaseListAmountTotals {
    confirmed: number
    estimate: number
    total: number
}

function formatDateOnly(date: Date): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

function hasFilterValue(value: unknown): boolean {
    return Boolean(value)
}

export function getThisMonthRange(): { from: string; to: string } {
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    return { from: formatDateOnly(start), to: formatDateOnly(end) }
}

export function getActiveKpiFilter(params: CasesQueryParams): KPICardFilterKey | null {
    if (params.status === ONGOING_STATUS) return "ongoing"
    if (params.status === COMPLETED_STATUS_CSV) return "completed"
    if (params.deadlineOverdue) return "deadlineOverdue"
    if (params.deadlineSoon) return "deadlineSoon"
    const { from, to } = getThisMonthRange()
    if (params.caseAddedFrom === from && params.caseAddedTo === to) return "addedThisMonth"
    if (params.caseCompletedFrom === from && params.caseCompletedTo === to) return "completedThisMonth"
    if (params.hideClosed === false) return "total"
    return null
}

function getKpiCardFilterPatch(filter: KPICardFilterKey): Partial<CasesQueryParams> {
    const { from, to } = getThisMonthRange()
    switch (filter) {
        // 総案件数・期限間近・当月追加/完了はKPIの集計条件に合わせ、終了案件も含めて数える
        case "total": return { hideClosed: false }
        case "deadlineOverdue": return { deadlineOverdue: true, hideClosed: false }
        case "deadlineSoon": return { deadlineSoon: true, hideClosed: false }
        case "addedThisMonth": return { caseAddedFrom: from, caseAddedTo: to, hideClosed: false }
        case "completedThisMonth": return { caseCompletedFrom: from, caseCompletedTo: to, hideClosed: false }
        // ステータス指定時は hideClosed がサーバ側で無視されるため未指定のまま
        case "ongoing": return { status: ONGOING_STATUS }
        case "completed": return { status: COMPLETED_STATUS_CSV }
    }
}

// KPIカードのクリック結果を返す。直前に選択中だったカードの条件だけを解除するため、
// カード同士で条件が積み重ならず、FilterBarで手動指定した絞り込みは維持される
export function applyKpiCardFilter(params: CasesQueryParams, filter: KPICardFilterKey): CasesQueryParams {
    const previous = getActiveKpiFilter(params)
    const next: CasesQueryParams = { ...params, page: 1 }

    if (previous) {
        const mutable = next as Record<string, unknown>
        for (const key of KPI_CARD_OWNED_KEYS[previous]) {
            mutable[key] = undefined
        }
        // カード未選択の既定に戻す（ステータス未指定なら終了案件を除外）
        if (!next.status) next.hideClosed = true
    }

    if (previous === filter) return next // 同じカードの再クリックは選択解除
    return { ...next, ...getKpiCardFilterPatch(filter) }
}

export function parseCaseListUrlParams(searchParams: URLSearchParams): CasesQueryParams {
    const params: CasesQueryParams = {
        page: 1,
        pageSize: CASE_LIST_PAGE_SIZE,
    }
    const page = searchParams.get("page")
    if (page) params.page = Number(page)
    const pageSize = searchParams.get("pageSize")
    if (pageSize) params.pageSize = Number(pageSize)
    const fiscalYear = searchParams.get("fiscalYear")
    const fiscalYears = searchParams.get("fiscalYears")

    for (const key of ["search", "status", "department"] as const) {
        const value = searchParams.get(key)
        if (value) (params as Record<string, unknown>)[key] = value
    }
    for (const key of ["assigneeId", "internalReferrerId", "staffId"] as const) {
        const value = searchParams.get(key)
        if (value) params[key] = Number(value)
    }

    const attention = ATTENTION_KEYS.find(key => key === searchParams.get("attention"))
    if (attention) params.attention = attention
    const referrerCompany = searchParams.get("referrerCompany")
    if (referrerCompany) params.referrerCompany = referrerCompany
    for (const key of BOOLEAN_FILTER_KEYS) {
        if (searchParams.get(key) === "true") params[key] = true
    }
    for (const key of DATE_FILTER_KEYS) {
        const value = searchParams.get(key)
        if (value) params[key] = value
    }
    const sortBy = searchParams.get("sortBy")
    const sortOrder = searchParams.get("sortOrder")
    if (isCaseSortKey(sortBy)) {
        params.sortBy = sortBy
        params.sortOrder = sortOrder === "desc" ? "desc" : "asc"
    }

    if (fiscalYear && fiscalYear !== "all") {
        params.fiscalYear = Number(fiscalYear)
    } else if (fiscalYears) {
        params.fiscalYears = fiscalYears
    }
    // 終了案件（見送り・入金済）の表示制御:
    //   URLに hideClosed があればそれに従う（総案件数カードで全件表示=false）
    //   無ければ「ステータス未指定なら既定で除外」（旧「対応中」既定の踏襲）
    const hideClosedParam = searchParams.get("hideClosed")
    if (hideClosedParam !== null) {
        params.hideClosed = hideClosedParam === "true"
    } else if (!params.status) {
        params.hideClosed = true
    }
    return params
}

export function toCaseListUrlSearch(params: CasesQueryParams): string {
    const sp = new URLSearchParams()
    if (params.fiscalYear) sp.set("fiscalYear", String(params.fiscalYear))
    if (params.fiscalYears) sp.set("fiscalYears", params.fiscalYears)
    if (params.search) sp.set("search", params.search)
    if (params.status) sp.set("status", params.status)
    if (params.hideClosed === false) sp.set("hideClosed", "false")
    if (params.department) sp.set("department", params.department)
    if (params.assigneeId) sp.set("assigneeId", String(params.assigneeId))
    if (params.internalReferrerId) sp.set("internalReferrerId", String(params.internalReferrerId))
    if (params.staffId) sp.set("staffId", String(params.staffId))
    if (params.referrerCompany) sp.set("referrerCompany", params.referrerCompany)
    if (params.unassigned) sp.set("unassigned", "true")
    if (params.noReferrer) sp.set("noReferrer", "true")
    if (params.deadlineSoon) sp.set("deadlineSoon", "true")
    if (params.deadlineOverdue) sp.set("deadlineOverdue", "true")
    if (params.attention) sp.set("attention", params.attention)
    for (const key of DATE_FILTER_KEYS) {
        if (params[key]) sp.set(key, params[key])
    }
    if (params.page && params.page > 1) sp.set("page", String(params.page))
    if (params.sortBy) sp.set("sortBy", params.sortBy)
    if (params.sortOrder) sp.set("sortOrder", params.sortOrder)
    return sp.toString()
}

export function parseCaseListFilterValue(key: keyof CasesQueryParams, value: string | undefined) {
    if (key === "hideClosed") return value === "true"
    if ((BOOLEAN_FILTER_KEYS as readonly string[]).includes(key)) {
        return value === "true" ? true : undefined
    }
    if ((NUMBER_FILTER_KEYS as readonly string[]).includes(key)) {
        return value ? Number(value) : undefined
    }
    return value || undefined
}

export function getHasCaseFilters(params: CasesQueryParams): boolean {
    return FILTER_KEYS.some((key) => hasFilterValue(params[key]))
}

/**
 * 年度の外にも当たる案件があるかを調べる条件。年度のほかに何も絞っていないときは
 * 「全年度の件数」に意味が無いので null（余分な問い合わせもしない）
 */
export function getAllYearsParams(params: CasesQueryParams): CasesQueryParams | null {
    if (!params.fiscalYear && !params.fiscalYears) return null
    const allYears: CasesQueryParams = { ...params, fiscalYear: undefined, fiscalYears: undefined, page: 1, pageSize: 1, sortBy: undefined, sortOrder: undefined }
    return getHasCaseFilters(allYears) ? allYears : null
}

export interface CaseListEmptyNotice {
    title: string
    description: string
    /** 出すボタン。先に勧めたいものから並べる */
    actions: ("allYears" | "showClosed")[]
}

/**
 * 一覧が0件のとき、年度や「終了案件を除外」のせいで空なのかを言葉にする。
 * 検索や担当者などほかの条件が付いているとき・1件も登録が無いときは null（呼び出し側の案内を出す）
 * @param totalIncludingClosed 終了案件も含めた件数。まだ読めていなければ undefined
 */
export function getEmptyListNotice(params: CasesQueryParams, totalIncludingClosed: number | undefined): CaseListEmptyNotice | null {
    if (getHasCaseFilters({ ...params, fiscalYear: undefined, fiscalYears: undefined })) return null
    const year = params.fiscalYear ? `${params.fiscalYear}年度` : params.fiscalYears ? `${params.fiscalYears.split(",").join("・")}年度` : ""
    if (params.hideClosed && totalIncludingClosed) {
        return {
            title: year ? `${year}の案件は終了したものだけです` : "進行中の案件はありません",
            description: `見送り・入金済の案件が${totalIncludingClosed}件あります`,
            actions: year ? ["showClosed", "allYears"] : ["showClosed"],
        }
    }
    if (!year) return null
    return {
        title: totalIncludingClosed === 0 ? `${year}の案件はまだありません` : `${year}に表示する案件はありません`,
        description: "ほかの年度の案件は「全年度を見る」で確かめられます",
        actions: ["allYears"],
    }
}

export function getCaseListFilters(params: CasesQueryParams): FilterOnlyQueryParams {
    return Object.fromEntries(
        FILTER_KEYS
            .filter((key) => hasFilterValue(params[key]))
            .map((key) => [key, params[key]])
    ) as FilterOnlyQueryParams
}

export function getCaseListKpiFilters(params: CasesQueryParams): FilterOnlyQueryParams {
    // 進行中/完了カードが設定したステータスはKPIの数値に反映しない（手動指定のステータスは反映する）
    const hasCardStatus = !!params.status && KPI_CARD_STATUS_VALUES.includes(params.status)
    return Object.fromEntries(
        FILTER_KEYS
            .filter((key) => !(KPI_QUICK_FILTER_KEYS as readonly string[]).includes(key))
            .filter((key) => !(key === "status" && hasCardStatus))
            .filter((key) => hasFilterValue(params[key]))
            .map((key) => [key, params[key]])
    ) as FilterOnlyQueryParams
}

export function calculateCaseListAmountTotals(cases: CaseListItem[]): CaseListAmountTotals {
    return cases.reduce(
        (totals, caseItem) => {
            if ((caseItem.feeAmount || 0) > 0) {
                totals.confirmed += calcGrossAmount(caseItem, "fee")
            } else {
                totals.estimate += calcGrossAmount(caseItem, "estimate")
            }
            totals.total = totals.confirmed + totals.estimate
            return totals
        },
        { confirmed: 0, estimate: 0, total: 0 }
    )
}

export function getCaseListFilterDescription(params: CasesQueryParams, assignees: NamedMaster[]): string {
    const parts: string[] = []
    if (params.fiscalYear) parts.push(`${params.fiscalYear}年度`)
    if (params.fiscalYears) parts.push(`年度: ${params.fiscalYears.split(',').join('・')}`)
    if (params.billedFrom || params.billedTo) {
        parts.push(`請求日: ${params.billedFrom || ""}〜${params.billedTo || ""}`)
    }
    if (params.paidFrom || params.paidTo) {
        parts.push(`入金日: ${params.paidFrom || ""}〜${params.paidTo || ""}`)
    }
    if (params.status) parts.push(`ステータス: ${params.status}`)
    if (params.attention) parts.push(ATTENTION_LABELS[params.attention])
    if (params.department) parts.push(`部門: ${params.department}`)
    if (params.assigneeId) {
        const matched = assignees.find((item) => item.id === params.assigneeId)
        if (matched) parts.push(`担当者: ${matched.name}`)
    }
    if (params.internalReferrerId) {
        const matched = assignees.find((item) => item.id === params.internalReferrerId)
        if (matched) parts.push(`紹介者: ${matched.name}`)
    }
    if (params.staffId) {
        const matched = assignees.find((item) => item.id === params.staffId)
        if (matched) parts.push(`${matched.name}の担当・紹介案件`)
    }
    if (params.referrerCompany) parts.push(`紹介会社: ${params.referrerCompany}`)
    if (params.unassigned) parts.push("担当者: 未設定")
    if (params.noReferrer) parts.push("紹介者: なし")
    if (params.search) parts.push(`検索: ${params.search}`)
    return parts.length > 0 ? parts.join(" / ") : "全案件"
}
