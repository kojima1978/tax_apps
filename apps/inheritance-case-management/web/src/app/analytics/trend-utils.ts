/** "2026-12" を delta か月ずらす */
export function shiftMonth(value: string, delta: number): string {
    const [year, month] = value.split("-").map(Number)
    const shifted = new Date(year, month - 1 + delta, 1)
    return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`
}

/** グラフの縦軸（万円）。0は単位なし */
export function formatMan(value: number): string {
    return value === 0 ? "0" : `${Math.round(value / 10000).toLocaleString("ja-JP")}万`
}

/** グラフの横軸（例: "2026/12" → "26/12"） */
export function shortMonth(label: string): string {
    return label.slice(2)
}

/** 横軸に出す月。右端の基準月を必ず出すよう、最新から3か月おきに選ぶ */
export function pickMonthTicks(labels: string[], step = 3): string[] {
    return labels.filter((_, index) => (labels.length - 1 - index) % step === 0)
}
