"use client"

import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { EditableRowList } from "@/components/schedule/EditableRow"
import { FoldSection } from "@/components/schedule/FoldSection"
import { Button } from "@/components/ui/Button"
import type { InheritanceCase, ProgressStep } from "@/types/shared"
import { getCaseSchedule } from "@/lib/api/cases"
import { isScheduleProgress, progressStepLabel, scheduleProgressId, DEFAULT_PROGRESS_STEPS } from "@/lib/progress-utils"
import { formatScheduleTiming, resolveScheduleTimings } from "@/lib/schedule-plan"
import { ProgressStatusSummary } from "./ProgressStatusSummary"
import { ProgressStepRow } from "./ProgressStepRow"

/** 工程表の予定の時期を引くための写し。工程表の欄とは鍵を分ける（あちらは案件を開くたびに最新を読む） */
export const schedulePlanQueryKey = (caseId: number) => ["case-schedule-plan", caseId]

interface ProgressEditorProps {
    progress: ProgressStep[]
    onChange: (progress: ProgressStep[]) => void
    formData: InheritanceCase
    savedData: InheritanceCase
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    /** 工程メモの上に置く工程表（お客様用） */
    scheduleSection: ReactNode
}

export function ProgressEditor({
    progress,
    onChange,
    formData,
    savedData,
    handleChange,
    setFormData,
    scheduleSection,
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

            <p className="text-xs text-muted-foreground">工程表はお客様にお渡しする紙、工程メモは社内だけの記録です。回数や予定は工程表で変えます。</p>

            {scheduleSection}

            <FoldSection title="工程メモ（社内用）" defaultOpen note={`${progress.length}件中${progress.filter(s => s.date).length}件完了`}
                trailing={nextStep && `次の予定：${progressStepLabel(nextStep)}${nextTiming ? `（${nextTiming}）` : ""}`}>
                {progress.length === 0 ? (
                    <div className="rounded-lg border bg-muted/30 py-6 text-center">
                        <p className="mb-2 text-sm text-muted-foreground">工程メモはまだありません</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...DEFAULT_PROGRESS_STEPS])}>
                            初回連絡と初回面談を入れる
                        </Button>
                    </div>
                ) : (
                    <EditableRowList>
                        {progress.map((step, index) => (
                            <ProgressStepRow
                                key={step.id}
                                step={step}
                                planned={plannedTimings.get(step.id)}
                                isNext={step === nextStep}
                                isOpen={openId === step.id}
                                onToggle={() => setOpenId(openId === step.id ? null : step.id)}
                                onChange={(next) => onChange(progress.with(index, next))}
                            />
                        ))}
                    </EditableRowList>
                )}
            </FoldSection>
        </div>
    )
}
