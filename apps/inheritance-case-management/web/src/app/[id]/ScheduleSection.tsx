"use client"

import { useEffect, useImperativeHandle, useState, type Ref } from "react"
import { createPortal, flushSync } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import { Plus, Printer, RotateCcw, Undo2 } from "lucide-react"
import { EditableRow, EditableRowList, RowActions, RowSummary } from "@/components/schedule/EditableRow"
import { FoldSection } from "@/components/schedule/FoldSection"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { InlineCheckbox } from "@/components/ui/InlineCheckbox"
import { Label } from "@/components/ui/Label"
import { SelectField } from "@/components/ui/SelectField"
import { useToast } from "@/components/ui/Toast"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { getCaseSchedule, saveCaseSchedule } from "@/lib/api/cases"
import { getScheduleStandard } from "@/lib/api/schedule-standard"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { formatWareki } from "@/lib/japanese-era"
import { toProgressSteps } from "@/lib/case-converters"
import { copyScheduleToProgress, isScheduleProgress } from "@/lib/progress-utils"
import { printReport } from "@/lib/print-report"
import { randomId } from "@/lib/random-id"
import {
    addScheduleStep, chooseScheduleWork, createDefaultScheduleSteps, currentScheduleIndex,
    formatScheduleTiming, isDefaultSchedule, MAX_SCHEDULE_STEPS, SCHEDULE_SIDES, resolveScheduleTimings, restoreScheduleSteps, FIRST_MEETING_NAME, scheduleDeadline, scheduleStepChange, scheduleStepTitle, scheduleTaskOptions,
    scheduleTasks, scheduleTimingWarnings, standardScheduleStep, standardScheduleWorks, toggleScheduleTask,
    type SavedSchedule, type ScheduleContent, type ScheduleStep, type ScheduleTiming, type ScheduleWork,
} from "@/lib/schedule-plan"
import type { InheritanceCase, ProgressStep } from "@/types/shared"

const OTHER_KEYS = { client: "clientOther", office: "officeOther" } as const

/** ご相談用の紙で、表の下に書き込んでもらう欄 */
const WISHES = ["お打ち合わせの場所", "ご都合のよい曜日・時間", "気がかりなこと・ご要望"]

const WORK_GROUPS = [
    { label: "標準工程", isStandard: true },
    { label: "必要に応じて", isStandard: false },
]

interface StepCardProps {
    works: readonly ScheduleWork[]
    step: ScheduleStep
    index: number
    /** 決まった時期（YYYY-MM か YYYY-MM-DD。未入力は空文字） */
    timing: string
    isCurrent: boolean
    isOpen: boolean
    canRemove: boolean
    onToggle: () => void
    onChange: (step: ScheduleStep) => void
    onSelectCurrent: () => void
    onRemove: () => void
}

