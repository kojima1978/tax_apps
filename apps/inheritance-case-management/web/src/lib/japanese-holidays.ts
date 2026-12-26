/**
 * 国民の祝日と、税務の期限が休み明けへ延びる日の判定。日付はすべて UTC の0時で扱う。
 *
 * 祝日は法律の決まりから計算する（2016年以降を内閣府の一覧とテストで突き合わせ済み）。
 * 祝日法が変わったとき・特別な年が出たときは FIXED_HOLIDAYS / MONDAY_HOLIDAYS / SPECIAL_YEARS を直す。
 */
const DAY_MS = 86400000

/** [月, 日, 最初の年, 最後の年] */
const FIXED_HOLIDAYS: readonly (readonly [number, number, number?, number?])[] = [
    [1, 1], [2, 11], [2, 23, 2020], [4, 29], [5, 3], [5, 4], [5, 5], [8, 11, 2016], [11, 3], [11, 23], [12, 23, 1989, 2018],
]
/** [月, 第何月曜か] 成人の日・海の日・敬老の日・スポーツの日 */
const MONDAY_HOLIDAYS: readonly (readonly [number, number])[] = [[1, 2], [7, 3], [9, 3], [10, 2]]
/** 即位の年と、五輪で祝日が動いた年（月-日） */
const SPECIAL_YEARS: Record<number, { add: readonly string[]; remove: readonly string[] }> = {
    2019: { add: ["5-1", "10-22"], remove: [] },
    2020: { add: ["7-23", "7-24", "8-10"], remove: ["7-20", "10-12", "8-11"] },
    2021: { add: ["7-22", "7-23", "8-8"], remove: ["7-19", "10-11", "8-11"] },
}

/** 春分・秋分の日（1980〜2099年に使える近似式） */
const equinoxDay = (year: number, base: number) =>
    Math.floor(base + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4))

const shift = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS)

/** 振替休日・国民の休日を除いた、名前のある祝日 */
function isNamedHoliday(date: Date): boolean {
    const year = date.getUTCFullYear()
    const month = date.getUTCMonth() + 1
    const day = date.getUTCDate()
    const special = SPECIAL_YEARS[year]
    const key = `${month}-${day}`
    if (special?.add.includes(key)) return true
    if (special?.remove.includes(key)) return false
    if (month === 3) return day === equinoxDay(year, 20.8431)
    if (month === 9 && day === equinoxDay(year, 23.2488)) return true
    return FIXED_HOLIDAYS.some(([m, d, from = 0, to = 9999]) => m === month && d === day && year >= from && year <= to)
        || (date.getUTCDay() === 1 && MONDAY_HOLIDAYS.some(([m, nth]) => m === month && Math.ceil(day / 7) === nth))
}

export function isJapaneseHoliday(date: Date): boolean {
    if (isNamedHoliday(date)) return true
    // 振替休日: 日曜の祝日から祝日が続いた、その次の日
    for (let prev = shift(date, -1); isNamedHoliday(prev); prev = shift(prev, -1)) {
        if (prev.getUTCDay() === 0) return true
    }
    // 国民の休日: 祝日にはさまれた日
    return date.getUTCDay() !== 0 && isNamedHoliday(shift(date, -1)) && isNamedHoliday(shift(date, 1))
}

/** 税務署の休み（土日・祝日・12/29〜1/3）。国税通則法10条2項・同施行令2条2項 */
export function isTaxOfficeClosed(date: Date): boolean {
    const month = date.getUTCMonth() + 1
    const day = date.getUTCDate()
    return date.getUTCDay() % 6 === 0
        || (month === 12 && day >= 29) || (month === 1 && day <= 3)
        || isJapaneseHoliday(date)
}

/** 休みに当たる期限を、休み明けの最初の日へ延ばす */
export function nextTaxOfficeDay(date: Date): Date {
    let next = date
    while (isTaxOfficeClosed(next)) next = shift(next, 1)
    return next
}
