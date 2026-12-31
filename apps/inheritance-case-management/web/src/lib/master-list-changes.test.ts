import { describe, expect, it } from "vitest"
import {
    areFieldsChanged,
    countChanges,
    formatChangeCounts,
    getRowChanges,
    mergeFailedChanges,
    pinAddedFirst,
} from "./master-list-changes"

const row = (id: number, name: string, active = true) => ({ id, name, active })

describe("未保存の変更の数え方", () => {
    it("追加・変更・削除を分けて数え、無いものは文に出さない", () => {
        const original = [row(1, "甲"), row(2, "乙"), row(3, "丙")]
        const items = [row(-1, "丁"), row(1, "甲"), row(2, "乙", false)]
        const changes = getRowChanges(original, items)
        expect([...changes]).toEqual([[-1, "added"], [2, "changed"]])
        const counts = countChanges(changes, new Set([3]))
        expect(counts).toEqual({ added: 1, changed: 1, deleted: 1 })
        expect(formatChangeCounts(counts)).toBe("追加1件・変更1件・削除1件")
        expect(formatChangeCounts({ added: 0, changed: 2, deleted: 0 })).toBe("変更2件")
        expect(formatChangeCounts({ added: 0, changed: 0, deleted: 0 })).toBe("")
    })

    it("元に戻した行は変更に数えない", () => {
        const original = [row(1, "甲")]
        expect(getRowChanges(original, [row(1, "甲")]).size).toBe(0)
    })

    it("編集は開いただけでは変更にならない", () => {
        expect(areFieldsChanged({ name: "甲" }, { name: "甲", memo: "" })).toBe(false)
        expect(areFieldsChanged({ name: "甲" }, { name: "乙" })).toBe(true)
    })
})

describe("一部だけ保存できなかったとき", () => {
    it("失敗した追加・変更・削除だけを手元に残し、通った追加は二重にしない", () => {
        const items = [row(-1, "通った追加"), row(-2, "失敗した追加"), row(1, "通った変更"), row(2, "失敗した変更")]
        const latest = [row(1, "通った変更"), row(2, "元の名前"), row(3, "消せなかった行"), row(9, "通った追加")]
        const merged = mergeFailedChanges({ latest, items, failedIds: new Set([-2, 2, 3]) })
        expect(merged.items.map(i => i.name)).toEqual(["失敗した追加", "通った変更", "失敗した変更", "通った追加"])
        expect([...merged.deletedIds]).toEqual([3])
    })

    it("すべて通ったら読み直した一覧そのもの", () => {
        const latest = [row(1, "甲")]
        expect(mergeFailedChanges({ latest, items: [row(-1, "甲")], failedIds: new Set() })).toEqual({
            items: latest,
            deletedIds: new Set(),
        })
    })
})

it("追加したばかりの行は並べ替え後も先頭", () => {
    expect(pinAddedFirst([row(1, "甲"), row(-1, "丁"), row(2, "乙")]).map(i => i.id)).toEqual([-1, 1, 2])
})
