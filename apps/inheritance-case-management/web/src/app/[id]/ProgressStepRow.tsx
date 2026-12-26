import { CalendarCheck } from "lucide-react"
import { EditableRow, RowActions, RowSummary } from "@/components/schedule/EditableRow"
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
    /** 工程表から写した、まだ済んでいない最初の回 */
    isNext: boolean
    index: number
    count: number
    isOpen: boolean
    onToggle: () => void
    onChange: (step: ProgressStep) => void
    onMove: (to: number) => void
    onRemove: () => void
}

/** 工程メモの1行。完了だけは行を開かずに入れられる */
export function ProgressStepRow({ step, planned = "", isNext, index, count, isOpen, onToggle, onChange, onMove, onRemove }: ProgressStepRowProps) {
    const name = progressStepLabel(step)
    const { round, title } = splitRound(name)
    return (
        <li>
            <EditableRow name={name} isOpen={isOpen} onToggle={onToggle} isHighlighted={isNext}
                summary={<RowSummary round={round} timing={planned} title={title} note={step.memo?.trim()} badges={[
                    step.date ? { label: `完了 ${formatWareki(step.date)}`, tone: "slate" } : null,
                    isNext && { label: "次の予定", tone: "blue" },
                ]} />}
                action={!step.date && (
                    <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={`${name}の完了日に今日を入れる`}
                        onClick={() => onChange({ ...step, date: todayIsoDate() })}>
                        <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />今日完了
                    </Button>
                )}>
                <div className="grid gap-x-4 gap-y-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                    <label className="space-y-1">
                        <span className="block text-xs text-slate-600">完了日</span>
                        <Input type="date" value={step.date || ""} aria-label={`${name}の完了日`} onChange={event => onChange({ ...step, date: event.target.value || null })} />
                    </label>
                    <label className="space-y-1">
                        <span className="block text-xs text-slate-600">備考</span>
                        <Input placeholder="場所、結果など" value={step.memo || ""} aria-label={`${name}の備考`} onChange={event => onChange({ ...step, memo: event.target.value })} />
                    </label>
                </div>
                <RowActions name={name} move={{ index, count, onMove }} onRemove={onRemove} />
            </EditableRow>
        </li>
    )
}
