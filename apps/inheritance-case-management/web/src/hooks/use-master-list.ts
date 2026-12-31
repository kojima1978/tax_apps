"use client"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useToast } from "@/components/ui/Toast"
import { useLinkLeaveGuard } from "@/hooks/use-link-leave-guard"
import { parseError } from "@/hooks/use-error-handler"
import {
    areFieldsChanged,
    countChanges,
    formatChangeCounts,
    getRowChanges,
    isTempId,
    mergeFailedChanges,
    pinAddedFirst,
    type MasterListItem,
} from "@/lib/master-list-changes"

type SortOrder = "asc" | "desc"

export interface MasterListConfig<T extends MasterListItem, C, U> {
    fetchAll: () => Promise<T[]>
    create: (data: C) => Promise<T>
    update: (id: number, data: U) => Promise<T>
    remove: (id: number) => Promise<void>
    getCreatePayload: (item: T) => C
    getUpdatePayload: (item: T) => U
    entityLabel: string
    savedParam: string
    /** 見出しで並べ替えられる列。 */
    sortFields: string[]
    defaultSortField?: string
    getSortValue: (item: T, field: string) => string
    matchesSearch?: (item: T, query: string) => boolean
    getDeleteLabel: (item: T) => string
    getPermanentDeleteBlockMessage?: (item: T) => string | null
    /** 編集欄に入れる値。 */
    getEditFields: (item: T) => Record<string, string>
    /** 編集・追加した内容の不備。問題なければ null。others は自分以外の行。 */
    validate: (item: T, others: T[]) => string | null
    applyEdit: (item: T, fields: Record<string, string>) => T
}

type SaveOperation = { id: number; run: () => Promise<unknown> }

function collectSaveOperations<T extends MasterListItem, C, U>(
    config: MasterListConfig<T, C, U>,
    originalItems: T[],
    items: T[],
    deletedIds: Set<number>,
): SaveOperation[] {
    const changes = getRowChanges(originalItems, items)
    return [
        ...[...deletedIds].map(id => ({ id, run: () => config.remove(id) })),
        ...items.filter(item => changes.has(item.id)).map(item => ({
            id: item.id,
            run: (): Promise<unknown> => changes.get(item.id) === "added"
                ? config.create(config.getCreatePayload(item))
                : config.update(item.id, config.getUpdatePayload(item)),
        })),
    ]
}

// Counter for temporary IDs (negative numbers indicate unsaved items)
let tempIdCounter = 0;
export function nextTempId(): number {
    return --tempIdCounter;
}

