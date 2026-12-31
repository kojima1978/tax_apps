"use client"

import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { CurrencyField } from "@/components/ui/CurrencyField"
import { SelectField } from "@/components/ui/SelectField"
import { ArrowDownNarrowWide, Copy, Download, GripVertical, Plus, Trash2 } from "lucide-react"
import type { CaseHeir, Expense } from "@/types/shared"
import { EXPENSE_DESCRIPTION_PRESETS } from "@/types/constants"
import { formatCurrency } from "@/lib/analytics-utils"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useSensors, useSensor, PointerSensor, KeyboardSensor } from "@dnd-kit/core"
import { useToast } from "@/components/ui/Toast"
import { useCompanyInfo } from "@/shared/staff-directory/company"
import { ExpensePrintButton } from "./ExpensePrintButton"
import {
    buildExpenseColumns, countUnspecifiedPayer, expenseOrderByDate, expenseSubtotalsByPayer,
    fillUnspecifiedPayer, payerCompanyOptions,
} from "./expense-columns"

async function exportExpensesExcel(expenses: Expense[], total: number, deceasedName: string, heirs: CaseHeir[]) {
    const XLSX = await import("xlsx-js-style")
    const partyRows = [
        ["立替金明細"],
        ["被相続人", deceasedName, "様"],
        ...heirs
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map(heir => ["相続人", heir.person.name, "様"]),
        [],
    ]
    const columns = buildExpenseColumns(expenses)
    const amountColumn = columns.findIndex(column => column.key === "amount")
    const summaryRow = (label: string, amount: number) =>
        columns.map(column => column.key === "description" ? label : column.key === "amount" ? amount : "")
    const totalRow = partyRows.length + 1 + expenses.length
    const rows = [
        ...partyRows,
        columns.map(column => column.label),
        ...expenses.map(e => columns.map(column => column.cellValue(e))),
        summaryRow("合計", total),
        ...expenseSubtotalsByPayer(expenses).map(subtotal => summaryRow(`うち ${subtotal.payerCompany}`, subtotal.amount)),
    ]
    const worksheet = XLSX.utils.aoa_to_sheet(rows)
    worksheet["!cols"] = columns.map(column => column.excelMinWidth).map((minimumWidth, column) => {
        const contentWidth = rows.reduce((maximum, row) => {
            const value = row[column]
            const text = typeof value === "number"
                ? value.toLocaleString("ja-JP")
                : String(value ?? "")
            const width = Math.max(...text.split(/\r?\n/).map(line =>
                Array.from(line).reduce((sum, character) =>
                    sum + (/^[\u0020-\u007e\uff61-\uff9f]$/.test(character) ? 1 : 2), 0),
            ))
            return Math.max(maximum, width)
        }, 0)
        return { wch: Math.max(minimumWidth, contentWidth + 4) }
    })

    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1:D1")
    const thinBorder = { style: "thin", color: { rgb: "000000" } }
    const expenseHeaderRow = partyRows.length
    for (let row = 1; row < partyRows.length - 1; row++) {
        const honorificCell = worksheet[XLSX.utils.encode_cell({ r: row, c: 2 })]
        honorificCell.s = { alignment: { horizontal: "left" } }
    }
    for (let column = 0; column < columns.length; column++) {
        const headerCell = worksheet[XLSX.utils.encode_cell({ r: expenseHeaderRow, c: column })]
        if (headerCell) {
            headerCell.s = { border: { bottom: thinBorder } }
        }
        const totalCell = worksheet[XLSX.utils.encode_cell({ r: totalRow, c: column })]
        if (totalCell) {
            totalCell.s = { ...totalCell.s, border: { top: { style: "double", color: { rgb: "000000" } } } }
        }
    }
    for (let row = expenseHeaderRow + 1; row <= range.e.r; row++) {
        const amountCell = worksheet[XLSX.utils.encode_cell({ r: row, c: amountColumn })]
        if (amountCell) {
            amountCell.z = "#,##0"
        }
    }

    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, "立替金")
    XLSX.writeFile(workbook, exportFileName([deceasedName, "立替金"], "xlsx"))
}

