import { CalendarCheck } from "lucide-react"
import { EditableRow, RowSummary } from "@/components/schedule/EditableRow"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { todayIsoDate } from "@/lib/date-utils"
import { formatWareki } from "@/lib/japanese-era"
import { progressStepLabel, splitRound } from "@/lib/progress-utils"
import type { ProgressStep } from "@/types/shared"

interface ProgressStepRowProps {
    step: ProgressStep
    /** 工程表の予定の時期（工程表から写した工程だけ） */
    planned?: string
    /** まだ済んでいない最初の工程 */
    isNext: boolean
    /** 次の予定の時期を過ぎている */
    isOverdue: boolean
    isOpen: boolean
    onToggle: () => void
    onChange: (step: ProgressStep) => void
}

/**
 * 工程メモの1行。完了だけは行を開かずに入れられる。
 * 回数と順番は工程表（お客様用）で決めるので、ここには増減も並べ替えも置かない
 */
export function ProgressStepRow({ step, planned = "", isNext, isOverdue, isOpen, onToggle, onChange }: ProgressStepRowProps) {
    const name = progressStepLabel(step)
    const { round, title } = splitRound(name)
    const today = todayIsoDate()
    return (
        <li>
            <EditableRow name={name} isOpen={isOpen} onToggle={onToggle} isHighlighted={isNext}
                summary={<RowSummary round={round} timing={planned} title={title} note={isOpen ? "" : step.memo?.trim()} badges={[
                    step.date ? { label: `完了 ${formatWareki(step.date)}`, tone: "slate" } : null,
                    isNext && { label: "次の予定", tone: "blue" },
                    isOverdue && { label: "予定を過ぎています", tone: "amber" },
                ]} />}
                action={!step.date ? (
                    <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={`${name}の完了日に今日を入れる`}
                        onClick={() => onChange({ ...step, date: today })}>
                        <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />今日完了
                    </Button>
                ) : step.date === today && (
                    // 押し間違いは、行を開かずにその場で戻せる
                    <Button type="button" variant="ghost" size="sm" className="shrink-0" aria-label={`${name}の完了を取り消す`}
                        onClick={() => onChange({ ...step, date: null })}>
                        取り消す
                    </Button>
                )}>
                <div className="space-y-3">
                    <label className="block space-y-1 sm:w-50">
                        <span className="block text-xs text-slate-600">完了日</span>
                        <Input type="date" value={step.date || ""} aria-label={`${name}の完了日`} onChange={event => onChange({ ...step, date: event.target.value || null })} />
                    </label>
                    <label className="block space-y-1">
                        <span className="block text-xs text-slate-600">備考</span>
                        {/* 書いた量に合わせて縦に伸びる（対応していないブラウザでは、下端を引いて広げられる） */}
                        <textarea rows={4} placeholder="場所、話した内容、次回までの宿題など" value={step.memo || ""} aria-label={`${name}の備考`}
                            className="block min-h-28 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm [field-sizing:content] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onChange={event => onChange({ ...step, memo: event.target.value })} />
                    </label>
                </div>
            </EditableRow>
        </li>
    )
}
