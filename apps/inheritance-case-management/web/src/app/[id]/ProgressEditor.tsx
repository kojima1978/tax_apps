"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CalendarRange, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/Button"
import type { InheritanceCase, ProgressStep } from "@/types/shared"
import { getCaseSchedule } from "@/lib/api/cases"
import { addVisitStep, getLastRoundIndex, isScheduleProgress, progressStepLabel, removeProgressStep, scheduleProgressId, DEFAULT_PROGRESS_STEPS } from "@/lib/progress-utils"
import { formatScheduleTiming, resolveScheduleTimings } from "@/lib/schedule-plan"
import { ProgressStatusSummary } from "./ProgressStatusSummary"
import { ProgressStepRow } from "./ProgressStepRow"

/** 工程表の予定の時期を引くための写し。工程表の画面とは鍵を分ける（あちらは開くたびに最新を読む） */
export const schedulePlanQueryKey = (caseId: number) => ["case-schedule-plan", caseId]

interface ProgressEditorProps {
    progress: ProgressStep[]
    onChange: (progress: ProgressStep[]) => void
    formData: InheritanceCase
    savedData: InheritanceCase
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    /** addOne: 1回増やした状態で開く */
    onOpenSchedule: (addOne?: boolean) => void
}

export function ProgressEditor({
    progress,
    onChange,
    formData,
    savedData,
    handleChange,
    setFormData,
    onOpenSchedule,
}: ProgressEditorProps) {
    // 入力欄を開いている行。工程表と同じく一度に1つだけ開く
    const [openId, setOpenId] = useState<string | null>(null)

    const hasPlan = progress.some(isScheduleProgress)
    // 予定の時期は写さずに工程表から引く（工程表を直せば、ここも同じ時期になる）
    const { data: schedule } = useQuery({
        queryKey: schedulePlanQueryKey(formData.id),
        queryFn: () => getCaseSchedule(formData.id),
        enabled: formData.id > 0 && hasPlan,
    })
    const timings = schedule ? resolveScheduleTimings(schedule.startMonth, schedule.steps) : []
    const plannedTimings = new Map(schedule?.steps.map((step, index) => [scheduleProgressId(step), formatScheduleTiming(timings[index])]))

    const nextStep = progress.find((step) => isScheduleProgress(step) && !step.date)
    const nextTiming = nextStep && plannedTimings.get(nextStep.id)

    const handleDeleteStep = (index: number) => {
        const { date, memo } = progress[index]
        const record = date || memo?.trim() ? "\n入力した完了日と備考も消えます。" : ""
        const plan = plannedTimings.has(progress[index].id) ? "\n工程表（お客様用）の回数は減りません（減らすときは、工程表で回を「削除」してください）。" : ""
        // 消えて困るものが無い行は、聞かずに消す（保存するまでは確定しない）
        if ((record || plan) && !confirm(`工程メモから「${progressStepLabel(progress[index])}」を削除しますか？${record}${plan}`)) return
        onChange(removeProgressStep(progress, index))
    }

    const handleAddRound = () => {
        // 工程表を写した案件は、紙と回数が食い違わないよう工程表の側で増やす
        if (hasPlan) return onOpenSchedule(true)
        const next = addVisitStep(progress)
        onChange(next)
        setOpenId(next[getLastRoundIndex(next)].id)
    }

    const statusSummary = (
        <ProgressStatusSummary
            formData={formData}
            savedData={savedData}
            handleChange={handleChange}
            setFormData={setFormData}
        />
    )

    return (
        <div className="space-y-4">
            {statusSummary}

            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">工程表はお客様にお渡しする紙、工程メモは社内だけの記録です。{!hasPlan && "工程表を保存すると、予定を工程メモにも写せます。"}</p>
                <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={() => onOpenSchedule()}>
                    <CalendarRange className="mr-1.5 h-4 w-4" />工程表（お客様用）
                </Button>
            </div>

            <details open className="group rounded-lg border bg-card/50 p-3">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5 text-sm font-semibold">
                    <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
                    工程メモ（社内用）
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                        {progress.length}件中{progress.filter(s => s.date).length}件完了
                    </span>
                    {nextStep && (
                        <span className="ml-auto text-xs font-normal">次の予定：{progressStepLabel(nextStep)}{nextTiming && `（${nextTiming}）`}</span>
                    )}
                </summary>

                <div className="mt-3">
                    {progress.length === 0 ? (
                        <div className="rounded-lg border bg-muted/30 py-6 text-center">
                            <p className="mb-2 text-sm text-muted-foreground">工程メモはまだありません</p>
                            <Button type="button" variant="outline" size="sm" onClick={() => onChange([...DEFAULT_PROGRESS_STEPS])}>
                                初回連絡と初回面談を入れる
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <ol className="space-y-2">
                                {progress.map((step, index) => (
                                    <ProgressStepRow
                                        key={step.id}
                                        step={step}
                                        planned={plannedTimings.get(step.id)}
                                        isNext={step === nextStep}
                                        index={index}
                                        count={progress.length}
                                        isOpen={openId === step.id}
                                        onToggle={() => setOpenId(openId === step.id ? null : step.id)}
                                        onChange={(next) => onChange(progress.with(index, next))}
                                        onMove={(to) => onChange(progress.toSpliced(index, 1).toSpliced(to, 0, step))}
                                        onRemove={() => handleDeleteStep(index)}
                                    />
                                ))}
                            </ol>
                            {getLastRoundIndex(progress) >= 0 && (
                                <Button type="button" variant="outline" size="sm" onClick={handleAddRound}>
                                    <Plus className="mr-1 h-4 w-4" />1回増やす
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </details>
        </div>
    )
}
