import type { Expense } from "@/types/shared"

/** 立替金の明細（印刷・Excel）に出す列。並びと見出しはここ1か所で決める */
export type ExpenseColumn = {
    key: "date" | "description" | "amount" | "payerCompany" | "memo"
    label: string
    /** Excel の最小の列幅（文字数） */
    excelMinWidth: number
    /** 印刷の列幅（%）。立替えた法人の列が無いときは残りの列で割り直す */
    printWeight: number
    /** 印刷・Excel のセルの値（金額は数値のまま。印刷は表示の側で整形する） */
    cellValue: (expense: Expense) => string | number
}

const COLUMNS: readonly ExpenseColumn[] = [
    { key: "date", label: "日付", excelMinWidth: 14, printWeight: 17, cellValue: e => e.date },
    { key: "description", label: "内容", excelMinWidth: 14, printWeight: 30, cellValue: e => e.description },
    { key: "amount", label: "金額", excelMinWidth: 14, printWeight: 18, cellValue: e => e.amount || 0 },
    { key: "payerCompany", label: "立替えた法人", excelMinWidth: 16, printWeight: 22, cellValue: e => e.payerCompany ?? "" },
    { key: "memo", label: "備考（購入場所など）", excelMinWidth: 28, printWeight: 35, cellValue: e => e.memo || "" },
]

/**
 * 明細に出す列。立替えた法人は、出す明細のどれにも入っていなければ列ごと出さない
 * （列を足す前の案件で、空の列だけが刷られないように）。
 */
export function buildExpenseColumns(expenses: readonly Expense[]): ExpenseColumn[] {
    const hasPayer = expenses.some(e => Boolean(e.payerCompany?.trim()))
    return COLUMNS.filter(column => column.key !== "payerCompany" || hasPayer)
}

/** 印刷の列幅（%）。合計が100になるよう重みを割り直す */
export function printColumnWidths(columns: readonly ExpenseColumn[]): string[] {
    const total = columns.reduce((sum, column) => sum + column.printWeight, 0)
    return columns.map(column => `${Math.round((column.printWeight / total) * 1000) / 10}%`)
}

/**
 * 立替えた法人の選択肢。社員台帳の会社の略式名称（台帳の表示順）に、いま入っている名前が無ければ末尾へ足す
 * （台帳で会社名を変えた・消した後も、過去の明細の値が選択肢から消えて見えなくならないように）。
 */
export function payerCompanyOptions(companyNames: readonly string[], current: string | null | undefined): string[] {
    const names = [...new Set(companyNames.filter(Boolean))]
    if (current && !names.includes(current)) names.push(current)
    return names
}

/**
 * 日付の古い順に並べたときの、元の行番号の並び。同じ日は今の順のまま、日付の無い行は末尾。
 * 行番号で持つ印刷の選択も、同じ並びで移せる。
 */
export function expenseOrderByDate(expenses: readonly Expense[]): number[] {
    const key = (index: number) => expenses[index]?.date || "9999-99-99"
    return expenses.map((_, index) => index).sort((a, b) => key(a).localeCompare(key(b)) || a - b)
}

/** 立替えた法人が空の行の数 */
export function countUnspecifiedPayer(expenses: readonly Expense[]): number {
    return expenses.filter(e => !e.payerCompany?.trim()).length
}

/** 立替えた法人が空の行だけに、法人を入れる */
export function fillUnspecifiedPayer(expenses: readonly Expense[], payerCompany: string): Expense[] {
    return expenses.map(e => e.payerCompany?.trim() ? e : { ...e, payerCompany })
}

/** 立替えた法人が空の行をまとめる見出し */
export const UNSPECIFIED_PAYER_LABEL = "未指定"

export type ExpensePayerSubtotal = { payerCompany: string; amount: number }

/**
 * 立替えた法人ごとの小計。法人は明細に初めて出てきた順、空の行は「未指定」として最後に置く。
 * 分ける意味があるのは2つ以上に分かれるときだけなので、1つにしかならなければ空を返す
 * （全行が同じ法人・全行が未指定のときに、合計と同じ額の行を重ねて出さない）。
 */
export function expenseSubtotalsByPayer(expenses: readonly Expense[]): ExpensePayerSubtotal[] {
    const amounts = new Map<string, number>()
    let unspecified: number | null = null
    for (const expense of expenses) {
        const payer = expense.payerCompany?.trim()
        const amount = expense.amount || 0
        if (payer) amounts.set(payer, (amounts.get(payer) ?? 0) + amount)
        else unspecified = (unspecified ?? 0) + amount
    }
    const subtotals = [...amounts].map(([payerCompany, amount]) => ({ payerCompany, amount }))
    if (unspecified !== null) subtotals.push({ payerCompany: UNSPECIFIED_PAYER_LABEL, amount: unspecified })
    return subtotals.length >= 2 ? subtotals : []
}
