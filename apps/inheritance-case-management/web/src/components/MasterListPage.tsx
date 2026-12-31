"use client"

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { StickyActionBar } from "@/components/ui/StickyActionBar"
import { MasterReturnLink } from "@/components/master-list/MasterReturnLink"
import { MasterListTable } from "@/components/master-list/MasterListTable"
import { MasterLoadError } from "@/components/master-list/MasterLoadError"
import { MasterSearchControl } from "@/components/master-list/MasterSearchControl"
import { Pagination } from "@/components/cases/Pagination"
import type { useMasterList } from "@/hooks/use-master-list"
import type { ColumnDef, MasterListItem } from "@/components/master-list/types"

export type { ColumnDef } from "@/components/master-list/types"

const PAGE_SIZES = [25, 50, 100]

interface MasterListPageProps<T extends MasterListItem> {
    /** useMasterList の返り値。一覧・編集・保存の状態はここから読む。 */
    ml: ReturnType<typeof useMasterList<T, never, never>>
    title: string
    entityLabel: string
    /** 見出しの下に置く案内（たたんだ使い方など）。 */
    intro?: ReactNode
    searchPlaceholder: string
    columns: ColumnDef<T>[]
    getItemLabel: (item: T) => string
    newItemForm: ReactNode
    hasNewItemInput: boolean
    /** 追加欄の内容を一覧へ足す。不備があれば false。 */
    onAdd: () => boolean
    onResetNewItem: () => void
    renderEditRow: (item: T) => ReactNode
    groupBy?: (item: T) => string
    listToolbar?: ReactNode
}