function StepCard({ works, step, index, timing, isCurrent, isOpen, canRemove, onToggle, onChange, onSelectCurrent, onRemove }: StepCardProps) {
    const name = `第${index + 1}回`
    const change = scheduleStepChange(works, step)
    const standard = standardScheduleStep(works, step)

    const changeTimingMode = (mode: ScheduleTiming["mode"]) => {
        // 月は今の月から選び直せるように入れておく。日は決め打ちできないので空から
        onChange({ ...step, timing: mode === "auto" ? { mode } : { mode, value: mode === "month" ? timing.slice(0, 7) : "" } })
    }

    // 閉じているときは回・時期・内容だけ。作業は開いたときと紙で見る
    const summary = (
        <RowSummary round={name} timing={formatScheduleTiming(timing)} missingTiming="時期が未入力" title={step.title.trim() && scheduleStepTitle(step, index)}
            badges={[isCurrent && { label: "今回", tone: "blue" }, change && { label: change, tone: "amber" }]} />
    )

    return (
        <li>
            <EditableRow name={name} isOpen={isOpen} onToggle={onToggle} summary={summary} isHighlighted={isCurrent}>
                <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <p className="text-xs text-slate-600">内容</p>
                        <SelectField aria-label={`${name}の内容`} value={step.workId} onChange={event => onChange(chooseScheduleWork(works, step, event.target.value))}>
                            {WORK_GROUPS.map(group => {
                                const groupWorks = works.filter(work => work.isStandard === group.isStandard)
                                return groupWorks.length > 0 && (
                                    <optgroup key={group.label} label={group.label}>
                                        {/* 選んでいる内容は、設定で名前が変わっていても紙に出る名前で見せる */}
                                        {groupWorks.map(work => <option key={work.id} value={work.id}>{work.id === step.workId ? step.title : work.title}</option>)}
                                    </optgroup>
                                )
                            })}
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
                    {SCHEDULE_SIDES.map(side => (
                        <fieldset key={side.key} className="min-w-0 space-y-1.5">
                            <legend className="text-xs text-slate-600">{side.label}</legend>
                            {scheduleTaskOptions(works, step, side.key).map(task => (
                                <label key={task} className="flex cursor-pointer items-start gap-2 text-sm">
                                    <InlineCheckbox checked={step[side.key].includes(task)} onChange={() => onChange(toggleScheduleTask(works, step, side.key, task))} />
                                    {task}
                                </label>
                            ))}
                            <Input aria-label={`${name}の${side.label}（自由入力）`} placeholder="ほかにあれば入力" value={step[OTHER_KEYS[side.key]]} maxLength={40}
                                onChange={event => onChange({ ...step, [OTHER_KEYS[side.key]]: event.target.value })} />
                        </fieldset>
                    ))}
                </div>
                <RowActions name={name} canRemove={canRemove} onRemove={onRemove}>
                    {!isCurrent && <Button type="button" variant="outline" size="sm" onClick={onSelectCurrent}>今回の印を付ける</Button>}
                    {standard && change && <Button type="button" variant="outline" size="sm" onClick={() => onChange(standard)}>この回を標準に戻す</Button>}
                </RowActions>
            </EditableRow>
        </li>
    )
}

/** 刷る紙。draft はお客様と相談するための案（ご希望を書き込む欄つき）、final は決まった工程表 */
type Paper = "draft" | "final"

const SECTION_TITLE = "工程表（お客様用）"
/** 宛先と日付の行（回の id と重ならない印） */
const HEADER_ROW = "#header"

const formatSavedAt = (iso: string) =>
    new Date(iso).toLocaleString("ja-JP", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })

/** 案件の「変更を保存」から工程表も一緒に保存するための口 */
export interface ScheduleSectionHandle {
    isDirty: boolean
    save: (caseId: number) => Promise<SavedSchedule>
    /** 工程メモへ写した結果。写さない設定ならそのまま返す */
    copyTo: (progress: ProgressStep[]) => ProgressStep[]
}

interface ScheduleSectionProps {
    caseData: InheritanceCase
    /** 進捗のタブを開いているか。開くまでは読みに行かない */
    isActive: boolean
    isSaving: boolean
    onDirtyChange: (isDirty: boolean) => void
    /** 案件の「変更を保存」と同じ保存。工程表は直していなくても残す（渡した紙の控えになる） */
    onSaveForPrint: () => Promise<boolean>
    ref?: Ref<ScheduleSectionHandle>
}

/** 設定の標準工程と保存した工程表を読んでから編集画面を出す。読めないときは標準工程で始めない（保存した内容と取り違えるため） */
export function ScheduleSection(props: ScheduleSectionProps) {
    const { caseData, isActive } = props
    const isRegistered = caseData.id > 0
    const standard = useQuery({
        queryKey: ["schedule-standard"],
        queryFn: getScheduleStandard,
        enabled: isActive,
        gcTime: 0,
        staleTime: Infinity,
        retry: false,
    })
    const schedule = useQuery({
        queryKey: ["case-schedule", caseData.id],
        queryFn: () => getCaseSchedule(caseData.id),
        enabled: isActive && isRegistered,
        gcTime: 0,
        staleTime: Infinity,
        retry: false,
    })
    const isReady = !isRegistered || schedule.data !== undefined
    if (standard.data && isReady) return <ScheduleSheetEditor {...props} works={standard.data.works} saved={schedule.data ?? null} />
    const failed = [standard, schedule].filter(query => query.isError && !query.isFetching)
    return (
        <FoldSection title={SECTION_TITLE}>
            {failed.length > 0
                ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                    <p>工程表を読み込めませんでした。</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => failed.forEach(query => query.refetch())}>もう一度読み込む</Button>
                </div>
                : <p role="status" className="py-8 text-center text-sm text-slate-600">読み込み中...</p>}
        </FoldSection>
    )
}

