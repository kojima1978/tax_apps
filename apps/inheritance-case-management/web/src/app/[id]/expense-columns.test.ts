import { describe, expect, it } from "vitest"
import { buildExpenseColumns, payerCompanyOptions, printColumnWidths } from "./expense-columns"

const expense = (payerCompany?: string | null) => ({ date: "2026-12-17", description: "交通費", amount: 1000, payerCompany })

describe("buildExpenseColumns", () => {
    it("立替えた法人がどの明細にも無ければ列を出さない", () => {
        expect(buildExpenseColumns([expense(), expense(null), expense("  ")]).map(c => c.key))
            .toEqual(["date", "description", "amount", "memo"])
    })

    it("1件でも入っていれば金額と備考の間に出す", () => {
        expect(buildExpenseColumns([expense(), expense("税理士法人テスト")]).map(c => c.label))
            .toEqual(["日付", "内容", "金額", "立替えた法人", "備考（購入場所など）"])
    })
})

describe("printColumnWidths", () => {
    it("列が4つなら従来の幅のまま", () => {
        expect(printColumnWidths(buildExpenseColumns([expense()]))).toEqual(["17%", "30%", "18%", "35%"])
    })

    it("列が5つなら合計100%に割り直す", () => {
        const widths = printColumnWidths(buildExpenseColumns([expense("税理士法人テスト")])).map(parseFloat)
        expect(widths).toHaveLength(5)
        expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0)
    })
})

describe("payerCompanyOptions", () => {
    it("台帳の会社の並びのまま返す", () => {
        expect(payerCompanyOptions(["税理士法人テスト", "行政書士法人テスト"], "税理士法人テスト"))
            .toEqual(["税理士法人テスト", "行政書士法人テスト"])
    })

    it("台帳に無い名前が入っていれば末尾に残す", () => {
        expect(payerCompanyOptions(["税理士法人テスト"], "旧名の法人")).toEqual(["税理士法人テスト", "旧名の法人"])
    })

    it("未指定なら台帳の会社だけ", () => {
        expect(payerCompanyOptions(["税理士法人テスト"], null)).toEqual(["税理士法人テスト"])
    })
})
