"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { CalendarRange, Plus, Printer, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { InlineCheckbox } from "@/components/ui/InlineCheckbox"
import { Label } from "@/components/ui/Label"
import { Modal } from "@/components/ui/Modal"
import { SelectField } from "@/components/ui/SelectField"
import { useToast } from "@/components/ui/Toast"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { formatWareki } from "@/lib/japanese-era"
import { printReport } from "@/lib/print-report"
import { randomId } from "@/lib/random-id"
import {
    addScheduleStep, chooseScheduleWork, createDefaultScheduleSteps, currentScheduleIndex, DEFAULT_SCHEDULE_WORK_IDS,
    formatScheduleTiming, isDefaultSchedule, MAX_SCHEDULE_STEPS, resolveScheduleTimings, SCHEDULE_WORKS, scheduleDeadline, scheduleTaskOptions,
    scheduleTasks, scheduleTimingWarnings, toggleScheduleTask, type ScheduleStep, type ScheduleTiming,
} from "@/lib/schedule-plan"
import type { InheritanceCase } from "@/types/shared"

const SIDES = [
    { key: "client", other: "clientOther", label: "お客様" },
    { key: "office", other: "officeOther", label: "当事務所" },
] as const

const isStandardWork = (id: string) => (DEFAULT_SCHEDULE_WORK_IDS as readonly string[]).includes(id)
const WORK_GROUPS = [
    { label: "標準工程", works: SCHEDULE_WORKS.filter(work => isStandardWork(work.id)) },
    { label: "必要に応じて", works: SCHEDULE_WORKS.filter(work => !isStandardWork(work.id)) },
]

interface StepCardProps {
    step: ScheduleStep
    index: number
    /** 決まった時期（YYYY-MM か YYYY-MM-DD。未入力は空文字） */
    timing: string
    isCurrent: boolean
    canRemove: boolean
    onChange: (step: ScheduleStep) => void
    onSelectCurrent: () => void
    onRemove: () => void
}

function StepCard({ step, index, timing, isCurrent, canRemove, onChange, onSelectCurrent, onRemove }: StepCardProps) {
    const name = `第${index + 1}回`

    const changeTimingMode = (mode: ScheduleTiming["mode"]) => {
        // 月は今の月から選び直せるように入れておく。日は決め打ちできないので空から
        onChange({ ...step, timing: mode === "auto" ? { mode } : { mode, value: mode === "month" ? timing.slice(0, 7) : "" } })
    }

    return (
        <li className={`rounded-lg border p-3 ${isCurrent ? "bg-blue-50" : "bg-white"}`}>
            <div className="mb-2 flex items-center gap-3 text-sm">
                <span className="font-semibold">{name}</span>
                <span className="text-slate-600">{formatScheduleTiming(timing)}</span>
                <label className="ml-auto flex min-h-9 cursor-pointer items-center gap-1.5">
                    <input type="radio" name="scheduleCurrent" checked={isCurrent} onChange={onSelectCurrent} />今回
                </label>
                <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`${name}を減らす`} disabled={!canRemove} onClick={onRemove}>
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                <div className="space-y-1">
                    <p className="text-xs text-slate-600">内容</p>
                    <SelectField aria-label={`${name}の内容`} value={step.workId} onChange={event => onChange(chooseScheduleWork(step, event.target.value))}>
                        {WORK_GROUPS.map(group => (
                            <optgroup key={group.label} label={group.label}>
                                {group.works.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
                            </optgroup>
                        ))}
                        <option value="">その他（自由入力）</option>
                    </SelectField>
                    {!step.workId && (
                        <Input aria-label={`${name}の内容（自由入力）`} placeholder="内容を入力" value={step.title} maxLength={40}
                            onChange={event => onChange({ ...step, title: event.target.value })} />
                    )}
                </div>
                <div className="space-y-1">
                    <p className="text-xs text-slate-600">時期</p>
                    <div className="flex gap-2">
                        <SelectField aria-label={`${name}の時期の決め方`} value={step.timing.mode}
                            onChange={event => changeTimingMode(event.target.value as ScheduleTiming["mode"])}>
                            <option value="auto">{index === 0 ? "初回の月" : "前回の翌月"}</option>
                            <option value="month">月を選ぶ</option>
                            <option value="date">日付を選ぶ</option>
                        </SelectField>
                        {step.timing.mode !== "auto" && (
                            <Input aria-label={`${name}の時期`} type={step.timing.mode} value={step.timing.value}
                                onChange={event => onChange({ ...step, timing: { mode: step.timing.mode as "month" | "date", value: event.target.value } })} />
                        )}
                    </div>
                </div>
                {SIDES.map(side => (
                    <fieldset key={side.key} className="min-w-0 space-y-1.5">
                        <legend className="text-xs text-slate-600">{side.label}</legend>
                        {scheduleTaskOptions(step.workId, side.key).map(task => (
                            <label key={task} className="flex cursor-pointer items-start gap-2 text-sm">
                                <InlineCheckbox checked={step[side.key].includes(task)} onChange={() => onChange(toggleScheduleTask(step, side.key, task))} />
                                {task}
                            </label>
                        ))}
                        <Input aria-label={`${name}の${side.label}（自由入力）`} placeholder="ほかにあれば入力" value={step[side.other]} maxLength={40}
                            onChange={event => onChange({ ...step, [side.other]: event.target.value })} />
                    </fieldset>
                ))}
            </div>
        </li>
    )
}