/** お客様に渡す工程表（A4 縦）。案件の「変更を保存」で一緒に残す。発行日だけは残さず、開くたびに今日から始める */
function ScheduleSheetEditor({ caseData, isSaving, onDirtyChange, onSaveForPrint, ref, works, saved }: ScheduleSectionProps & { works: ScheduleWork[]; saved: SavedSchedule | null }) {
    const toast = useToast()
    const today = todayIsoDate()
    const progress = toProgressSteps(caseData.progress ?? [])
    // 第1回＝初回面談なので、済んだ日が工程メモにあればその月から始める
    const firstMeetingDate = progress.find(step => step.name === FIRST_MEETING_NAME)?.date
    const firstMonth = (firstMeetingDate || caseData.caseAddedDate || today).slice(0, 7)
    const [addressee, setAddressee] = useState(saved?.addressee ?? "相続人各位")
    const [issueDate, setIssueDate] = useState(today)
    // 決めていない間は null。工程メモに初回面談の日を入れたら、その月に付いていく（直したことにはしない）
    const [chosenStartMonth, setStartMonth] = useState(saved?.startMonth ?? null)
    const startMonth = chosenStartMonth ?? firstMonth
    const [steps, setSteps] = useState(() => saved ? restoreScheduleSteps(works, saved.steps) : createDefaultScheduleSteps(works))
    // 今回の印は行に付ける（回を足したり消したりしても、選んだ回から動かない）
    const defaultCurrentId = (month: string): string => {
        const standard = standardScheduleWorks(works)
        return standard[currentScheduleIndex(month, today, standard.length)]?.id ?? ""
    }
    const [chosenCurrentId, setCurrentId] = useState(saved?.currentStepId ?? null)
    const currentId = chosenCurrentId ?? defaultCurrentId(firstMonth)
    // 「標準工程に戻す」と「削除」の直前の内容。次に何か直すまでは取り消せる
    const [undo, setUndo] = useState<{ label: string; steps: ScheduleStep[]; currentId: string | null } | null>(null)

    const [paper, setPaper] = useState<Paper>("final")

    // 入力欄を開いている行。迷わないよう一度に1つだけ開く
    const [openRow, setOpenRow] = useState<string | null>(null)
    const toggleRow = (id: string) => setOpenRow(current => current === id ? null : id)

    const content: ScheduleContent = { addressee, startMonth, currentStepId: currentId, steps }
    const { isDirty: isContentDirty, resetBaseline } = useUnsavedChanges({ ...content, startMonth: chosenStartMonth, currentStepId: chosenCurrentId })
    const [savedAt, setSavedAt] = useState(saved?.updatedAt ?? null)
    // 一度保存したのに写していない案件は、写さないと決めたものとして印を外して始める
    const hasCopy = progress.some(isScheduleProgress)
    const [copyToProgress, setCopyToProgress] = useState(!saved || hasCopy)
    // 保存済みの工程表をあとから写すことにしたときも、保存するものがある
    const isDirty = isContentDirty || (savedAt !== null && copyToProgress && !hasCopy)
    useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])

    useImperativeHandle(ref, () => ({
        isDirty,
        save: async caseId => {
            const result = await saveCaseSchedule(caseId, content, savedAt)
            setSavedAt(result.updatedAt)
            setStartMonth(content.startMonth)
            setCurrentId(content.currentStepId)
            resetBaseline(content)
            return result
        },
        copyTo: current => copyToProgress ? copyScheduleToProgress(current, steps) : current,
    }))

    const isRegistered = caseData.id > 0
    const saveStatus = isDirty ? "未保存の変更あり" : savedAt ? `保存済み（${formatSavedAt(savedAt)}）` : "標準工程のまま"

    const deadline = scheduleDeadline(caseData.dateOfDeath)
    const timings = resolveScheduleTimings(startMonth, steps)
    const warnings = [
        ...steps.flatMap((step, index) => step.title.trim() ? [] : [`第${index + 1}回の内容を入れてください。`]),
        ...scheduleTimingWarnings(timings, deadline),
        ...(addressee.trim() ? [] : ["宛先を入れてください。"]),
        ...(issueDate ? [] : ["発行日を入れてください。"]),
    ]
    const isMonthly = steps.every(step => step.timing.mode === "auto")
    const currentIndex = steps.findIndex(step => step.id === currentId)
    const isDraft = paper === "draft"
    // 相談の段階では、どこまで進んだかの印は刷らない
    const printedCurrentIndex = isDraft ? -1 : currentIndex
    const canPrint = Boolean(issueDate && addressee.trim()) && timings.every(formatScheduleTiming) && steps.every(step => step.title.trim())

    const changeSteps = (next: ScheduleStep[]) => {
        setSteps(next)
        setUndo(null)
    }

    const resetSteps = () => {
        setUndo({ label: "戻す前の内容にする", steps, currentId: chosenCurrentId })
        setSteps(createDefaultScheduleSteps(works))
        setCurrentId(defaultCurrentId(startMonth))
        setOpenRow(null)
    }

    const addStep = () => {
        const id = randomId()
        changeSteps(addScheduleStep(works, steps, id))
        setOpenRow(id)
    }

    const applyUndo = () => {
        if (!undo) return
        setSteps(undo.steps)
        setCurrentId(undo.currentId)
        setUndo(null)
    }

    const removeStep = (index: number) => {
        const next = steps.filter((_, at) => at !== index)
        setSteps(next)
        setUndo({ label: `第${index + 1}回の削除を取り消す`, steps, currentId: chosenCurrentId })
        setOpenRow(null)
        if (steps[index].id === currentId) setCurrentId(next[Math.min(index, next.length - 1)].id)
    }

    const handlePrint = (kind: Paper) => {
        // 紙の中身を差し替え終えてから印刷画面を開く
        flushSync(() => setPaper(kind))
        const title = exportFileName([caseData.deceasedName, kind === "draft" ? "工程表（ご相談用）" : "工程表"], "pdf").replace(/\.pdf$/, "")
        if (!printReport("printing-schedule", title)) toast.error("印刷画面を開けませんでした。再度お試しください。")
    }

    // お客様に渡した紙と案件の控えが食い違わないよう、保存できてから刷る
    const savesOnPrint = isRegistered && (isDirty || savedAt === null)

    const handlePrintFinal = async () => {
        if (savesOnPrint && !await onSaveForPrint()) return
        handlePrint("final")
    }

    return <>
        <FoldSection title={SECTION_TITLE} note={`全${steps.length}回${isMonthly ? "（月1回）" : ""}`}
            trailing={<span role="status" className={isDirty ? "text-amber-800" : undefined}>{saveStatus}</span>}>
            <div className="space-y-3">
                <p className="text-xs text-muted-foreground">変えたいところだけ「直す」を押してください。相談しながら決めるときは、先に「ご相談用」をお渡しします。</p>
                <EditableRowList header={<EditableRow name="宛先と日付" isOpen={openRow === HEADER_ROW} onToggle={() => toggleRow(HEADER_ROW)} summary={
                    <span className="flex flex-wrap gap-x-6 gap-y-1">
                        <span>宛先：{addressee.trim() || "未入力"}</span>
                        <span>初回：{formatScheduleTiming(startMonth) || "未入力"}</span>
                        <span>発行日：{formatWareki(issueDate) || "未入力"}</span>
                    </span>
                }>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="scheduleAddressee">宛先</Label>
                            <Input id="scheduleAddressee" value={addressee} maxLength={100} onChange={event => setAddressee(event.target.value)} />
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
                </EditableRow>}>
                    {steps.map((step, index) => (
                        <StepCard key={step.id} works={works} step={step} index={index} timing={timings[index]} isCurrent={step.id === currentId}
                            isOpen={openRow === step.id} onToggle={() => toggleRow(step.id)} canRemove={steps.length > 1}
                            onChange={next => changeSteps(steps.map(item => item.id === next.id ? next : item))}
                            onSelectCurrent={() => setCurrentId(step.id)} onRemove={() => removeStep(index)} />
                    ))}
                </EditableRowList>

                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={steps.length >= MAX_SCHEDULE_STEPS} onClick={addStep}>
                        <Plus className="mr-1 h-4 w-4" />1回増やす
                    </Button>
                    {undo && <Button type="button" variant="outline" size="sm" onClick={applyUndo}>
                        <Undo2 className="mr-1 h-4 w-4" />{undo.label}
                    </Button>}
                    {!isDefaultSchedule(works, steps) && <Button type="button" variant="outline" size="sm" onClick={resetSteps}>
                        <RotateCcw className="mr-1 h-4 w-4" />標準工程に戻す
                    </Button>}
                </div>

                {warnings.length > 0 && (
                    <ul role="alert" className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        {warnings.map(warning => <li key={warning}>{warning}</li>)}
                    </ul>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                    <label className="mr-auto flex cursor-pointer items-start gap-2 text-sm">
                        <InlineCheckbox checked={copyToProgress} onChange={event => setCopyToProgress(event.target.checked)} />
                        保存するとき、予定を工程メモにも写す
                    </label>
                    <Button type="button" variant="outline" disabled={!canPrint || isSaving} onClick={() => handlePrint("draft")}>
                        <Printer className="mr-1.5 h-4 w-4" />ご相談用を印刷
                    </Button>
                    <Button type="button" variant="outline" disabled={!canPrint || isSaving} onClick={() => void handlePrintFinal()}>
                        <Printer className="mr-1.5 h-4 w-4" />{savesOnPrint ? "保存して印刷" : "印刷"}
                    </Button>
                </div>
            </div>
        </FoldSection>
        {createPortal(
            <section className="schedule-print-report">
                <p className="schedule-print-date">{formatWareki(issueDate)}</p>
                <p className="schedule-print-addressee">{addressee}</p>
                <h1>相続税の申告までの{isDraft ? "進め方（ご相談用）" : "流れ"}</h1>
                <dl className="schedule-print-summary">
                    {caseData.deceasedName && <div><dt>被相続人</dt><dd>{caseData.deceasedName} 様</dd></div>}
                    {deadline && <div><dt>申告と納付の期限</dt><dd className="schedule-print-deadline">{formatWareki(deadline)}</dd></div>}
                    {caseData.assignee?.name && <div><dt>担当</dt><dd>{caseData.assignee.name}</dd></div>}
                </dl>
                {isDraft
                    ? <p>これは進め方の一例です。回数・時期・内容は、ご希望をうかがいながら一緒に決めてまいります。{deadline && "申告と納付の期限だけは、法律で決まっています。"}</p>
                    : <p>お打ち合わせは{isMonthly && "月1回、"}全{steps.length}回ほどを目安に進めてまいります。</p>}
                <table>
                    <colgroup>{(isDraft ? ["10%", "18%", "19%", "24%", "29%"] : ["10%", "20%", "20%", "25%", "25%"]).map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                    <thead><tr>{(isDraft ? ["回", "時期の目安", "内容", SCHEDULE_SIDES[0].label, "ご希望・ご都合"] : ["回", "時期", "内容", ...SCHEDULE_SIDES.map(side => side.label)]).map(label => <th key={label}>{label}</th>)}</tr></thead>
                    <tbody>
                        {steps.map((step, index) => (
                            <tr key={step.id} className={index === printedCurrentIndex ? "schedule-print-current" : undefined}>
                                <th>第{index + 1}回{index === printedCurrentIndex && <span>今回</span>}</th>
                                <td>{formatScheduleTiming(timings[index])}</td>
                                <td className="schedule-print-title">{scheduleStepTitle(step, index)}</td>
                                {SCHEDULE_SIDES.map(side => isDraft && side.key === "office" ? <td key={side.key} /> : (
                                    <td key={side.key}>{scheduleTasks(step, side.key).map((task, at) => <p key={at} className="schedule-print-task">{task}</p>)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
                {isDraft
                    ? <dl className="schedule-print-wishes">
                        {WISHES.map(wish => <div key={wish}><dt>{wish}</dt><dd /></div>)}
                    </dl>
                    : <p className="schedule-print-note">回数と時期は目安です。ご都合やお話し合いの進み具合に合わせて変えられますので、いつでもご相談ください。</p>}
            </section>, document.body,
        )}
    </>
}