export function MasterListPage<T extends MasterListItem>({
    ml,
    title,
    entityLabel,
    intro,
    searchPlaceholder,
    columns,
    getItemLabel,
    newItemForm,
    hasNewItemInput,
    onAdd,
    onResetNewItem,
    renderEditRow,
    groupBy,
    listToolbar,
}: MasterListPageProps<T>) {
    const { items, page, pageSize, isDirty, isSaving } = ml
    const filteredItems = ml.filteredAndSortedItems
    const paginatedItems = useMemo(() => {
        const start = (page - 1) * pageSize
        return filteredItems.slice(start, start + pageSize)
    }, [filteredItems, page, pageSize])

    // 追加欄は使うときだけ開く。常に出すと、スマホでは一覧が画面の外へ押し出される
    const [isAddOpen, setIsAddOpen] = useState(false)
    const addFormRef = useRef<HTMLDivElement>(null)
    const addFormId = useId()
    const focusAddForm = () => addFormRef.current?.querySelector<HTMLElement>("input, select")?.focus()
    useEffect(() => {
        if (isAddOpen) focusAddForm()
    }, [isAddOpen])

    const handleAdd = () => {
        if (onAdd()) focusAddForm()
    }
    const handleCloseAdd = () => {
        if (hasNewItemInput && !confirm("入力した内容を消して閉じますか？")) return
        onResetNewItem()
        setIsAddOpen(false)
    }
    /** 追加欄に書いたまま保存を押したときは、追加してから保存する。 */
    const handleSave = () => {
        if (hasNewItemInput && !onAdd()) return
        void ml.handleSave()
    }
    const handleDiscard = () => {
        if (ml.handleDiscard()) onResetNewItem()
    }

    return (
        <div className="container mx-auto py-10 max-w-[1180px] relative pb-24 px-4">
            <MasterReturnLink returnTo={ml.returnTo} />

            <div className="mb-4 flex items-center justify-between gap-3">
                <h1 className="text-xl font-bold">{title}</h1>
                <Button
                    variant="outline"
                    onClick={isAddOpen ? handleCloseAdd : () => setIsAddOpen(true)}
                    aria-expanded={isAddOpen}
                    aria-controls={addFormId}
                    className="h-10 shrink-0 rounded-md px-4"
                >
                    {isAddOpen ? <X className="mr-1.5 h-4 w-4" /> : <Plus className="mr-1.5 h-4 w-4" />}
                    {isAddOpen ? "追加欄を閉じる" : `${entityLabel}を追加`}
                </Button>
            </div>

            <div className={isSaving ? "pointer-events-none space-y-4 opacity-70" : "space-y-4"} aria-busy={isSaving}>
                {intro}

                <div id={addFormId} ref={addFormRef} hidden={!isAddOpen} className="border-y py-3">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                        {newItemForm}
                        <Button onClick={handleAdd} variant="outline" className="h-10 shrink-0 rounded-md px-5 lg:self-end">
                            一覧に追加
                        </Button>
                    </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <MasterSearchControl
                        value={ml.searchQuery}
                        placeholder={searchPlaceholder}
                        label={`${title}を検索`}
                        onChange={ml.handleSearchChange}
                    />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
                        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={ml.showInactive}
                                onChange={ml.handleToggleShowInactive}
                                className="h-4 w-4"
                            />
                            無効も表示
                        </label>
                        {listToolbar}
                    </div>
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span>
                            {filteredItems.length === items.length
                                ? `${items.length}件`
                                : `${items.length}件中 ${filteredItems.length}件を表示`}
                        </span>
                        {filteredItems.length > PAGE_SIZES[0] && (
                            <label className="flex items-center gap-2">
                                1ページの件数
                                <select
                                    value={pageSize}
                                    onChange={(e) => ml.handlePageSizeChange(Number(e.target.value))}
                                    className="h-9 rounded border bg-background pl-2 pr-6 text-xs"
                                >
                                    {PAGE_SIZES.map(size => <option key={size} value={size}>{size}件</option>)}
                                </select>
                            </label>
                        )}
                    </div>
                    {ml.isLoading ? (
                        <p className="text-muted-foreground text-sm">読み込み中...</p>
                    ) : ml.loadError ? (
                        /* 「登録されていません」と出すと読めなかったことが隠れる。理由と読み直す口を出す。 */
                        <MasterLoadError label={`${entityLabel}の一覧`} message={ml.loadError} onReload={ml.reload} />
                    ) : items.length === 0 ? (
                        <p className="text-muted-foreground text-sm">{entityLabel}が登録されていません。</p>
                    ) : filteredItems.length === 0 ? (
                        <p className="text-muted-foreground text-sm">条件に一致する{entityLabel}がありません。</p>
                    ) : (
                        <>
                            <MasterListTable
                                columns={columns}
                                filteredItems={paginatedItems}
                                rowChanges={ml.rowChanges}
                                editingId={ml.editingId}
                                getItemLabel={getItemLabel}
                                renderEditRow={renderEditRow}
                                onStartEdit={ml.handleStartEdit}
                                onToggleActive={ml.handleToggleActive}
                                onPermanentDelete={ml.handlePermanentDelete}
                                sortFields={ml.sortFields}
                                sortField={ml.sortField}
                                sortOrder={ml.sortOrder}
                                onSort={ml.handleSort}
                                groupBy={groupBy}
                            />
                            <Pagination
                                page={page}
                                pageSize={pageSize}
                                total={filteredItems.length}
                                totalPages={ml.totalPages}
                                onPageChange={ml.handlePageChange}
                            />
                        </>
                    )}
                </div>
            </div>

            <StickyActionBar className="items-center">
                <p className="mr-auto min-w-0 text-sm" aria-live="polite">
                    {isDirty && <span className="font-bold">未保存: {ml.changeSummary}</span>}
                </p>
                {isDirty && (
                    <Button variant="ghost" onClick={handleDiscard} disabled={isSaving} className="px-3">
                        取り消す
                    </Button>
                )}
                <Button onClick={handleSave} disabled={isSaving || !isDirty} className="min-w-[120px]">
                    {isSaving ? "保存中..." : "変更を保存"}
                </Button>
            </StickyActionBar>
        </div>
    )
}