/** お客様に渡す工程表（A4 縦）。ここで直した内容は案件には保存しない */
function ScheduleSheetModal({ caseData, onClose }: { caseData: InheritanceCase; onClose: () => void }) {
    const toast = useToast()
    const today = todayIsoDate()
    const firstMonth = (caseData.caseAddedDate || today).slice(0, 7)
    const [addressee, setAddressee] = useState("相続人各位")
    const [issueDate, setIssueDate] = useState(today)
    const [startMonth, setStartMonth] = useState(firstMonth)
    const [steps, setSteps] = useState(createDefaultScheduleSteps)
    // 今回の印は行に付ける（回を足したり消したりしても、選んだ回から動かない）
    const defaultCurrentId = (month: string): string =>
        DEFAULT_SCHEDULE_WORK_IDS[currentScheduleIndex(month, today, DEFAULT_SCHEDULE_WORK_IDS.length)] ?? ""
    const [currentId, setCurrentId] = useState(() => defaultCurrentId(firstMonth))
    // 「標準工程に戻す」の直前の内容。次に何か直すまでは取り消せる
    const [beforeReset, setBeforeReset] = useState<{ steps: ScheduleStep[]; currentId: string } | null>(null)

    const deadline = scheduleDeadline(caseData.dateOfDeath)
    const timings = resolveScheduleTimings(startMonth, steps)
    const warnings = [
        ...steps.flatMap((step, index) => step.title.trim() ? [] : [`第${index + 1}回の内容を入れてください。`]),
        ...scheduleTimingWarnings(timings, deadline),
    ]
    const isMonthly = steps.every(step => step.timing.mode === "auto")
    const currentIndex = steps.findIndex(step => step.id === currentId)
    const canPrint = Boolean(issueDate && addressee.trim()) && timings.every(formatScheduleTiming) && steps.every(step => step.title.trim())

    const changeSteps = (next: ScheduleStep[]) => {
        setSteps(next)
        setBeforeReset(null)
    }

    const resetSteps = () => {
        setBeforeReset({ steps, currentId })
        setSteps(createDefaultScheduleSteps())
        setCurrentId(defaultCurrentId(startMonth))
    }

    const undoReset = () => {
        if (!beforeReset) return
        setSteps(beforeReset.steps)
        setCurrentId(beforeReset.currentId)
        setBeforeReset(null)
    }

    const removeStep = (index: number) => {
        const next = steps.filter((_, at) => at !== index)
        changeSteps(next)
        if (steps[index].id === currentId) setCurrentId(next[Math.min(index, next.length - 1)].id)
    }

    const handlePrint = () => {
        const title = exportFileName([caseData.deceasedName, "工程表"], "pdf").replace(/\.pdf$/, "")
        if (!printReport("printing-schedule", title)) toast.error("印刷画面を開けませんでした。再度お試しください。")
    }

    return <>
        <Modal isOpen onClose={onClose} title="お客様にお渡しする工程表" panelClassName="case-workspace max-w-4xl">
            <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                        <Label htmlFor="scheduleAddressee">宛先</Label>
                        <Input id="scheduleAddressee" value={addressee} onChange={event => setAddressee(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="scheduleStart">初回の月</Label>
                        <Input id="scheduleStart" type="month" value={startMonth} onChange={event => setStartMonth(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="scheduleIssueDate">発行日</Label>
                        <Input id="scheduleIssueDate" type="date" value={issueDate} onChange={event => setIssueDate(event.target.value)} />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">お打ち合わせ {steps.length}回{isMonthly && "（月1回）"}</p>
                    <div className="flex flex-wrap gap-2">
                        {beforeReset
                            ? <Button type="button" variant="outline" size="sm" onClick={undoReset}>戻す前の内容にする</Button>
                            : <Button type="button" variant="outline" size="sm" disabled={isDefaultSchedule(steps)} onClick={resetSteps}>
                                <RotateCcw className="mr-1 h-4 w-4" />標準工程に戻す
                            </Button>}
                        <Button type="button" variant="outline" size="sm" disabled={steps.length >= MAX_SCHEDULE_STEPS}
                            onClick={() => changeSteps(addScheduleStep(steps, randomId()))}>
                            <Plus className="mr-1 h-4 w-4" />1回増やす
                        </Button>
                    </div>
                </div>

                <ol className="space-y-2">
                    {steps.map((step, index) => (
                        <StepCard key={step.id} step={step} index={index} timing={timings[index]} isCurrent={step.id === currentId} canRemove={steps.length > 1}
                            onChange={next => changeSteps(steps.map(item => item.id === next.id ? next : item))}
                            onSelectCurrent={() => setCurrentId(step.id)} onRemove={() => removeStep(index)} />
                    ))}
                </ol>

                {warnings.length > 0 && (
                    <ul role="alert" className="space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        {warnings.map(warning => <li key={warning}>{warning}</li>)}
                    </ul>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3">
                    <p className="mr-auto text-xs text-slate-600">ここで直した内容は、閉じると標準工程に戻ります（案件には保存されません）。</p>
                    <Button type="button" variant="ghost" onClick={onClose}>閉じる</Button>
                    <Button type="button" disabled={!canPrint} onClick={handlePrint}><Printer className="mr-1.5 h-4 w-4" />印刷</Button>
                </div>
            </div>
        </Modal>
        {createPortal(
            <section className="schedule-print-report">
                <p className="schedule-print-date">{formatWareki(issueDate)}</p>
                <p className="schedule-print-addressee">{addressee}</p>
                <h1>相続税の申告までの流れ</h1>
                <dl className="schedule-print-summary">
                    {caseData.deceasedName && <div><dt>被相続人</dt><dd>{caseData.deceasedName} 様</dd></div>}
                    {deadline && <div><dt>申告と納付の期限</dt><dd className="schedule-print-deadline">{formatWareki(deadline)}</dd></div>}
                    {caseData.assignee?.name && <div><dt>担当</dt><dd>{caseData.assignee.name}</dd></div>}
                </dl>
                <p>お打ち合わせは{isMonthly && "月1回、"}全{steps.length}回ほどを目安に進めてまいります。</p>
                <table>
                    <colgroup>{["10%", "20%", "20%", "25%", "25%"].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                    <thead><tr>{["回", "時期", "内容", "お客様", "当事務所"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                    <tbody>
                        {steps.map((step, index) => (
                            <tr key={step.id} className={index === currentIndex ? "schedule-print-current" : undefined}>
                                <th>第{index + 1}回{index === currentIndex && <span>今回</span>}</th>
                                <td>{formatScheduleTiming(timings[index])}</td>
                                <td className="schedule-print-title">{step.title}</td>
                                {SIDES.map(side => (
                                    <td key={side.key}>{scheduleTasks(step, side.key).map((task, at) => <p key={at} className="schedule-print-task">{task}</p>)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="schedule-print-note">回数と時期は目安です。財産の内容やお話し合いの進み具合により、増減することがあります。</p>
            </section>, document.body,
        )}
    </>
}

export function ScheduleSheetButton({ caseData }: { caseData: InheritanceCase }) {
    const [isOpen, setIsOpen] = useState(false)
    return <>
        <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            <CalendarRange className="mr-1.5 h-4 w-4" />お客様用の工程表
        </Button>
        {isOpen && <ScheduleSheetModal caseData={caseData} onClose={() => setIsOpen(false)} />}
    </>
}