export function useMasterList<T extends MasterListItem, C, U>(
    config: MasterListConfig<T, C, U>,
    /** 追加欄に書きかけがあるか。離れるときの警告と保存ボタンに含める。 */
    hasNewItemInput = false,
) {
    const router = useRouter()
    const toast = useToast()
    const searchParams = useSearchParams()
    const returnTo = searchParams.get("returnTo")

    const configRef = useRef(config)
    configRef.current = config

    const [originalItems, setOriginalItems] = useState<T[]>([])
    const [items, setItemsState] = useState<T[]>([])
    // 「追加・確定してそのまま保存」を1回の操作で続けて行うため、最新の一覧を ref でも持つ
    const itemsRef = useRef<T[]>([])
    const setItems = useCallback((next: T[]) => {
        itemsRef.current = next
        setItemsState(next)
    }, [])
    const [deletedIds, setDeletedIds] = useState<Set<number>>(new Set())

    const [sortField, setSortField] = useState<string | null>(config.defaultSortField ?? null)
    const [sortOrder, setSortOrder] = useState<SortOrder>("asc")
    const [showInactive, setShowInactive] = useState(true)
    const [searchQuery, setSearchQuery] = useState("")

    const [page, setPage] = useState(1)
    const [pageSize, setPageSize] = useState(25)

    const [editingId, setEditingId] = useState<number | null>(null)
    const [editingFields, setEditingFields] = useState<Record<string, string>>({})
    const [initialFields, setInitialFields] = useState<Record<string, string>>({})

    const [isSaving, setIsSaving] = useState(false)
    const [isLoading, setIsLoading] = useState(true)
    // 読み込みに失敗したことを持つ。握り潰すと空の一覧として描かれ、
    // 「まだ1件も登録していない」と「読めなかった」が画面で区別できない。
    const [loadError, setLoadError] = useState<string | null>(null)
    const rowChanges = useMemo(() => getRowChanges(originalItems, items), [items, originalItems])
    const isEditingChanged = editingId !== null && areFieldsChanged(initialFields, editingFields)
    const isDirty = rowChanges.size > 0 || deletedIds.size > 0 || isEditingChanged || hasNewItemInput
    const changeSummary = [
        formatChangeCounts(countChanges(rowChanges, deletedIds)),
        (isEditingChanged || hasNewItemInput) && "入力中",
    ].filter(Boolean).join("・")

    const closeEdit = useCallback(() => {
        setEditingId(null)
        setEditingFields({})
        setInitialFields({})
    }, [])

    const reload = useCallback(async () => {
        setIsLoading(true)
        try {
            const data = await configRef.current.fetchAll()
            setOriginalItems(data)
            setItems(data)
            setDeletedIds(new Set())
            setLoadError(null)
        } catch (e) {
            console.error(e)
            const info = parseError(e)
            setLoadError(info.status ? `${info.message}（HTTP ${info.status}）` : info.message)
        } finally {
            setIsLoading(false)
        }
    }, [setItems])

    useEffect(() => {
        void reload()
    }, [reload])

    useEffect(() => {
        if (!isDirty) return

        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            e.preventDefault()
            e.returnValue = ''
        }
        window.addEventListener('beforeunload', handleBeforeUnload)
        return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [isDirty])
    useLinkLeaveGuard(isDirty)

    /** 編集中の行を一覧へ確定する。不備があれば知らせて false（編集は開いたまま）。 */
    const commitEdit = useCallback((): boolean => {
        if (editingId === null) return true
        const target = itemsRef.current.find(item => item.id === editingId)
        if (target && isEditingChanged) {
            const cfg = configRef.current
            const next = cfg.applyEdit(target, editingFields)
            const problem = cfg.validate(next, itemsRef.current.filter(item => item.id !== editingId))
            if (problem) {
                toast.warning(problem)
                return false
            }
            setItems(itemsRef.current.map(item => item.id === editingId ? next : item))
        }
        closeEdit()
        return true
    }, [closeEdit, editingFields, editingId, isEditingChanged, setItems, toast])

    const handleSave = useCallback(async () => {
        if (!commitEdit()) return
        const cfg = configRef.current
        const current = itemsRef.current
        const operations = collectSaveOperations(cfg, originalItems, current, deletedIds)
        if (operations.length === 0) return

        setIsSaving(true)
        try {
            const results = await Promise.allSettled(operations.map(operation => operation.run()))
            const failedIds = new Set(operations.filter((_, i) => results[i].status === "rejected").map(o => o.id))
            const failure = results.find(result => result.status === "rejected")

            // 1件も通っていなければ手元はそのまま。通ったものがあれば読み直して、失敗分だけを手元に残す
            if (failedIds.size < operations.length) {
                let latest: T[]
                try {
                    latest = await cfg.fetchAll()
                } catch (e) {
                    console.error(e)
                    // 手元の「追加」を残すと、もう一度の保存で二重に登録される。一覧を閉じて読み直してもらう
                    setOriginalItems([])
                    setItems([])
                    setDeletedIds(new Set())
                    setLoadError(failedIds.size > 0
                        ? `${failedIds.size}件は保存できませんでした。読み直して確かめてください。`
                        : "保存しましたが、一覧を読み直せませんでした。")
                    return
                }
                const merged = mergeFailedChanges({ latest, items: current, failedIds })
                setOriginalItems(latest)
                setItems(merged.items)
                setDeletedIds(merged.deletedIds)
                router.refresh()
            }

            if (failure) {
                console.error(failure.reason)
                const reason = failure.reason instanceof Error && failure.reason.message
                    ? failure.reason.message
                    : "保存中にエラーが発生しました"
                toast.error(failedIds.size < operations.length
                    ? `${operations.length}件のうち${failedIds.size}件を保存できませんでした。${reason}`
                    : reason)
                return
            }

            if (returnTo) {
                const separator = returnTo.includes("?") ? "&" : "?"
                router.push(`${returnTo}${separator}saved=${cfg.savedParam}`)
            } else {
                toast.success("変更を保存しました")
            }
        } finally {
            setIsSaving(false)
        }
    }, [commitEdit, deletedIds, originalItems, returnTo, router, setItems, toast])

    /** 保存していない変更をすべて捨てて、保存済みの一覧へ戻す。 */
    const handleDiscard = useCallback((): boolean => {
        if (!confirm("保存していない変更をすべて取り消しますか？")) return false
        setItems(originalItems)
        setDeletedIds(new Set())
        closeEdit()
        return true
    }, [closeEdit, originalItems, setItems])

    /** 行を追加する。不備があれば知らせて false。追加した行が見えるよう検索とページも戻す。 */
    const handleAdd = useCallback((newItem: T): boolean => {
        const problem = configRef.current.validate(newItem, itemsRef.current)
        if (problem) {
            toast.warning(problem)
            return false
        }
        setItems([newItem, ...itemsRef.current])
        setSearchQuery("")
        setPage(1)
        return true
    }, [setItems, toast])

    const handleToggleActive = useCallback((id: number) => {
        setItems(itemsRef.current.map(item =>
            item.id === id ? { ...item, active: !item.active } : item
        ))
    }, [setItems])

    const handlePermanentDelete = useCallback((id: number) => {
        const item = items.find(i => i.id === id)
        if (!item) return

        const label = configRef.current.getDeleteLabel(item)
        // 追加しただけの行は、まだどこにも保存していないので無効化を挟まずに消せる
        if (isTempId(id)) {
            if (!confirm(`追加した「${label}」を取り消しますか？`)) return
            setItems(itemsRef.current.filter(i => i.id !== id))
            return
        }

        if (item.active !== false) {
            toast.warning("完全削除するには、まず無効化してください。")
            return
        }

        const blockMessage = configRef.current.getPermanentDeleteBlockMessage?.(item)
        if (blockMessage) {
            toast.warning(blockMessage)
            return
        }

        if (!confirm(`「${label}」を一覧から削除しますか？\n（「変更を保存」を押すまで確定しません）`)) return

        setItems(itemsRef.current.filter(i => i.id !== id))
        setDeletedIds(prev => new Set(prev).add(id))
    }, [items, setItems, toast])

    /** 別の行を編集中なら、その行を確定してから開く（黙って捨てない）。 */
    const handleStartEdit = useCallback((item: T) => {
        if (!commitEdit()) return
        const fields = configRef.current.getEditFields(item)
        setEditingId(item.id)
        setEditingFields(fields)
        setInitialFields(fields)
    }, [commitEdit])

    const handleToggleShowInactive = useCallback(() => {
        setShowInactive(prev => !prev)
    }, [])

    const handleSearchChange = useCallback((value: string) => {
        setSearchQuery(value)
    }, [])

    const handleSort = useCallback((field: string) => {
        setSortField(prev => {
            if (prev === field) {
                setSortOrder(o => o === "asc" ? "desc" : "asc")
                return prev
            }
            setSortOrder("asc")
            return field
        })
    }, [])

    const filteredAndSortedItems = useMemo(() => {
        let filtered = items
        if (!showInactive) {
            filtered = items.filter(item => item.active !== false)
        }
        const trimmedQuery = searchQuery.trim()
        const matchesSearch = configRef.current.matchesSearch
        if (trimmedQuery && matchesSearch) {
            filtered = filtered.filter(item => matchesSearch(item, trimmedQuery))
        }
        if (!sortField) return pinAddedFirst(filtered)

        const getSortValue = configRef.current.getSortValue
        return pinAddedFirst([...filtered].sort((a, b) => {
            const aValue = getSortValue(a, sortField)
            const bValue = getSortValue(b, sortField)
            const comparison = aValue.localeCompare(bValue, "ja")
            return sortOrder === "asc" ? comparison : -comparison
        }))
    }, [items, searchQuery, sortField, sortOrder, showInactive])

    // ── Pagination ──────────────────────────────────────────
    const totalPages = Math.max(1, Math.ceil(filteredAndSortedItems.length / pageSize))
    const currentPage = Math.min(page, totalPages)

    useEffect(() => { setPage(1) }, [searchQuery, showInactive, sortField, sortOrder])

    const handlePageChange = useCallback((newPage: number) => {
        setPage(newPage)
    }, [])

    const handlePageSizeChange = useCallback((newSize: number) => {
        setPageSize(newSize)
        setPage(1)
    }, [])

    return {
        items,
        filteredAndSortedItems,
        rowChanges,
        changeSummary,
        sortFields: config.sortFields,
        sortField,
        sortOrder,
        isDirty,
        isSaving,
        isLoading,
        loadError,
        reload,
        searchQuery,
        showInactive,
        handleSearchChange,
        handleToggleShowInactive,
        editingId,
        editingFields,
        setEditingFields,
        returnTo,
        handleSave,
        handleDiscard,
        handleAdd,
        handleToggleActive,
        handlePermanentDelete,
        handleStartEdit,
        handleSaveEdit: commitEdit,
        handleCancelEdit: closeEdit,
        handleSort,
        page: currentPage,
        pageSize,
        totalPages,
        handlePageChange,
        handlePageSizeChange,
    }
}
