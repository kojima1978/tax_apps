import { describe, expect, it } from "vitest"
import type { Expense } from "@/types/shared"
import {
    buildExpenseColumns, expenseSubtotalsByPayer, payerCompanyOptions, printColumnWidths, countUnspecifiedPayer, expenseOrderByDate, fillUnspecifiedPayer,
} from "./expense-columns"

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

describe("expenseSubtotalsByPayer", () => {
    const row = (amount: number, payerCompany: string | null): Expense =>
        ({ date: "2026-01-01", description: "郵送料", amount, memo: "", payerCompany })

    it("法人ごとに初めて出てきた順で足し、未指定は最後にまとめる", () => {
        expect(expenseSubtotalsByPayer([
            row(1000, "行政書士法人テスト"),
            row(500, null),
            row(2000, "税理士法人テスト"),
            row(300, "行政書士法人テスト"),
            row(200, "  "),
        ])).toEqual([
            { payerCompany: "行政書士法人テスト", amount: 1300 },
            { payerCompany: "税理士法人テスト", amount: 2000 },
            { payerCompany: "未指定", amount: 700 },
        ])
    })

    it("1つにしか分かれないときは出さない", () => {
        expect(expenseSubtotalsByPayer([row(1000, "税理士法人テスト"), row(500, "税理士法人テスト")])).toEqual([])
        expect(expenseSubtotalsByPayer([row(1000, null), row(500, null)])).toEqual([])
        expect(expenseSubtotalsByPayer([])).toEqual([])
    })

    it("法人と未指定の2つに分かれれば出す", () => {
        expect(expenseSubtotalsByPayer([row(1000, "税理士法人テスト"), row(500, null)])).toEqual([
            { payerCompany: "税理士法人テスト", amount: 1000 },
            { payerCompany: "未指定", amount: 500 },
        ])
    })
})

describe("立替金の日付順と法人の一括設定", () => {
    const row = (date: string, payerCompany: string | null): Expense =>
        ({ date, description: "郵送料", amount: 100, memo: "", payerCompany })

    it("古い順・同じ日は今の順・日付なしは末尾", () => {
        expect(expenseOrderByDate([
            row("2026-02-01", null), row("", null), row("2026-01-01", null), row("2026-02-01", null),
        ])).toEqual([2, 0, 3, 1])
    })

    it("未指定の行だけに法人を入れる", () => {
        const rows = [row("2026-01-01", null), row("2026-01-02", "（行）テスト"), row("2026-01-03", "  ")]
        expect(countUnspecifiedPayer(rows)).toBe(2)
        expect(fillUnspecifiedPayer(rows, "（税）テスト").map(e => e.payerCompany))
            .toEqual(["（税）テスト", "（行）テスト", "（税）テスト"])
    })
})
