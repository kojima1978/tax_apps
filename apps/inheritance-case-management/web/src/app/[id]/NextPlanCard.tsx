import { useState } from "react"
import { CalendarCheck } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { todayIsoDate } from "@/lib/date-utils"
import { progressStepLabel } from "@/lib/progress-utils"
import type { ProgressStep } from "@/types/shared"

interface NextPlanCardProps {
    progress: readonly ProgressStep[]
    /** 次に進める工程。全部済んでいれば無い */
    nextStep?: ProgressStep
    /** 工程表の予定の時期。工程表が無ければ空文字 */
    timing: string
    isOverdue: boolean
    onChange: (step: ProgressStep) => void
    /** 工程表にある回の「決定した日付」。工程表と同じ値を直す。工程表に無い工程では渡さない */
    decided?: { date: string; onChange: (date: string) => void }
}

/** 進捗タブの工程表・工程メモのすぐ上。次にすることと、決定した日付・「今日完了」だけを出す */
export function NextPlanCard({ progress, nextStep, timing, isOverdue, onChange, decided }: NextPlanCardProps) {
    // 押した直後は結果と「取り消す」を出す。次の工程へすぐ替えると、二度押しで次の工程まで完了になる
    const [justDoneId, setJustDoneId] = useState<string | null>(null)
    const today = todayIsoDate()
    const justDone = progress.find(step => step.id === justDoneId && step.date === today)
    if (!justDone && !nextStep) return null

    return (
        <section aria-label="次の予定" className="rounded-lg border bg-card/50 p-3">
            {justDone && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p role="status" className="min-w-0 text-sm">「{progressStepLabel(justDone)}」を今日完了にしました</p>
                    <Button type="button" variant="ghost" size="sm" onClick={() => { onChange({ ...justDone, date: null }); setJustDoneId(null) }}>取り消す</Button>
                </div>
            )}
            {nextStep && (
                <div className={`flex flex-wrap items-center justify-between gap-2 ${justDone ? "mt-2 border-t pt-2" : ""}`}>
                    <div className="min-w-0">
                        <h3 className="text-xs font-normal text-muted-foreground">次の予定</h3>
                        <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm font-semibold">
                            <span>{progressStepLabel(nextStep)}</span>
                            {timing && <span className="font-normal">{timing}</span>}
                        </p>
                        {isOverdue && <p className="mt-0.5 text-xs font-medium text-amber-800">予定を過ぎています</p>}
                    </div>
                    {decided && (
                        <label className="flex items-center gap-2 text-xs text-muted-foreground sm:ml-auto">
                            <span className="shrink-0">決定した日付</span>
                            <Input key={nextStep.id} type="date" className="w-40 text-foreground" aria-label={`次の予定「${progressStepLabel(nextStep)}」の決定した日付`}
                                value={decided.date} onChange={event => decided.onChange(event.target.value)} />
                        </label>
                    )}
                    {!justDone && (
                        <Button type="button" variant="outline" size="sm" className="h-11 shrink-0" aria-label={`次の予定「${progressStepLabel(nextStep)}」の完了日に今日を入れる`}
                            onClick={() => { onChange({ ...nextStep, date: today }); setJustDoneId(nextStep.id) }}>
                            <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />今日完了
                        </Button>
                    )}
                </div>
            )}
        </section>
    )
}
