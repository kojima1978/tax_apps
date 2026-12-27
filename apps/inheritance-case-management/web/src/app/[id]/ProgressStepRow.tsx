import { CalendarCheck } from "lucide-react"
import { EditableRow, RowSummary } from "@/components/schedule/EditableRow"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { todayIsoDate } from "@/lib/date-utils"
import { formatWareki } from "@/lib/japanese-era"
import { formatCompactDate } from "@/lib/next-plan"
import { progressStepLabel, splitRound } from "@/lib/progress-utils"
import type { ProgressStep } from "@/types/shared"

interface ProgressStepRowProps {
    step: ProgressStep
    /** 工程表の予定の時期（工程表から写した工程だけ） */
    planned?: string
    /** 工程表の予定の時期の元の値。決定した日付があれば `YYYY-MM-DD`、月だけなら `YYYY-MM` */
    plannedDate?: string
    /** まだ済んでいない最初の工程 */
    isNext: boolean
    /** 次の予定の時期を過ぎている */
    isOverdue: boolean
    isOpen: boolean
    onToggle: () => void
    onChange: (step: ProgressStep) => void
}

/**
 * 開いたらすぐ備考を書けるようにする。スマホでは画面のキーボードが勝手に出るので動かさない。
 * 位置を合わせるのは EditableRow に任せる
 */
const focusWithMouse = (field: HTMLTextAreaElement | null) => {
    if (field && window.matchMedia("(pointer: fine)").matches) field.focus({ preventScroll: true })
}

/**
 * 工程メモの1行。次の予定の完了だけは行を開かずに入れられる（どの行にもボタンを並べると、次の予定が埋もれる）。
 * 回数と順番は工程表（お客様用）で決めるので、ここには増減も並べ替えも置かない
 */
export function ProgressStepRow({ step, planned = "", plannedDate = "", isNext, isOverdue, isOpen, onToggle, onChange }: ProgressStepRowProps) {
    const name = progressStepLabel(step)
    const { round, title } = splitRound(name)
    const today = todayIsoDate()
    // 済んだ日を入れる欄なので、まだ来ていない日は勧めない
    const canUseDecidedDate = plannedDate.length === 10 && plannedDate < today
    const setDate = (date: string | null) => onChange({ ...step, date })
    return (
        <li>
            <EditableRow name={name} isOpen={isOpen} onToggle={onToggle} isHighlighted={isNext}
                summary={<RowSummary round={round} timing={planned} title={title} note={isOpen ? "" : step.memo?.trim()} badges={[
                    step.date ? { label: `完了 ${formatWareki(step.date)}`, tone: "slate" } : null,
                    isNext && { label: "次の予定", tone: "blue" },
                    isOverdue && { label: "予定を過ぎています", tone: "amber" },
                ]} />}
                action={!isOpen && (isNext && !step.date ? (
                    <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={`${name}の完了日に今日を入れる`}
                        onClick={() => setDate(today)}>
                        <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />今日完了
                    </Button>
                ) : step.date === today && (
                    // 押し間違いは、行を開かずにその場で戻せる
                    <Button type="button" variant="ghost" size="sm" className="shrink-0" aria-label={`${name}の完了を取り消す`}
                        onClick={() => setDate(null)}>
                        取り消す
                    </Button>
                ))}>
                <div className="grid gap-3 md:grid-cols-[12.5rem_minmax(0,1fr)] md:gap-4">
                    <div className="space-y-1">
                        <label className="block space-y-1">
                            <span className="block text-xs text-slate-600">完了日</span>
                            <Input type="date" value={step.date || ""} aria-label={`${name}の完了日`} onChange={event => setDate(event.target.value || null)} />
                        </label>
                        <div className="flex flex-wrap gap-1">
                            {step.date ? (
                                <Button type="button" variant="ghost" size="sm" aria-label={`${name}の完了を取り消す`} onClick={() => setDate(null)}>完了を取り消す</Button>
                            ) : <>
                                <Button type="button" variant="outline" size="sm" aria-label={`${name}の完了日に今日を入れる`} onClick={() => setDate(today)}>今日</Button>
                                {canUseDecidedDate && (
                                    <Button type="button" variant="outline" size="sm" aria-label={`${name}の完了日に予定の日を入れる`} onClick={() => setDate(plannedDate)}>
                                        予定の日 {formatCompactDate(plannedDate)}
                                    </Button>
                                )}
                            </>}
                        </div>
                    </div>
                    <label className="block space-y-1">
                        <span className="block text-xs text-slate-600">備考</span>
                        {/* 書いた量に合わせて縦に伸びる（対応していないブラウザでは、下端を引いて広げられる） */}
                        <textarea ref={focusWithMouse} rows={4} placeholder="場所、話した内容、次回までの宿題など" value={step.memo || ""} aria-label={`${name}の備考`}
                            className="block min-h-28 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm [field-sizing:content] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onChange={event => onChange({ ...step, memo: event.target.value })} />
                    </label>
                </div>
            </EditableRow>
        </li>
    )
}
