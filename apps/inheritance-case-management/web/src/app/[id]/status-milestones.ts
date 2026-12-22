import type { InheritanceCase } from "@/types/shared"
import { MILESTONE_DATES, isMilestoneTriggered, type MilestoneDateField } from "@/types/constants"

type MilestoneDates = Partial<Record<MilestoneDateField, string>>

/** 画面を開いている間だけ持つ、ステータスを戻す前の日付 */
export interface MilestoneMemory {
    /** 消す前に入っていた日付 */
    dates: MilestoneDates
    /** この画面で今日の日付を自動で入れた欄。押し間違いの日付なので覚えない */
    autoFilled: MilestoneDates
}

export const emptyMilestoneMemory = (): MilestoneMemory => ({ dates: {}, autoFilled: {} })

/**
 * ステータスを選んだときの節目の日付。到達していない段階の日付は消し、到達した段階の空欄を埋める。
 * 埋めるのは「この画面で消した日付 → 保存済みの日付 → 今日」の順。
 * 押し間違えて戻しただけで、実際の申告日・請求日・入金日が今日に変わらないようにする。
 */
export function selectStatusWithMilestones({ data, status, memory, saved, today }: {
    data: InheritanceCase
    status: InheritanceCase["status"]
    memory: MilestoneMemory
    saved: InheritanceCase
    today: string
}): { patch: Partial<InheritanceCase>; memory: MilestoneMemory } {
    const patch: Partial<InheritanceCase> = { status }
    const next: MilestoneMemory = { dates: { ...memory.dates }, autoFilled: { ...memory.autoFilled } }

    for (const { field } of MILESTONE_DATES) {
        const current = data[field]
        if (current && (current === saved[field] || current !== memory.autoFilled[field])) {
            next.dates[field] = current
        }

        if (!isMilestoneTriggered(field, status)) {
            patch[field] = null
        } else if (!current) {
            const known = next.dates[field] ?? saved[field]
            patch[field] = known || today
            if (!known) next.autoFilled[field] = today
        }
    }
    return { patch, memory: next }
}