const OTHER_VALUE = "__other__"
// lg（サイドバー込みで行の幅が 860px 前後）でも1行に収まる下限。広い画面では内容・法人・備考が上限まで伸びて止まる
// 狭い画面は2列（つまみ｜操作、日付｜金額、内容、法人｜備考）に詰める。並び替えは order で行い、lg では見出しの順に戻す
const EXPENSE_ROW_LAYOUT = "grid grid-cols-2 gap-2 lg:grid-cols-[24px_128px_minmax(220px,320px)_104px_minmax(112px,208px)_minmax(112px,320px)_104px]"

function isPresetValue(value: string): boolean {
    return (EXPENSE_DESCRIPTION_PRESETS as readonly string[]).includes(value)
}

function DescriptionField({
    value,
    onChange,
}: {
    value: string
    onChange: (value: string) => void
}) {
    const isPreset = isPresetValue(value)
    const [freeInput, setFreeInput] = useState(!isPreset && value !== "")

    const showInput = freeInput || (!isPreset && value !== "")

    if (showInput) {
        return (
            <div className="flex gap-1">
                <Input
                    aria-label="立替金の内容"
                    placeholder="内容を入力"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    autoFocus={freeInput}
                />
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-11 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground whitespace-nowrap lg:px-1 xl:px-2"
                    onClick={() => { setFreeInput(false); onChange("") }}
                >
                    一覧
                </Button>
            </div>
        )
    }

    return (
        <SelectField
            aria-label="立替金の内容"
            wrapperClassName="min-w-0"
            value={isPreset ? value : ""}
            onChange={(e) => {
                const v = e.target.value
                if (v === OTHER_VALUE) {
                    setFreeInput(true)
                    onChange("")
                } else {
                    onChange(v)
                }
            }}
        >
            <option value="" disabled>選択...</option>
            {EXPENSE_DESCRIPTION_PRESETS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
            ))}
            <option value={OTHER_VALUE}>その他（自由入力）</option>
        </SelectField>
    )
}

