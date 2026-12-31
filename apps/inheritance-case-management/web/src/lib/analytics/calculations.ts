import type { InheritanceCase } from "@/types/shared"
import { isAnalyticsConfirmedStatus, isAnalyticsEstimateStatus } from "@/types/constants"

export function getAnalyticsBaseType(c: InheritanceCase): "fee" | "estimate" | null {
    if (isAnalyticsEstimateStatus(c.status)) return "estimate"
    if (isAnalyticsConfirmedStatus(c.status)) return "fee"
    return null
}

/** 紹介手数料額を返す */
export function calcReferralFee(c: InheritanceCase, baseType: "fee" | "estimate"): number {
    if (baseType === "fee") {
        return c.referralFeeAmount || 0
    }
    const base = c.estimateAmount || 0
    if (c.estimateReferralFeeAmount != null) return c.estimateReferralFeeAmount
    if (c.referralFeeRate && c.referralFeeRate > 0) {
        return Math.floor(base * (c.referralFeeRate / 100))
    }
    return 0
}

/** 会社レベル売上 = 請求額 − 社外紹介手数料のみ（社内は控除しない） */
export function calcNet(c: InheritanceCase, baseType: "fee" | "estimate"): number {
    const base = baseType === "fee" ? (c.feeAmount || 0) : (c.estimateAmount || 0)
    const referral = calcReferralFee(c, baseType)
    const isInternal = c.internalReferrerId != null
    return base - (isInternal ? 0 : referral)
}

/** 個人レベル純売上 = 請求額 − 紹介手数料（全額、社内含む） */
export function calcNetPersonal(c: InheritanceCase, baseType: "fee" | "estimate"): number {
    const base = baseType === "fee" ? (c.feeAmount || 0) : (c.estimateAmount || 0)
    return base - calcReferralFee(c, baseType)
}

/** 集計に使う金額（確定は確定報酬額、見込は見積額）が入っておらず、0円で数えている案件か */
export function isAmountMissing(c: InheritanceCase): boolean {
    const baseType = getAnalyticsBaseType(c)
    if (!baseType) return false
    return ((baseType === "fee" ? c.feeAmount : c.estimateAmount) ?? 0) <= 0
}

export const LABEL_NONE = "なし"
export const LABEL_UNSET = "未設定"

/** 「なし」「未設定」を末尾に固定するための比較ヘルパー（0=同等, 1=aが下, -1=bが下） */
export function pinBottomCompare(a: string, b: string): number {
    const aBottom = a === LABEL_NONE || a === LABEL_UNSET
    const bBottom = b === LABEL_NONE || b === LABEL_UNSET
    if (aBottom === bBottom) return 0
    return aBottom ? 1 : -1
}

const currencyFormatter = new Intl.NumberFormat("ja-JP", { style: "currency", currency: "JPY" })

export function formatCurrency(amount: number): string {
    return currencyFormatter.format(amount)
}

function signOf(value: number): string {
    return value > 0 ? "+" : value < 0 ? "−" : "±"
}

/** 差額（例: "+￥1,000" / "−￥1,000" / "±￥0"） */
export function formatSignedCurrency(diff: number): string {
    return `${signOf(diff)}${formatCurrency(Math.abs(diff))}`
}

/** 件数の差（例: "+3件"） */
export function formatSignedCount(diff: number): string {
    return `${signOf(diff)}${Math.abs(diff)}件`
}

/** 日付をja-JPロケールでフォーマット */
export function formatDate(date: string | Date): string {
    return new Date(date).toLocaleDateString("ja-JP")
}

/** 西暦年→和暦文字列（例: "令和7年"） */
export function toWareki(date: string | Date): string {
    const d = new Date(date)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    const day = d.getDate()

    let era: string
    let eraYear: number

    if (y > 2019 || (y === 2019 && m > 5) || (y === 2019 && m === 5 && day >= 1)) {
        era = "令和"
        eraYear = y - 2018
    } else if (y > 1989 || (y === 1989 && m > 1) || (y === 1989 && m === 1 && day >= 8)) {
        era = "平成"
        eraYear = y - 1988
    } else if (y > 1926 || (y === 1926 && m === 12 && day >= 25)) {
        era = "昭和"
        eraYear = y - 1925
    } else if (y > 1912 || (y === 1912 && m > 7) || (y === 1912 && m === 7 && day >= 30)) {
        era = "大正"
        eraYear = y - 1911
    } else {
        era = "明治"
        eraYear = y - 1867
    }

    return `${era}${eraYear === 1 ? "元" : eraYear}年`
}

/** 年度（西暦数値）→和暦年度文字列（例: 2024 → "R6"） */
export function fiscalYearWareki(year: number): string {
    if (year >= 2019) {
        const n = year - 2018
        return `R${n === 1 ? "元" : n}`
    }
    if (year >= 1989) {
        const n = year - 1988
        return `H${n === 1 ? "元" : n}`
    }
    const n = year - 1925
    return `S${n}`
}

/** 日付を「2025年4月3日（令和7年）」形式でフォーマット */
export function formatDateWithWareki(date: string | Date): string {
    return `${formatDate(date)}（${toWareki(date)}）`
}
