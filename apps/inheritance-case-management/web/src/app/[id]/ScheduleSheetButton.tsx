"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { CalendarRange, Plus, Printer, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Label } from "@/components/ui/Label"
import { Modal } from "@/components/ui/Modal"
import { useToast } from "@/components/ui/Toast"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { formatWareki } from "@/lib/japanese-era"
import { printReport } from "@/lib/print-report"
import { randomId } from "@/lib/random-id"
import {
    addScheduleStep, addYearMonths, currentScheduleIndex, DEFAULT_SCHEDULE_STEPS, formatScheduleMonth,
    MAX_SCHEDULE_STEPS, scheduleDeadline, scheduleOverrunWarning, type ScheduleStep,
} from "@/lib/schedule-plan"
import type { InheritanceCase } from "@/types/shared"

const STEP_FIELDS = [
    { key: "title", label: "内容" },
    { key: "client", label: "お客様" },
    { key: "office", label: "当事務所" },
] as const

/** お客様に渡す工程表（A4 1枚）。ここで直した内容は案件には保存しない */
function ScheduleSheetModal({ caseData, onClose }: { caseData: InheritanceCase; onClose: () => void }) {
    const toast = useToast()
    const today = todayIsoDate()
    const firstMonth = (caseData.caseAddedDate || today).slice(0, 7)
    const [addressee, setAddressee] = useState("相続人各位")
    const [issueDate, setIssueDate] = useState(today)
    const [startMonth, setStartMonth] = useState(firstMonth)
    const [steps, setSteps] = useState<ScheduleStep[]>(() => [...DEFAULT_SCHEDULE_STEPS])
    // 今回の印は行に付ける（回を足したり消したりしても、選んだ回から動かない）
    const [currentId, setCurrentId] = useState(
        () => DEFAULT_SCHEDULE_STEPS[currentScheduleIndex(firstMonth, today, DEFAULT_SCHEDULE_STEPS.length)]?.id ?? "",
    )

    const deadline = scheduleDeadline(caseData.dateOfDeath)
    const warning = scheduleOverrunWarning(startMonth, steps.length, deadline)
    const currentIndex = steps.findIndex(step => step.id === currentId)
    const canPrint = Boolean(startMonth && issueDate && addressee.trim())

    const updateStep = (id: string, key: (typeof STEP_FIELDS)[number]["key"], value: string) =>
        setSteps(prev => prev.map(step => step.id === id ? { ...step, [key]: value } : step))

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
                    <p className="text-sm font-semibold">お打ち合わせ {steps.length}回（月1回）</p>
                    <Button type="button" variant="outline" size="sm" disabled={steps.length >= MAX_SCHEDULE_STEPS}
                        onClick={() => setSteps(prev => addScheduleStep(prev, randomId()))}>
                        <Plus className="mr-1 h-4 w-4" />1回増やす
                    </Button>
                </div>

                {warning && <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{warning}</p>}

                <ol className="space-y-2">
                    {steps.map((step, index) => (
                        <li key={step.id} className={`rounded-lg border p-3 ${step.id === currentId ? "bg-blue-50" : "bg-white"}`}>
                            <div className="mb-2 flex items-center gap-3 text-sm">
                                <span className="font-semibold">第{index + 1}回</span>
                                <span className="text-slate-600">{formatScheduleMonth(addYearMonths(startMonth, index))}</span>
                                <label className="ml-auto flex min-h-9 cursor-pointer items-center gap-1.5">
                                    <input type="radio" name="scheduleCurrent" checked={step.id === currentId} onChange={() => setCurrentId(step.id)} />今回
                                </label>
                                <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`第${index + 1}回を減らす`} disabled={steps.length <= 1}
                                    onClick={() => {
                                        const next = steps.filter(item => item.id !== step.id)
                                        setSteps(next)
                                        if (step.id === currentId) setCurrentId(next[Math.min(index, next.length - 1)].id)
                                    }}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_1.5fr]">
                                {STEP_FIELDS.map(field => (
                                    <label key={field.key} className="block text-xs text-slate-600">
                                        {field.label}
                                        <Input className="mt-1 text-slate-950" value={step[field.key]} maxLength={40} onChange={event => updateStep(step.id, field.key, event.target.value)} />
                                    </label>
                                ))}
                            </div>
                        </li>
                    ))}
                </ol>

                <div className="flex flex-wrap items-center justify-end gap-3">
                    <p className="mr-auto text-xs text-slate-600">ここで直した内容は、閉じると標準に戻ります（案件には保存されません）。</p>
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
                <p>お打ち合わせは月1回、全{steps.length}回ほどを目安に進めてまいります。</p>
                <table>
                    <colgroup>{["11%", "19%", "24%", "23%", "23%"].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                    <thead><tr>{["回", "時期の目安", "内容", "お客様", "当事務所"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                    <tbody>
                        {steps.map((step, index) => (
                            <tr key={step.id} className={index === currentIndex ? "schedule-print-current" : undefined}>
                                <th>第{index + 1}回{index === currentIndex && <span>今回</span>}</th>
                                <td>{formatScheduleMonth(addYearMonths(startMonth, index))}</td>
                                <td className="schedule-print-title">{step.title}</td>
                                <td>{step.client}</td>
                                <td>{step.office}</td>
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