function SortableExpenseRow({
    expense,
    index,
    companyNames,
    printSelected,
    onPrintSelectionChange,
    onFieldChange,
    onDuplicate,
    onDelete,
}: {
    expense: Expense & { _id: string }
    index: number
    companyNames: string[]
    printSelected: boolean
    onPrintSelectionChange: (index: number, selected: boolean) => void
    onFieldChange: <K extends keyof Expense>(index: number, field: K, value: Expense[K]) => void
    onDuplicate: (index: number) => void
    onDelete: (index: number) => void
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: expense._id })

    return (
        <div
            data-expense-row
            data-expense-index={index}
            ref={setNodeRef}
            style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
            className={`${EXPENSE_ROW_LAYOUT} items-start rounded-md border p-2`}
        >
            <button
                type="button"
                aria-label="ドラッグして順序変更"
                className="flex h-11 w-10 cursor-grab touch-none items-center justify-center text-muted-foreground hover:text-foreground active:cursor-grabbing col-start-1 row-start-1 lg:col-auto lg:row-auto lg:w-6"
                {...attributes}
                {...listeners}
            >
                <GripVertical className="h-4 w-4" />
            </button>
            <div className="min-w-0">
                <span className="mb-1 block text-xs text-muted-foreground lg:hidden">日付</span>
                <Input
                    aria-label="立替日"
                    type="date"
                    className="px-2 lg:px-3"
                    value={expense.date}
                    onChange={(e) => onFieldChange(index, "date", e.target.value)}
                />
            </div>
            <div className="order-1 col-span-2 min-w-0 lg:order-none lg:col-span-1">
                <span className="mb-1 block text-xs text-muted-foreground lg:hidden">内容</span>
                <DescriptionField
                    value={expense.description}
                    onChange={(value) => onFieldChange(index, "description", value)}
                />
            </div>
            <div className="min-w-0">
                <span className="mb-1 block text-xs text-muted-foreground lg:hidden">金額</span>
                <CurrencyField
                    aria-label="立替金額"
                    placeholder="金額"
                    className="text-right tabular-nums"
                    value={expense.amount || undefined}
                    onValueChange={(value) => onFieldChange(index, "amount", value ? Number(value) : 0)}
                />
            </div>
            <div className="order-2 min-w-0 lg:order-none">
                <span className="mb-1 block text-xs text-muted-foreground lg:hidden">立替えた法人</span>
                <SelectField
                    aria-label="立替えた法人"
                    wrapperClassName="min-w-0"
                    value={expense.payerCompany ?? ""}
                    onChange={(e) => onFieldChange(index, "payerCompany", e.target.value || null)}
                >
                    <option value="">未指定</option>
                    {payerCompanyOptions(companyNames, expense.payerCompany).map(name => (
                        <option key={name} value={name}>{name}</option>
                    ))}
                </SelectField>
            </div>
            <div className="order-2 min-w-0 lg:order-none">
                <span className="mb-1 block text-xs text-muted-foreground lg:hidden">備考</span>
                <Input
                    aria-label="立替金メモ"
                    placeholder="購入場所など"
                    value={expense.memo || ""}
                    onChange={(e) => onFieldChange(index, "memo", e.target.value)}
                />
            </div>
            <div className="col-start-1 col-end-3 row-start-1 flex items-center justify-self-end lg:col-auto lg:row-auto">
                <label title="チェックした行を印刷" className="flex h-11 cursor-pointer items-center gap-2 pr-2 text-xs lg:w-8 lg:pr-0">
                    <input
                        type="checkbox"
                        aria-label={`${index + 1}行目を印刷`}
                        checked={printSelected}
                        onChange={event => onPrintSelectionChange(index, event.target.checked)}
                        className="h-4 w-4 accent-blue-700"
                    />
                    <span className="lg:hidden">印刷する</span>
                </label>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${index + 1}行目の立替金を複製`}
                    title="この行を末尾に複製"
                    className="h-11 w-10 p-0 text-muted-foreground hover:text-foreground lg:w-8"
                    onClick={() => onDuplicate(index)}
                >
                    <Copy className="h-4 w-4" />
                </Button>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="この立替金を削除"
                    title="削除"
                    className="h-11 w-10 p-0 text-muted-foreground hover:text-foreground lg:w-8"
                    onClick={() => onDelete(index)}
                >
                    <Trash2 className="h-3.5 w-3.5" />
                </Button>
            </div>
        </div>
    )
}

interface ExpenseEditorProps {
    expenses: Expense[]
    deceasedName: string
    heirs: CaseHeir[]
    hasUnsavedChanges: boolean
    onChange: (expenses: Expense[]) => void
}

export function ExpenseEditor({ expenses, deceasedName, heirs, hasUnsavedChanges, onChange }: ExpenseEditorProps) {
    const toast = useToast()
    const { company, companies } = useCompanyInfo()
    // 立替えた法人は略式名称で持つ（狭い欄・社内向けの明細なので。台帳で空なら法人格の略記）
    const companyNames = useMemo(() => companies.map(c => c.shortName), [companies])
    const [isExporting, setIsExporting] = useState(false)
    // 選択は画面内の印刷設定。初期表示・追加・複製した明細は未選択にする。
    const [selectedPrintRows, setSelectedPrintRows] = useState<Set<number>>(() => new Set())
    const editorRef = useRef<HTMLDivElement>(null)
    const pendingFocusIndex = useRef<number | null>(null)

    useEffect(() => {
        if (pendingFocusIndex.current === null) return
        editorRef.current?.querySelector<HTMLInputElement>(
            `[data-expense-index="${pendingFocusIndex.current}"] input[type="date"]`,
        )?.focus()
        pendingFocusIndex.current = null
    }, [expenses.length])

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor),
    )

    const itemsWithIds = useMemo(
        () => expenses.map((e, i) => ({ ...e, _id: `expense-${i}` })),
        [expenses],
    )
    const itemIds = useMemo(() => itemsWithIds.map(e => e._id), [itemsWithIds])

    const handleAdd = () => {
        pendingFocusIndex.current = expenses.length
        // 立替えた法人は直前の行を引き継ぐ。最初の行はこの端末で選んでいる事務所（全アプリ共通の選択）
        const payerCompany = expenses.at(-1)?.payerCompany ?? company.shortName
        onChange([...expenses, { date: todayIsoDate(), description: "", amount: 0, payerCompany }])
    }

    const handleDuplicate = (index: number) => {
        pendingFocusIndex.current = expenses.length
        onChange([...expenses, { ...expenses[index] }])
    }

    const handleDelete = (index: number) => {
        if (!confirm("この立替金を削除してもよろしいですか？")) return
        setSelectedPrintRows(previous => new Set(
            [...previous].filter(row => row !== index).map(row => row > index ? row - 1 : row),
        ))
        onChange(expenses.filter((_, i) => i !== index))
    }

    const handleFieldChange = <K extends keyof Expense>(index: number, field: K, value: Expense[K]) => {
        const updated = [...expenses]
        updated[index] = { ...updated[index], [field]: value }
        onChange(updated)
    }

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event
        if (!over || active.id === over.id) return
        const oldIndex = itemIds.indexOf(active.id as string)
        const newIndex = itemIds.indexOf(over.id as string)
        const selection = arrayMove(expenses.map((_, index) => selectedPrintRows.has(index)), oldIndex, newIndex)
        setSelectedPrintRows(new Set(selection.flatMap((selected, index) => selected ? [index] : [])))
        onChange(arrayMove(expenses, oldIndex, newIndex))
    }

    const total = expenses.reduce((sum, e) => sum + (e.amount || 0), 0)
    const payerSubtotals = expenseSubtotalsByPayer(expenses)
    const printExpenses = expenses.filter((_, index) => selectedPrintRows.has(index))
    const allSelected = expenses.length > 0 && printExpenses.length === expenses.length
    const dateOrder = expenseOrderByDate(expenses)
    const isDateOrdered = dateOrder.every((from, to) => from === to)
    const unspecifiedCount = countUnspecifiedPayer(expenses)

    const handleSortByDate = () => {
        setSelectedPrintRows(new Set(dateOrder.flatMap((from, to) => selectedPrintRows.has(from) ? [to] : [])))
        onChange(dateOrder.flatMap(index => expenses[index] ?? []))
    }

    const handlePrintSelectionChange = (index: number, selected: boolean) => {
        setSelectedPrintRows(previous => {
            const next = new Set(previous)
            if (selected) next.add(index)
            else next.delete(index)
            return next
        })
    }

    return (
        <div ref={editorRef} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">日付・内容・金額・立替えた法人・備考を入力</span>
                <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    {unspecifiedCount > 0 && companyNames.length > 0 && (
                        <SelectField
                            aria-label="法人が未指定の行へまとめて設定"
                            wrapperClassName="w-60 max-w-full"
                            value=""
                            onChange={(e) => { if (e.target.value) onChange(fillUnspecifiedPayer(expenses, e.target.value)) }}
                        >
                            <option value="">未指定の{unspecifiedCount}件の法人を設定…</option>
                            {companyNames.map(name => <option key={name} value={name}>{name}</option>)}
                        </SelectField>
                    )}
                    {!isDateOrdered && (
                        <Button type="button" variant="ghost" size="sm" className="h-10 shrink-0 px-2.5 text-xs lg:h-9" onClick={handleSortByDate}>
                            <ArrowDownNarrowWide className="mr-1 h-3.5 w-3.5" />日付順に並べ替え
                        </Button>
                    )}
                    <Button type="button" variant="outline" size="sm" className="h-10 shrink-0 px-2.5 text-xs lg:h-9" onClick={handleAdd}>
                        <Plus className="mr-1 h-3.5 w-3.5" />追加
                    </Button>
                </div>
            </div>

            {expenses.length > 0 && (
                <div className={`${EXPENSE_ROW_LAYOUT} hidden px-2 text-xs text-muted-foreground lg:grid`}>
                    <span /><span className="pl-3">日付</span><span className="pl-3">内容</span><span className="pr-3 text-right">金額</span><span className="pl-3">立替えた法人</span><span className="pl-3">備考</span><span className="text-right">操作</span>
                </div>
            )}

            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
                    {itemsWithIds.map((expense, index) => (
                        <SortableExpenseRow
                            key={expense._id}
                            expense={expense}
                            index={index}
                            companyNames={companyNames}
                            printSelected={selectedPrintRows.has(index)}
                            onPrintSelectionChange={handlePrintSelectionChange}
                            onFieldChange={handleFieldChange}
                            onDuplicate={handleDuplicate}
                            onDelete={handleDelete}
                        />
                    ))}
                </SortableContext>
            </DndContext>

            {expenses.length === 0 && (
                <div className="rounded-md border border-dashed py-4 text-center text-xs text-muted-foreground">
                    立替金は登録されていません
                </div>
            )}

            {expenses.length > 0 && (
                <div className="flex justify-end">
                    <Button type="button" variant="outline" size="sm" className="h-10 px-2.5 text-xs lg:h-9" onClick={handleAdd}>
                        <Plus className="mr-1 h-3.5 w-3.5" />末尾に追加
                    </Button>
                </div>
            )}

            {expenses.length > 0 && (
                <>
                    {hasUnsavedChanges && (
                        <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                            未保存の変更があります。印刷・Excelには現在の入力内容を出力します。案件に反映するには、画面下で保存してください。
                        </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                        <label className="flex h-11 cursor-pointer items-center gap-2 pr-1 text-xs">
                            <input
                                type="checkbox"
                                checked={allSelected}
                                ref={element => { if (element) element.indeterminate = !allSelected && printExpenses.length > 0 }}
                                onChange={event => setSelectedPrintRows(new Set(event.target.checked ? expenses.map((_, index) => index) : []))}
                                className="h-4 w-4 accent-blue-700"
                            />
                            <span>すべて選択</span>
                        </label>
                        <ExpensePrintButton expenses={printExpenses} deceasedName={deceasedName} heirs={heirs} />
                        <Button type="button" variant="ghost" size="sm" className="h-10 px-2 text-xs lg:h-9" disabled={isExporting} onClick={async () => {
                            setIsExporting(true)
                            try { await exportExpensesExcel(expenses, total, deceasedName, heirs) }
                            catch { toast.error("Excel出力に失敗しました。再度お試しください。") }
                            finally { setIsExporting(false) }
                        }}>
                            <Download className="mr-1 h-3.5 w-3.5" />
                            {isExporting ? "出力中…" : "Excel出力"}
                        </Button>
                        </div>
                        <dl className="ml-auto grid grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-0.5 text-right">
                            <dt className="text-[11px] font-medium text-muted-foreground">合計</dt>
                            <dd className="text-sm font-bold tabular-nums">{formatCurrency(total)}</dd>
                            {payerSubtotals.map(subtotal => <Fragment key={subtotal.payerCompany}>
                                <dt className="text-[11px] text-muted-foreground">うち {subtotal.payerCompany}</dt>
                                <dd className="text-xs tabular-nums">{formatCurrency(subtotal.amount)}</dd>
                            </Fragment>)}
                        </dl>
                    </div>
                </>
            )}
        </div>
    )
}
