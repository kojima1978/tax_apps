"use client"

import { Suspense, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react"
import { Download, Upload } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { CurrencyField } from "@/components/ui/CurrencyField"
import { MasterListPage, type ColumnDef } from "@/components/MasterListPage"
import { MASTER_EDIT_INPUT_CLASS, MasterEditField, MasterEditRow } from "@/components/master-list/MasterEditRow"
import { useMasterList, nextTempId, type MasterListConfig } from "@/hooks/use-master-list"
import { useToast } from "@/components/ui/Toast"
import { formatCurrency } from "@/lib/analytics-utils"
import { exportFileName } from "@/lib/export-filename"
import {
    ADMINISTRATIVE_FEE_EXCEL_SHEET_NAME,
    administrativeFeeItemsToSheetRows,
    parseAdministrativeFeeSheetRows,
} from "@/lib/administrative-fee-excel"
import {
    ADMINISTRATIVE_FEE_CATEGORIES,
    ADMINISTRATIVE_FEE_NOTES,
    administrativeFeeCategoryOrder,
} from "@/lib/constants/administrative-fees"
import {
    getAdministrativeFeeItems,
    createAdministrativeFeeItem,
    updateAdministrativeFeeItem,
    deleteAdministrativeFeeItem,
    importAdministrativeFeeItems,
} from "@/lib/api/administrative-fee-items"
import type { AdministrativeFeeItem } from "@/types/shared"
import type { CreateAdministrativeFeeItemInput, UpdateAdministrativeFeeItemInput } from "@/types/validation"

// 分類は表の見出し行（groupBy）が受け持つので列には出さない。分類の付け替えは編集時の選択欄で行う
const COLUMNS: ColumnDef<AdministrativeFeeItem>[] = [
    { key: "name", label: "手続き内容", renderCell: (item) => <span className="text-sm">{item.name}</span> },
    {
        key: "unitPrice",
        label: "料金",
        width: "104px",
        cellClassName: "text-right tabular-nums",
        renderCell: (item) => <span className="text-sm font-medium">{formatCurrency(item.unitPrice)}</span>,
    },
    {
        key: "note",
        label: "備考",
        width: "260px",
        renderCell: (item) => item.note
            ? <span className="text-xs text-muted-foreground">{item.note}</span>
            : <span className="text-muted-foreground">-</span>,
    },
]

/** 並びは「分類の順 → 分類の中の順」。localeCompare で比べるので数字は桁をそろえる */
function categorySortKey(item: AdministrativeFeeItem): string {
    return `${String(item.categoryOrder).padStart(3, "0")}_${String(item.sortOrder).padStart(4, "0")}`
}

const MASTER_CONFIG: MasterListConfig<AdministrativeFeeItem, CreateAdministrativeFeeItemInput, UpdateAdministrativeFeeItemInput> = {
    fetchAll: getAdministrativeFeeItems,
    create: createAdministrativeFeeItem,
    update: updateAdministrativeFeeItem,
    remove: deleteAdministrativeFeeItem,
    getCreatePayload: (item) => ({
        category: item.category,
        name: item.name,
        unitPrice: item.unitPrice,
        note: item.note ?? null,
        sortOrder: item.sortOrder,
        categoryOrder: item.categoryOrder,
    }),
    getUpdatePayload: (item) => ({
        category: item.category,
        name: item.name,
        unitPrice: item.unitPrice,
        note: item.note ?? null,
        categoryOrder: administrativeFeeCategoryOrder(item.category),
        active: item.active,
    }),
    entityLabel: "料金表の行",
    savedParam: "administrative-fees",
    sortFields: ["category", "name", "unitPrice", "note"],
    defaultSortField: "category",
    // 並べ替えても分類の塊は崩さない（見出し行が1行ごとに挟まるのを防ぐため、必ず分類の順を先頭に付ける）
    getSortValue: (item, field) => {
        const group = String(item.categoryOrder).padStart(3, "0")
        switch (field) {
            case "category": return categorySortKey(item)
            case "name": return `${group}_${item.name}`
            case "unitPrice": return `${group}_${String(item.unitPrice).padStart(10, "0")}`
            case "note": return `${group}_${item.note ?? ""}`
            default: return group
        }
    },
    matchesSearch: (item, query) => {
        const q = query.toLowerCase()
        return [item.category, item.name, item.note ?? "", String(item.unitPrice)]
            .some(value => value.toLowerCase().includes(q))
    },
    getDeleteLabel: (item) => `${item.category} / ${item.name}`,
    getEditFields: (item) => ({
        category: item.category,
        name: item.name,
        unitPrice: String(item.unitPrice),
        note: item.note ?? "",
    }),
    validate: (item, others) => {
        if (!item.category) return "手続き分類を選んでください"
        if (!item.name) return "手続き内容を入力してください"
        return others.some(other => other.category === item.category && other.name === item.name)
            ? "同じ分類に同じ手続き内容の行があります"
            : null
    },
    applyEdit: (item, fields) => ({ ...item, ...toFeeValues(fields) }),
}

/** 入力欄の文字を、行の値へ直す（追加欄と編集欄で共通）。 */
function toFeeValues(fields: Record<string, string>) {
    const category = (fields.category || "").trim()
    return {
        category,
        categoryOrder: administrativeFeeCategoryOrder(category),
        name: (fields.name || "").trim(),
        unitPrice: Number(fields.unitPrice) || 0,
        note: (fields.note || "").trim() || null,
    }
}

const EMPTY_NEW_FIELDS = { name: "", unitPrice: "", note: "" }
const SELECT_CLASS = "flex h-10 w-full min-w-0 rounded-md border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"

function AdministrativeFeesContent() {
    const toast = useToast()
    const [newFields, setNewFields] = useState<Record<string, string>>({
        category: ADMINISTRATIVE_FEE_CATEGORIES[0],
        ...EMPTY_NEW_FIELDS,
    })
    // 分類は続けて足せるように残すので、書きかけには数えない
    const hasNewItemInput = [newFields.name, newFields.unitPrice, newFields.note].some(value => value.trim() !== "")
    const resetNewItem = () => setNewFields(f => ({ ...f, ...EMPTY_NEW_FIELDS }))
    const ml = useMasterList(MASTER_CONFIG, hasNewItemInput)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [isImporting, setIsImporting] = useState(false)

    /** 既定の分類＋いま登録されている分類（Excel で足された分類も選べるように） */
    const categories = useMemo(
        () => [...new Set([...ADMINISTRATIVE_FEE_CATEGORIES, ...ml.items.map(item => item.category)])].filter(Boolean),
        [ml.items],
    )

    const handleAdd = (): boolean => {
        const values = toFeeValues(newFields)
        const sortOrder = Math.max(
            0,
            ...ml.items.filter(item => item.category === values.category).map(item => item.sortOrder + 1),
        )
        const added = ml.handleAdd({ id: nextTempId(), ...values, sortOrder, active: true })
        if (added) resetNewItem()
        return added
    }

    const handleEditKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === "Enter") ml.handleSaveEdit()
        if (e.key === "Escape") ml.handleCancelEdit()
    }

    const handleExport = async () => {
        const XLSX = await import("xlsx-js-style")
        const rows = administrativeFeeItemsToSheetRows(
            [...ml.items].filter(item => item.active !== false).sort((a, b) => categorySortKey(a).localeCompare(categorySortKey(b))),
        )
        const worksheet = XLSX.utils.aoa_to_sheet(rows)
        worksheet["!cols"] = [{ wch: 22 }, { wch: 40 }, { wch: 12 }, { wch: 34 }]
        for (let column = 0; column < 4; column++) {
            const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: column })]
            if (cell) cell.s = { font: { bold: true }, fill: { fgColor: { rgb: "F1F5F9" } } }
        }
        for (let row = 1; row < rows.length; row++) {
            const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: 2 })]
            if (cell) cell.z = "#,##0"
        }
        const workbook = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(workbook, worksheet, ADMINISTRATIVE_FEE_EXCEL_SHEET_NAME)
        XLSX.writeFile(workbook, exportFileName("遺産整理料金表", "xlsx"))
    }

    const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        e.target.value = ""
        if (!file) return
        if (ml.isDirty) {
            toast.warning("保存していない変更があります。先に保存してから取り込んでください")
            return
        }
        setIsImporting(true)
        try {
            const XLSX = await import("xlsx-js-style")
            const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" })
            const sheet = workbook.Sheets[workbook.SheetNames[0]]
            if (!sheet) {
                toast.error("シートが読めませんでした")
                return
            }
            const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: true })
            const { items, errors } = parseAdministrativeFeeSheetRows(rows)
            if (errors.length > 0) {
                toast.error(`取り込めない行があります:\n${errors.slice(0, 5).join("\n")}${errors.length > 5 ? `\nほか${errors.length - 5}件` : ""}`)
                return
            }
            if (items.length === 0) {
                toast.warning("取り込む行がありませんでした")
                return
            }
            const result = await importAdministrativeFeeItems({ items })
            await ml.reload()
            toast.success(`取り込みました（追加 ${result.created}件 / 更新 ${result.updated}件 / 変更なし ${result.unchanged}件）`)
        } catch (error) {
            console.error(error)
            toast.error(error instanceof Error && error.message ? error.message : "取り込み中にエラーが発生しました")
        } finally {
            setIsImporting(false)
        }
    }

    /** 追加欄と編集欄は同じ4項目・同じ並び。 */
    const renderFields = ({ idPrefix, values, onChange, onKeyDown, autoFocus = false }: {
        idPrefix: string
        values: Record<string, string>
        onChange: (field: string, value: string) => void
        onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
        autoFocus?: boolean
    }) => (
        <div className="grid min-w-0 flex-1 items-end gap-3 md:grid-cols-[minmax(150px,180px)_minmax(200px,1fr)_minmax(120px,140px)_minmax(150px,1fr)]">
            <MasterEditField id={`${idPrefix}-category`} label="手続き分類">
                <select
                    id={`${idPrefix}-category`}
                    value={values.category || ""}
                    onChange={(e) => onChange("category", e.target.value)}
                    className={SELECT_CLASS}
                >
                    {categories.map(category => <option key={category} value={category}>{category}</option>)}
                </select>
            </MasterEditField>
            <MasterEditField id={`${idPrefix}-name`} label="手続き内容">
                <Input
                    id={`${idPrefix}-name`}
                    value={values.name || ""}
                    onChange={(e) => onChange("name", e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder="例: 戸籍謄本の取得"
                    className={MASTER_EDIT_INPUT_CLASS}
                    autoFocus={autoFocus}
                />
            </MasterEditField>
            <MasterEditField id={`${idPrefix}-unit-price`} label="料金">
                <CurrencyField
                    id={`${idPrefix}-unit-price`}
                    value={values.unitPrice || undefined}
                    onValueChange={(value) => onChange("unitPrice", value || "")}
                    className={`${MASTER_EDIT_INPUT_CLASS} w-full text-right tabular-nums`}
                />
            </MasterEditField>
            <MasterEditField id={`${idPrefix}-note`} label="備考">
                <Input
                    id={`${idPrefix}-note`}
                    value={values.note || ""}
                    onChange={(e) => onChange("note", e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder="例: 1通あたり"
                    className={MASTER_EDIT_INPUT_CLASS}
                />
            </MasterEditField>
        </div>
    )

    return (
        <MasterListPage<AdministrativeFeeItem>
            ml={ml}
            title="遺産整理料金表"
            entityLabel="手続き"
            intro={
                <details className="rounded-md border px-3 py-2 text-sm">
                    <summary className="cursor-pointer font-medium">料金表の使い方</summary>
                    <div className="mt-2 space-y-1 text-xs leading-relaxed text-muted-foreground">
                        <p>案件詳細の「遺産整理」タブで、この表から手続きを選ぶと単価が入ります。案件側で単価を直しても、この表は変わりません。</p>
                        <p>Excel出力した表を直して取り込むと、手続き分類＋手続き内容が同じ行は料金・備考を上書きし、無い行は追加します（表に無い行はこの画面から消してください）。</p>
                        {ADMINISTRATIVE_FEE_NOTES.map(note => <p key={note}>※ {note}</p>)}
                    </div>
                </details>
            }
            columns={COLUMNS}
            getItemLabel={(item) => item.name}
            searchPlaceholder="手続き分類・手続き内容・備考・料金で検索"
            newItemForm={renderFields({
                idPrefix: "administrative-fee-new",
                values: newFields,
                onChange: (field, value) => setNewFields(f => ({ ...f, [field]: value })),
                onKeyDown: (e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) handleAdd() },
            })}
            hasNewItemInput={hasNewItemInput}
            onAdd={handleAdd}
            onResetNewItem={resetNewItem}
            renderEditRow={(item) => (
                <MasterEditRow onConfirm={ml.handleSaveEdit} onCancel={ml.handleCancelEdit}>
                    {renderFields({
                        idPrefix: `administrative-fee-${item.id}`,
                        values: ml.editingFields,
                        onChange: (field, value) => ml.setEditingFields(f => ({ ...f, [field]: value })),
                        onKeyDown: handleEditKeyDown,
                        autoFocus: true,
                    })}
                </MasterEditRow>
            )}
            groupBy={(item) => item.category || "（未分類）"}
            listToolbar={
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="h-10 rounded-md px-4" onClick={() => { void handleExport() }}>
                        <Download className="mr-1.5 h-4 w-4" />Excel出力
                    </Button>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-10 rounded-md px-4"
                        disabled={isImporting}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <Upload className="mr-1.5 h-4 w-4" />{isImporting ? "取込中..." : "Excel取込"}
                    </Button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        className="hidden"
                        aria-label="料金表の Excel ファイル"
                        onChange={(e) => { void handleImportFile(e) }}
                    />
                </div>
            }
        />
    )
}

export default function AdministrativeFeesPage() {
    return (
        <Suspense fallback={<div className="container mx-auto px-4 py-10"><p className="text-muted-foreground">読み込み中...</p></div>}>
            <AdministrativeFeesContent />
        </Suspense>
    )
}
