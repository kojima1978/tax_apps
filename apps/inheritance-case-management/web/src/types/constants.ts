import type { CaseStatus } from "./shared"

// Field length limits
export const MAX_SUMMARY_LENGTH = 10

// Badge styles for status display
export const STATUS_STYLES: Record<CaseStatus, { dot: string; bg: string; text: string }> = {
    '見積前': { dot: 'bg-slate-400', bg: 'bg-slate-50', text: 'text-slate-700' },
    '見積中': { dot: 'bg-slate-500', bg: 'bg-slate-100', text: 'text-slate-800' },
    '見送り': { dot: 'bg-slate-400', bg: 'bg-slate-100', text: 'text-slate-600' },
    '受託': { dot: 'bg-blue-500', bg: 'bg-blue-50', text: 'text-blue-800' },
    '手続中': { dot: 'bg-blue-700', bg: 'bg-blue-100', text: 'text-blue-900' },
    '最終確認': { dot: 'bg-orange-600', bg: 'bg-orange-100', text: 'text-orange-900' },
    '申告済': { dot: 'bg-teal-600', bg: 'bg-teal-100', text: 'text-teal-900' },
    '請求済': { dot: 'bg-purple-600', bg: 'bg-purple-100', text: 'text-purple-900' },
    '入金済': { dot: 'bg-emerald-600', bg: 'bg-emerald-100', text: 'text-emerald-900' },
}

// Status options for filters and selects（統合ステータスの全選択肢・フロー順）
export const CASE_STATUS_OPTIONS: readonly CaseStatus[] = ["見積前", "見積中", "見送り", "受託", "手続中", "最終確認", "申告済", "請求済", "入金済"] as const

// Status category helpers — used by KPI, analytics, deadline, columns
/** 受託済みステータス（受託〜入金済） */
export const ACCEPTED_STATUSES: readonly CaseStatus[] = ['受託', '手続中', '最終確認', '申告済', '請求済', '入金済'] as const
/** 一覧の進行中集計・絞り込み対象 */
export const ONGOING_STATUSES: readonly CaseStatus[] = ['受託', '手続中', '最終確認'] as const
/** 受託判定（売上・件数の集計対象） */
export const isAccepted = (status: string): boolean => (ACCEPTED_STATUSES as readonly string[]).includes(status)
/** 申告完了済みステータス（期限チェック不要・売上確定） */
export const COMPLETED_STATUSES: readonly CaseStatus[] = ['申告済', '請求済', '入金済'] as const
/** ステータス判定ヘルパー */
export const isCompleted = (status: string): boolean => (COMPLETED_STATUSES as readonly string[]).includes(status)
/** 経営分析の見積売上対象 */
export const ANALYTICS_ESTIMATE_STATUSES: readonly CaseStatus[] = ['受託', '手続中', '最終確認', '申告済'] as const
/** 経営分析の確定売上対象 */
export const ANALYTICS_CONFIRMED_STATUSES: readonly CaseStatus[] = ['請求済', '入金済'] as const
/** 経営分析の売上・紹介料集計対象 */
export const ANALYTICS_STATUSES: readonly CaseStatus[] = [...ANALYTICS_ESTIMATE_STATUSES, ...ANALYTICS_CONFIRMED_STATUSES] as const
export const ANALYTICS_STATUS_CSV = ANALYTICS_STATUSES.join(',')
export const isAnalyticsEstimateStatus = (status: string): boolean =>
    (ANALYTICS_ESTIMATE_STATUSES as readonly string[]).includes(status)
export const isAnalyticsConfirmedStatus = (status: string): boolean =>
    (ANALYTICS_CONFIRMED_STATUSES as readonly string[]).includes(status)
/** 終わった案件（一覧の既定で隠す・社員台帳の担当件数で進行中に数えない）: 見送り・入金済 */
export const CLOSED_STATUSES: readonly CaseStatus[] = ['見送り', '入金済'] as const
/** 対応終了（一覧の非アクティブ表示用）: 見送り・入金済・未分割 */
export const isHandlingEnded = (status: string, isUndivided?: boolean): boolean =>
    (CLOSED_STATUSES as readonly string[]).includes(status) || !!isUndivided
