import { gregorianToWareki, formatWareki, isRealIsoDate } from "@/lib/japanese-era"

/**
 * お客様に渡す「おおまかな工程表」の中身。
 *
 * お打ち合わせは月1回が基本。回数は目安で、効率化で減らすときは DEFAULT_SCHEDULE_STEPS の行を減らす
 * （画面・印刷・説明文はこの配列の件数に従う）。案件ごとの増減は画面で行う。
 */
export interface ScheduleStep {
    id: string
    title: string
    /** お客様にしていただくこと */
    client: string
    /** 当事務所が行うこと */
    office: string
}

export const DEFAULT_SCHEDULE_STEPS: readonly ScheduleStep[] = [
    { id: "documents", title: "資料集め", client: "戸籍・通帳・保険などの資料のご用意", office: "必要な資料のご案内、内容の確認" },
    { id: "valuation", title: "財産の評価", client: "追加の資料やご質問へのご回答", office: "土地・株式などの評価、財産の一覧の作成" },
    { id: "division", title: "分け方の話し合い", client: "ご家族での話し合い", office: "税額の試算とご説明" },
    { id: "review", title: "申告書の確認", client: "内容のご確認、納税資金のご準備", office: "申告書の作成とご説明" },
    { id: "filing", title: "申告と納付", client: "相続税の納付", office: "申告書の提出、控えのお渡し" },
]

/** A4 1枚に収まる上限 */
export const MAX_SCHEDULE_STEPS = 10

/** 最後の回（申告と納付）の手前に1回足す */
export function addScheduleStep(steps: readonly ScheduleStep[], id: string): ScheduleStep[] {
    if (steps.length >= MAX_SCHEDULE_STEPS) return [...steps]
    const added: ScheduleStep = { id, title: "追加のお打ち合わせ", client: "追加の資料やご質問へのご回答", office: "内容の確認とご説明" }
    const at = Math.max(steps.length - 1, 0)
    return [...steps.slice(0, at), added, ...steps.slice(at)]
}

const monthIndex = (yearMonth: string): number | null => {
    if (!isRealIsoDate(`${yearMonth}-01`)) return null
    const [year, month] = yearMonth.split("-").map(Number)
    return year * 12 + month - 1
}

/** `2026-12` の n か月後を `YYYY-MM` で返す（読めない値は空文字） */
export function addYearMonths(yearMonth: string, months: number): string {
    const index = monthIndex(yearMonth)
    if (index === null) return ""
    const next = index + months
    return `${String(Math.floor(next / 12)).padStart(4, "0")}-${String((next % 12) + 1).padStart(2, "0")}`
}

/** `2027-01` → `令和9年1月ごろ` */
export function formatScheduleMonth(yearMonth: string): string {
    const wareki = gregorianToWareki(`${yearMonth}-01`)
    return wareki ? `${wareki.era.label}${wareki.eraYear}年${wareki.month}月ごろ` : ""
}

/** 初回の月から見て、今日が何回目に当たるか（0 始まり）。最初の回より前・最後の回より後は端に寄せる */
export function currentScheduleIndex(startMonth: string, today: string, stepCount: number): number {
    const start = monthIndex(startMonth)
    const now = monthIndex(today.slice(0, 7))
    if (start === null || now === null) return 0
    return Math.min(Math.max(now - start, 0), Math.max(stepCount - 1, 0))
}

/**
 * お客様に渡す紙に刷る申告期限（YYYY-MM-DD）。相続開始日が無い・読めないときは空文字。
 *
 * 10か月後に同じ日が無い月は月末にする（1/31 → 11/30）。画面の残日数に使う getDeadlineDate は
 * 翌月へ繰り上がる（12/1）ので、そのまま刷ると期限より後の日をお客様に伝えてしまう。
 */
export function scheduleDeadline(dateOfDeath: string | null | undefined): string {
    const date = (dateOfDeath ?? "").slice(0, 10)
    if (!isRealIsoDate(date)) return ""
    const yearMonth = addYearMonths(date.slice(0, 7), 10)
    const [year, month] = yearMonth.split("-").map(Number)
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    return `${yearMonth}-${String(Math.min(Number(date.slice(8)), lastDay)).padStart(2, "0")}`
}

/** 最後の回が申告期限の月を過ぎるときの注意（収まるときは空文字） */
export function scheduleOverrunWarning(startMonth: string, stepCount: number, deadline: string): string {
    const last = addYearMonths(startMonth, stepCount - 1)
    if (!last || !deadline || last <= deadline.slice(0, 7)) return ""
    return `最後の回（${formatScheduleMonth(last)}）が申告期限（${formatWareki(deadline)}）を過ぎます。回数を減らすか、初回の月を早めてください。`
}
