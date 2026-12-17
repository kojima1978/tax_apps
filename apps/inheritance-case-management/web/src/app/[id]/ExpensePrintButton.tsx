"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Printer } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { useToast } from "@/components/ui/Toast"
import { formatCurrency } from "@/lib/analytics-utils"
import type { CaseHeir, Expense } from "@/types/shared"

const expenseReportTitle = "（相続）立替金明細"

export function ExpensePrintButton({ expenses, deceasedName, heirs }: {
    expenses: Expense[]
    deceasedName: string
    heirs: CaseHeir[]
}) {
    const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null)
    const toast = useToast()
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
            <Printer className="mr-1 h-3.5 w-3.5" />明細を印刷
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
                    <colgroup><col style={{ width: "17%" }} /><col style={{ width: "30%" }} /><col style={{ width: "18%" }} /><col style={{ width: "35%" }} /></colgroup>
                    <thead><tr><th>日付</th><th>内容</th><th className="expense-print-amount">金額</th><th>備考（購入場所など）</th></tr></thead>
                    <tbody>
                        {expenses.map((expense, index) => <tr key={index}>
                            <td>{expense.date}</td><td>{expense.description}</td>
                            <td className="expense-print-amount">{formatCurrency(expense.amount || 0)}</td>
                            <td>{expense.memo || ""}</td>
                        </tr>)}
                        <tr className="expense-print-total"><th colSpan={2}>合計</th><td className="expense-print-amount">{formatCurrency(expenses.reduce((sum, expense) => sum + (expense.amount || 0), 0))}</td><td /></tr>
                    </tbody>
                </table>
            </section>, portalTarget,
        )}
    </>
}
