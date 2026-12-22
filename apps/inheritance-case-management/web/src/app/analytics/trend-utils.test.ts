import { describe, expect, it } from "vitest"
import { formatMan, pickMonthTicks, shiftMonth, shortMonth } from "./trend-utils"

describe("年計表の表示", () => {
    it("横軸は基準月から3か月おきに選ぶ", () => {
        const labels = ["2026/06", "2026/07", "2026/08", "2026/09", "2026/10", "2026/11", "2026/12"]
        expect(pickMonthTicks(labels)).toEqual(["2026/06", "2026/09", "2026/12"])
        expect(pickMonthTicks(labels.slice(1))).toEqual(["2026/09", "2026/12"])
        expect(pickMonthTicks([])).toEqual([])
    })
    it("軸の文字を短くする", () => {
        expect(shortMonth("2026/12")).toBe("26/12")
        expect(formatMan(0)).toBe("0")
        expect(formatMan(12_340_000)).toBe("1,234万")
    })
    it("年をまたいで月をずらす", () => {
        expect(shiftMonth("2026-12", 1)).toBe("2027-01")
        expect(shiftMonth("2026-01", -1)).toBe("2025-12")
    })
})
