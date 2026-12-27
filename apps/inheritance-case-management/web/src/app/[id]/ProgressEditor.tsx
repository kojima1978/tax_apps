"use client"

import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { EditableRowList } from "@/components/schedule/EditableRow"
import { FoldSection } from "@/components/schedule/FoldSection"
import { Button } from "@/components/ui/Button"
import type { InheritanceCase, ProgressStep } from "@/types/shared"
import { getCaseSchedule } from "@/lib/api/cases"
import { isScheduleProgress, scheduleProgressId, DEFAULT_PROGRESS_STEPS } from "@/lib/progress-utils"
import { todayIsoDate } from "@/lib/date-utils"
import { findNextStep, isTimingPast, planTimings } from "@/lib/next-plan"
import { formatScheduleTiming, type ScheduleDraft } from "@/lib/schedule-plan"
import { isDeadlineTracked } from "@/types/constants"
import { NextPlanCard } from "./NextPlanCard"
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
    /** 工程表の編集中の内容。読み込むまでは null */
    scheduleDraft: ScheduleDraft | null
    /** 工程表の回の「決定した日付」を直す（工程メモの行の id で指す） */
    onDecidedDateChange: (progressId: string, date: string) => void
}

export function ProgressEditor({
    progress,
    onChange,
    formData,
    savedData,
    handleChange,
    setFormData,
    scheduleSection,
    scheduleDraft,
    onDecidedDateChange,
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
    // 工程表を直している間は、保存前でもその内容に合わせる
    const plan = hasPlan ? scheduleDraft ?? schedule : null
    const timings = plan ? planTimings(plan) : new Map<string, string>()
    const plannedTiming = (step: ProgressStep) => formatScheduleTiming(timings.get(step.id) ?? "")

    // 申告が済んだ案件・見送り・未分割では、次の予定も遅れも出さない（一覧と同じ）
    const isActive = isDeadlineTracked(formData.status, formData.isUndivided)
    const nextStep = isActive ? findNextStep(progress) : undefined
    const isNextOverdue = !!nextStep && isTimingPast(timings.get(nextStep.id) ?? "", todayIsoDate())
    const nextScheduleStep = nextStep && hasPlan ? scheduleDraft?.steps.find(step => scheduleProgressId(step) === nextStep.id) : undefined
    const setStep = (next: ProgressStep) => onChange(progress.map(step => step.id === next.id ? next : step))

    return (
        <div className="space-y-4">
            <ProgressStatusSummary
                formData={formData}
                savedData={savedData}
                handleChange={handleChange}
                setFormData={setFormData}
            />

            {/* 次の予定は工程表・工程メモの控えなので、離さずすぐ上に置く */}
            <section aria-label="工程" className="space-y-2">
                <div className="px-3">
                    <h3 className="text-sm font-semibold">工程</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">工程表はお客様にお渡しする紙、工程メモは社内だけの記録です。回数や予定は工程表で変えます。</p>
                </div>

                {isActive && (
                    <NextPlanCard progress={progress} nextStep={nextStep} timing={nextStep ? plannedTiming(nextStep) : ""} isOverdue={isNextOverdue} onChange={setStep}
                        decided={nextStep && nextScheduleStep && { date: nextScheduleStep.decidedDate ?? "", onChange: date => onDecidedDateChange(nextStep.id, date) }} />
                )}

                {scheduleSection}

                <FoldSection title="工程メモ（社内用）" defaultOpen note={`${progress.length}件中${progress.filter(s => s.date).length}件完了`}>
                    {progress.length === 0 ? (
                        <div className="rounded-lg border bg-muted/30 py-6 text-center">
                            <p className="mb-2 text-sm text-muted-foreground">工程メモはまだありません</p>
                            <Button type="button" variant="outline" size="sm" onClick={() => onChange([...DEFAULT_PROGRESS_STEPS])}>
                                初回連絡と初回面談を入れる
                            </Button>
                        </div>
                    ) : (
                        <EditableRowList>
                            {progress.map((step) => (
                                <ProgressStepRow
                                    key={step.id}
                                    step={step}
                                    planned={plannedTiming(step)}
                                    plannedDate={timings.get(step.id)}
                                    isNext={step === nextStep}
                                    isOverdue={step === nextStep && isNextOverdue}
                                    isOpen={openId === step.id}
                                    onToggle={() => setOpenId(openId === step.id ? null : step.id)}
                                    onChange={setStep}
                                />
                            ))}
                        </EditableRowList>
                    )}
                </FoldSection>
            </section>
        </div>
    )
}
