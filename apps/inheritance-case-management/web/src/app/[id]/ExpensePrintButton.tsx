"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Printer } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { useToast } from "@/components/ui/Toast"
import { formatCurrency } from "@/lib/analytics-utils"
import type { CaseHeir, Expense } from "@/types/shared"
import { buildExpenseColumns, expenseSubtotalsByPayer, printColumnWidths } from "./expense-columns"

const expenseReportTitle = "（相続）立替金明細"

export function ExpensePrintButton({ expenses, deceasedName, heirs }: {
    expenses: Expense[]
    deceasedName: string
    heirs: CaseHeir[]
}) {
    const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
    const toast = useToast()
    const columns = buildExpenseColumns(expenses)
    const columnWidths = printColumnWidths(columns)
    const amountColumn = columns.findIndex(column => column.key === "amount")
    useEffect(() => { setPortalTarget(document.body) }, [])

    const handlePrint = () => {
        if (expenses.length === 0) return
        const originalTitle = document.title
        document.title = `${deceasedName ? `${deceasedName}_` : ""}${expenseReportTitle}`
        document.body.classList.add("printing-expenses")
        try {
            window.print()
        } catch {
            toast.error("印刷画面を開けませんでした。再度お試しください。")
        } finally {
            document.body.classList.remove("printing-expenses")
            document.title = originalTitle
        }
    }

    return <>
        <Button type="button" variant="outline" size="sm" className="h-10 px-2.5 text-xs lg:h-9" disabled={!portalTarget || expenses.length === 0} onClick={handlePrint}>
            <Printer className="mr-1 h-3.5 w-3.5" />
            {expenses.length === 0 ? "印刷する行を選んでください" : `明細を印刷（${expenses.length}件）`}
        </Button>
        {portalTarget && createPortal(
            <section className="expense-print-report">
                <h1>{expenseReportTitle}</h1>
                <div className="expense-print-parties">
                    <p>被相続人：{deceasedName} 様</p>
                    {heirs.slice().sort((a, b) => a.sortOrder - b.sortOrder).map(heir =>
                        <p key={heir.id}>相続人：{heir.person.name} 様</p>,
                    )}
                </div>
                <table>
                    <colgroup>{columnWidths.map((width, index) => <col key={columns[index].key} style={{ width }} />)}</colgroup>
                    <thead><tr>{columns.map(column =>
                        <th key={column.key} className={column.key === "amount" ? "expense-print-amount" : undefined}>{column.label}</th>,
                    )}</tr></thead>
                    <tbody>
                        {expenses.map((expense, index) => <tr key={index}>
                            {columns.map(column => column.key === "amount"
                                ? <td key={column.key} className="expense-print-amount">{formatCurrency(expense.amount || 0)}</td>
                                : <td key={column.key}>{column.cellValue(expense)}</td>)}
                        </tr>)}
                        {[
                            { key: "total", label: "合計", amount: expenses.reduce((sum, expense) => sum + (expense.amount || 0), 0), className: "expense-print-total" },
                            ...expenseSubtotalsByPayer(expenses).map(subtotal =>
                                ({ key: subtotal.payerCompany, label: `うち ${subtotal.payerCompany}`, amount: subtotal.amount, className: "expense-print-subtotal" })),
                        ].map(row => <tr key={row.key} className={row.className}>
                            <th colSpan={amountColumn}>{row.label}</th>
                            <td className="expense-print-amount">{formatCurrency(row.amount)}</td>
                            {columns.slice(amountColumn + 1).map(column => <td key={column.key} />)}
                        </tr>)}
                    </tbody>
                </table>
            </section>, portalTarget,
        )}
    </>
}