/**
 * 申告期限を追うステータス（行の「残N日」「N日超過」の札と、一覧の「14日以内」「期限超過」の件数・絞り込みの両方）。
 * 申告期限は受任したかどうかに関係なく来るので、受任前（見積前・見積中）も入れる。未分割はここに関係なく除く。
 */
export const DEADLINE_TRACKED_STATUSES: readonly CaseStatus[] = ['見積前', '見積中', '受託', '手続中', '最終確認'] as const
/** 申告期限を追う案件か（札を出す・期限の件数に入れる） */
export const isDeadlineTracked = (status: string, isUndivided?: boolean): boolean =>
    (DEADLINE_TRACKED_STATUSES as readonly string[]).includes(status) && !isUndivided

/** マイルストン日付フィールドと、それを自動セットするステータス（ステータス連動の単一入力） */
export type MilestoneDateField = 'caseAddedDate' | 'caseCompletedDate' | 'billedDate' | 'paidDate'
export const MILESTONE_DATES: { field: MilestoneDateField; label: string; statuses: readonly string[] }[] = [
    { field: 'caseAddedDate', label: '受託', statuses: ACCEPTED_STATUSES },
    { field: 'caseCompletedDate', label: '申告', statuses: COMPLETED_STATUSES },
    { field: 'billedDate', label: '請求', statuses: ['請求済', '入金済'] },
    { field: 'paidDate', label: '入金', statuses: ['入金済'] },
]
/** 指定マイルストン日付が、そのステータスで自動セット対象か */
export const isMilestoneTriggered = (field: MilestoneDateField, status?: string | null): boolean => {
    const m = MILESTONE_DATES.find(x => x.field === field)
    return !!m && !!status && m.statuses.includes(status)
}

// Filter-specific labels
export const CASE_STATUS_FILTER_OPTIONS = CASE_STATUS_OPTIONS.map(s => ({ value: s, label: s }))

export const ATTENTION_FILTERS = {
    unbilled: "申告済・未請求",
    unpaid: "請求済・未入金",
    unassigned: "担当者未設定",
    planMissing: "次回予定未設定",
    planOverdue: "工程予定超過",
    deadline30: "申告期限30日以内",
    feeMissing: "報酬未入力",
} as const
/** 一覧の「対応待ち」のボタンに加えて、経営分析から開くときだけ使う条件も含めた全部 */
export const ATTENTION_LABELS = {
    ...ATTENTION_FILTERS,
    amountMissing: "売上の金額が未入力",
} as const
export type AttentionFilter = keyof typeof ATTENTION_LABELS
export const ATTENTION_KEYS = Object.keys(ATTENTION_LABELS) as [AttentionFilter, ...AttentionFilter[]]

// Filter keys used for hasFilters check and KPI dependency
export const FILTER_KEYS = ['search', 'status', 'fiscalYear', 'fiscalYears', 'department', 'assigneeId', 'internalReferrerId', 'staffId', 'referrerCompany', 'unassigned', 'noReferrer', 'deadlineSoon', 'deadlineOverdue', 'attention', 'caseAddedFrom', 'caseAddedTo', 'caseCompletedFrom', 'caseCompletedTo', 'billedFrom', 'billedTo', 'paidFrom', 'paidTo'] as const

// Referrer mode toggle options
export const REFERRER_MODE_OPTIONS = [
    { value: "none" as const, label: "なし" },
    { value: "internal" as const, label: "社内" },
    { value: "external" as const, label: "社外" },
] as const

// Expense description presets
export const EXPENSE_DESCRIPTION_PRESETS = [
    "戸籍謄本関係書類",
    "登記簿謄本",
    "固定資産評価証明書",
    "金融機関関係書類",
    "証券会社関係書類",
    "保険会社関係書類",
    "交通費",
] as const
