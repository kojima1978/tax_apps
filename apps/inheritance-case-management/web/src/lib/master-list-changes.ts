/**
 * 設定の一覧（料金表・相続人・関係者）の「まだ保存していない変更」の数え方と、保存後の合わせ方。
 * 画面から切り離した純関数だけを置く（追加した行は負の仮 id で持つ）。
 */

export type MasterListItem = { id: number; active: boolean }

export type RowChange = "added" | "changed" | null

export interface ChangeCounts {
    added: number
    changed: number
    deleted: number
}

/** 追加しただけで、まだ保存していない行か。 */
export function isTempId(id: number): boolean {
    return id < 0
}

function isSame(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/** 行ごとの変更の種類。変わっていない行は載せない。 */
export function getRowChanges<T extends MasterListItem>(originalItems: T[], items: T[]): Map<number, "added" | "changed"> {
    const originalById = new Map(originalItems.map(item => [item.id, item]))
    const changes = new Map<number, "added" | "changed">()
    for (const item of items) {
        if (isTempId(item.id)) {
            changes.set(item.id, "added")
            continue
        }
        const original = originalById.get(item.id)
        if (original && !isSame(original, item)) changes.set(item.id, "changed")
    }
    return changes
}

export function countChanges(rowChanges: Map<number, "added" | "changed">, deletedIds: Set<number>): ChangeCounts {
    const kinds = [...rowChanges.values()]
    return {
        added: kinds.filter(kind => kind === "added").length,
        changed: kinds.filter(kind => kind === "changed").length,
        deleted: deletedIds.size,
    }
}

/** 保存バーに出す文。何も無ければ空文字。 */
export function formatChangeCounts({ added, changed, deleted }: ChangeCounts): string {
    return [
        added > 0 && `追加${added}件`,
        changed > 0 && `変更${changed}件`,
        deleted > 0 && `削除${deleted}件`,
    ].filter(Boolean).join("・")
}

/** 編集を始めたときの値から変わったか（開いただけでは変更にしない）。 */
export function areFieldsChanged(initial: Record<string, string>, current: Record<string, string>): boolean {
    const keys = new Set([...Object.keys(initial), ...Object.keys(current)])
    return [...keys].some(key => (initial[key] ?? "") !== (current[key] ?? ""))
}

/**
 * 保存の一部だけ失敗したときに、読み直した一覧へ「失敗した分の手元の変更」だけを戻す。
 * 通った分まで残すと、もう一度保存したときに同じ人を二重に登録してしまう。
 */
export function mergeFailedChanges<T extends MasterListItem>({
    latest,
    items,
    failedIds,
}: {
    /** 保存後にサーバーから読み直した一覧 */
    latest: T[]
    /** 保存を押したときの手元の一覧 */
    items: T[]
    failedIds: Set<number>
}): { items: T[]; deletedIds: Set<number> } {
    const localById = new Map(items.map(item => [item.id, item]))
    const failedAdds = items.filter(item => isTempId(item.id) && failedIds.has(item.id))
    const deletedIds = new Set<number>()
    const kept: T[] = []
    for (const item of latest) {
        if (!failedIds.has(item.id)) {
            kept.push(item)
            continue
        }
        const local = localById.get(item.id)
        if (local) kept.push(local)
        else deletedIds.add(item.id)
    }
    return { items: [...failedAdds, ...kept], deletedIds }
}

/** 追加したばかりの行は、並べ替えに関わらず先頭に置く（どこに入ったか探さずに済む）。 */
export function pinAddedFirst<T extends MasterListItem>(items: T[]): T[] {
    const added = items.filter(item => isTempId(item.id))
    return added.length === 0 ? items : [...added, ...items.filter(item => !isTempId(item.id))]
}
