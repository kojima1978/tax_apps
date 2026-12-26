import { nextTaxOfficeDay } from "@/lib/japanese-holidays"

/** 申告期限 = 相続開始日 + N ヶ月 */
const DECLARATION_DEADLINE_MONTHS = 10
/** 赤色警告の閾値（日） */
const DEADLINE_URGENT_DAYS = 14
/** 黄色警告の閾値（日） */
const DEADLINE_WARNING_DAYS = 30

/**
 * 相続開始日から申告期限を計算する（相続税法27条・国税通則法10条）。相続開始日＝死亡を知った日とみなす。
 *
 * 翌日から数えて10か月なので、ふつうは10か月後の同じ日。次の2つだけ月末になる。
 * - 10か月後に同じ日が無い（1/30 → 11/30、4/29 → 2/28）
 * - 相続開始日が月の末日（翌月1日から数えるため。9/30 → 7/31、2/28 → 12/31）
 * その日が土日祝・12/29〜1/3 なら、休み明けの日まで延びる。
 */
export function getDeadlineDate(dateOfDeath: string | Date): Date {
    const death = new Date(dateOfDeath)
    const year = death.getUTCFullYear()
    const month = death.getUTCMonth()
    const day = death.getUTCDate()
    const lastDayOf = (offset: number) => new Date(Date.UTC(year, month + offset + 1, 0)).getUTCDate()
    const dueLastDay = lastDayOf(DECLARATION_DEADLINE_MONTHS)
    const dueDay = day === lastDayOf(0) ? dueLastDay : Math.min(day, dueLastDay)
    return nextTaxOfficeDay(new Date(Date.UTC(year, month + DECLARATION_DEADLINE_MONTHS, dueDay)))
}

/** 期限までの残日数に基づくスタイルとバッジテキスト（常時返す） */
export function getDeadlineStatus(deadline: Date): { className: string; badge: string; badgeClassName: string } {
    const now = new Date()
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    const dueDay = Date.UTC(deadline.getUTCFullYear(), deadline.getUTCMonth(), deadline.getUTCDate())
    const daysLeft = Math.round((dueDay - today) / 86400000)

    if (daysLeft < 0) {
        return {
            className: "text-red-700 font-bold",
            badge: `${-daysLeft}日超過`,
            badgeClassName: "border border-red-200 bg-red-50 text-red-700",
        }
    }
    if (daysLeft <= DEADLINE_URGENT_DAYS) {
        return {
            className: "text-amber-800 font-semibold",
            badge: `残${daysLeft}日`,
            badgeClassName: "border border-amber-200 bg-amber-50 text-amber-800",
        }
    }
    if (daysLeft <= DEADLINE_WARNING_DAYS) {
        return {
            className: "text-black font-medium",
            badge: `残${daysLeft}日`,
            badgeClassName: "border border-black/10 bg-white text-black",
        }
    }
    return {
        className: "",
        badge: `残${daysLeft}日`,
        badgeClassName: "border border-black/10 bg-white text-black",
    }
}
