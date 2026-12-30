"use client"

import { useEffect, useImperativeHandle, useState, type Ref } from "react"
import { flushSync } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import { Plus, Printer, RotateCcw, Undo2 } from "lucide-react"
import { CompanySelect } from "@/components/print/CompanySelect"
import { EditableRow, EditableRowList, RowActions, RowSummary } from "@/components/schedule/EditableRow"
import { FoldSection } from "@/components/schedule/FoldSection"
import { SortableRow, SortableRows } from "@/components/schedule/SortableRows"
import { SchedulePaper, type PaperKind } from "@/components/schedule/SchedulePaper"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { InlineCheckbox } from "@/components/ui/InlineCheckbox"
import { Label } from "@/components/ui/Label"
import { Modal } from "@/components/ui/Modal"
import { SelectField } from "@/components/ui/SelectField"
import { useToast } from "@/components/ui/Toast"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { getCaseSchedule, saveCaseSchedule } from "@/lib/api/cases"
import { getScheduleStandard } from "@/lib/api/schedule-standard"
import { todayIsoDate } from "@/lib/date-utils"
import { findCurrentScheduleId } from "@/lib/next-plan"
import { exportFileName } from "@/lib/export-filename"
import { formatWareki } from "@/lib/japanese-era"
import { toProgressSteps } from "@/lib/case-converters"
import { copyScheduleToProgress, isScheduleProgress, scheduleProgressId } from "@/lib/progress-utils"
import { printReport } from "@/lib/print-report"
import { randomId } from "@/lib/random-id"
import {
    addScheduleStep, chooseScheduleWork, createDefaultScheduleSteps, currentScheduleIndex,
    formatScheduleMonth, formatScheduleTiming, isDefaultSchedule, isMonthlySchedule, MAX_SCHEDULE_STEPS, moveById, SCHEDULE_SIDES, resetScheduleSteps, resolveSchedulePlan, restoreScheduleSteps, FIRST_MEETING_NAME, scheduleDeadline, scheduleMonthOptions, scheduleStepChange, scheduleStepTitle, scheduleTaskOptions,
    scheduleTimingWarnings, standardScheduleStep, standardScheduleWorks, toggleScheduleTask,
    type ResolvedTiming, type SavedSchedule, type ScheduleContent, type ScheduleDraft, type ScheduleStep, type ScheduleWork,
} from "@/lib/schedule-plan"
import { useCompanyInfo } from "@/shared/staff-directory/company"
import type { InheritanceCase, ProgressStep } from "@/types/shared"

const OTHER_KEYS = { client: "clientOther", office: "officeOther" } as const

const WORK_GROUPS = [
    { label: "標準工程", isStandard: true },
    { label: "必要に応じて", isStandard: false },
]

/** 時期の目安の「前回の翌月（初回の月）」。月（YYYY-MM）と重ならない値 */
const AUTO_TIMING = "auto"

const sortableItem = (step: ScheduleStep, index: number) => ({ id: step.id, name: `第${index + 1}回 ${step.title}`.trim() })

interface StepCardProps {
    works: readonly ScheduleWork[]
    step: ScheduleStep
    index: number
    count: number
    timing: ResolvedTiming
    /** 時期の目安の選択肢を始める月 */
    monthBase: string
    /** この回の時期の注意。一覧の上は開いていると見えないので、入力欄のそばにも出す */
    warnings: readonly string[]
    isCurrent: boolean
    isOpen: boolean
    onToggle: () => void
    onChange: (step: ScheduleStep) => void
    /** 内容ごと入れ替える（作業の印と自由入力も替わるので、直後は取り消せるようにする） */
    onReplace: (step: ScheduleStep) => void
    /** この行の中の入れ替え・並べ替えの直後だけ渡す */
    undo?: { label: string; onUndo: () => void }
    onMove: (to: number) => void
    /** 「今回」が工程メモの完了日で決まる案件では渡さない */
    onSelectCurrent?: () => void
    onRemove: () => void
}

function StepCard({ works, step, index, count, timing, monthBase, warnings, isCurrent, isOpen, onToggle, onChange, onReplace, undo, onMove, onSelectCurrent, onRemove }: StepCardProps) {
    const name = `第${index + 1}回`
    const change = scheduleStepChange(works, step)
    const standard = standardScheduleStep(works, step)

    const autoMonth = formatScheduleMonth(timing.auto)

    // 閉じているときは回・時期・内容だけ。作業は開いたときと紙で見る
    const summary = (
        <RowSummary round={name} timing={formatScheduleTiming(timing.timing)} missingTiming="時期が未入力" title={step.title.trim() && scheduleStepTitle(step, index)}
            badges={[isCurrent && { label: "今回", tone: "blue" }, change && { label: change, tone: "amber" }]} />
    )

    return (
        <SortableRow item={sortableItem(step, index)} disabled={isOpen || count < 2}>{handle => (
            <EditableRow handle={handle} name={name} isOpen={isOpen} onToggle={onToggle} position={index} summary={summary} isHighlighted={isCurrent}>
                {/* 内容・目安・決定した日付を横に並べ、よく直すものが開いてすぐ見えるようにする */}
                <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
                    <div className="space-y-1 sm:max-xl:col-span-2">
                        <p className="text-xs text-slate-600">内容</p>
                        <SelectField aria-label={`${name}の内容`} value={step.workId} onChange={event => onReplace(chooseScheduleWork(works, step, event.target.value))}>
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
                        <p className="text-xs text-slate-600">時期の目安</p>
                        <SelectField aria-label={`${name}の時期の目安`} value={step.timing.mode === "auto" ? AUTO_TIMING : step.timing.value}
                            onChange={event => onChange({ ...step, timing: event.target.value === AUTO_TIMING ? { mode: "auto" } : { mode: "month", value: event.target.value } })}>
                            <option value={AUTO_TIMING}>{index === 0 ? "初回の月" : "前回の翌月"}{autoMonth && `（${autoMonth}）`}</option>
                            {step.timing.mode !== "auto" && !step.timing.value && <option value="">未入力</option>}
                            {scheduleMonthOptions(monthBase, timing.guide).map(month => <option key={month} value={month}>{formatScheduleMonth(month)}</option>)}
                        </SelectField>
                    </div>
                    <label className="block space-y-1">
                        <span className="block text-xs text-slate-600">決定した日付</span>
                        <Input type="date" aria-label={`${name}の決定した日付`} value={step.decidedDate ?? ""}
                            onChange={event => onChange({ ...step, decidedDate: event.target.value || undefined })} />
                    </label>
                </div>
                {warnings.length > 0 && <div className="mt-3"><WarningList warnings={warnings} /></div>}
                <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    {SCHEDULE_SIDES.map(side => (
                        <fieldset key={side.key} className="min-w-0">
                            <legend className="text-xs text-slate-600">{side.label}</legend>
                            {/* 指でも押せるよう、狭い画面では行の高さを取る */}
                            {scheduleTaskOptions(works, step, side.key).map(task => (
                                <label key={task} className="flex cursor-pointer items-start gap-2 py-2 text-sm sm:py-1">
                                    <InlineCheckbox checked={step[side.key].includes(task)} onChange={() => onChange(toggleScheduleTask(works, step, side.key, task))} />
                                    {task}
                                </label>
                            ))}
                            <Input className="mt-1" aria-label={`${name}の${side.label}（自由入力）`} placeholder="ほかにあれば入力" value={step[OTHER_KEYS[side.key]]} maxLength={40}
                                onChange={event => onChange({ ...step, [OTHER_KEYS[side.key]]: event.target.value })} />
                        </fieldset>
                    ))}
                </div>
                <RowActions name={name} move={{ index, count, onMove }} canRemove={count > 1} onRemove={onRemove}>
                    {onSelectCurrent && !isCurrent && <Button type="button" variant="outline" size="sm" onClick={onSelectCurrent}>今回の印を付ける</Button>}
                    {undo && <Button type="button" variant="outline" size="sm" onClick={undo.onUndo}><Undo2 className="mr-1 h-4 w-4" />{undo.label}</Button>}
                    {standard && change && <Button type="button" variant="outline" size="sm" onClick={() => onReplace({ ...standard, decidedDate: step.decidedDate })}>この回を標準に戻す</Button>}
                </RowActions>
            </EditableRow>
        )}</SortableRow>
    )
}

function WarningList({ warnings }: { warnings: readonly string[] }) {
    if (warnings.length === 0) return null
    return (
        <ul role="alert" className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {warnings.map(warning => <li key={warning}>{warning}</li>)}
        </ul>
    )
}

const SECTION_TITLE = "工程表（お客様用）"
/** 宛先と日付の行（回の id と重ならない印） */
const HEADER_ROW = "#header"
const PRINT_TITLE = "工程表の印刷"

const formatSavedAt = (iso: string) =>
    new Date(iso).toLocaleString("ja-JP", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })

/** 案件の「変更を保存」から工程表も一緒に保存するための口 */
export interface ScheduleSectionHandle {
    isDirty: boolean
    save: (caseId: number) => Promise<SavedSchedule>
    /** 工程メモへ写した結果。写さない設定ならそのまま返す */
    copyTo: (progress: ProgressStep[]) => ProgressStep[]
    /** 「次の予定」の枠から、同じ回の決定した日付を直す */
    setDecidedDate: (progressId: string, date: string) => void
}

interface ScheduleSectionProps {
    caseData: InheritanceCase
    /** 進捗のタブか印刷の画面を開いているか。開くまでは読みに行かない */
    isActive: boolean
    isSaving: boolean
    onDirtyChange: (isDirty: boolean) => void
    /** 編集中の内容を「次の予定」と工程メモの時期に映す */
    onDraftChange: (draft: ScheduleDraft) => void
    /** 案件の「変更を保存」と同じ保存。工程表は直していなくても残す（渡した紙の控えになる） */
    onSaveForPrint: () => Promise<boolean>
    /** 画面下の「工程」で開く印刷の画面。どのタブからでも、進捗タブを開かずに刷れる */
    isPrintOpen: boolean
    onPrintClose: () => void
    ref?: Ref<ScheduleSectionHandle>
}

/** 設定の標準工程と保存した工程表を読んでから編集画面を出す。読めないときは標準工程で始めない（保存した内容と取り違えるため） */
export function ScheduleSection(props: ScheduleSectionProps) {
    const { caseData, isActive, isPrintOpen, onPrintClose } = props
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
        enabled: isActive,
        gcTime: 0,
        staleTime: Infinity,
        retry: false,
    })
    if (standard.data && schedule.data !== undefined) return <ScheduleSheetEditor {...props} works={standard.data.works} saved={schedule.data} />
    const failed = [standard, schedule].filter(query => query.isError && !query.isFetching)
    const loading = failed.length > 0
        ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <p>工程表を読み込めませんでした。</p>
            <Button type="button" variant="outline" size="sm" onClick={() => failed.forEach(query => query.refetch())}>もう一度読み込む</Button>
        </div>
        : <p role="status" className="py-8 text-center text-sm text-slate-600">読み込み中...</p>
    return <>
        <FoldSection title={SECTION_TITLE}>{loading}</FoldSection>
        <Modal isOpen={isPrintOpen} onClose={onPrintClose} title={PRINT_TITLE}>{loading}</Modal>
    </>
}

/** お客様に渡す工程表（A4 縦）。案件の「変更を保存」で一緒に残す。発行日だけは残さず、開くたびに今日から始める */
function ScheduleSheetEditor({ caseData, isSaving, onDirtyChange, onDraftChange, onSaveForPrint, isPrintOpen, onPrintClose, ref, works, saved }: ScheduleSectionProps & { works: ScheduleWork[]; saved: SavedSchedule | null }) {
    const toast = useToast()
    const today = todayIsoDate()
    const progress = toProgressSteps(caseData.progress ?? [])
    // 第1回＝初回面談なので、済んだ日が工程メモにあればその月から始める
    const firstMeetingDate = progress.find(step => step.name === FIRST_MEETING_NAME)?.date
    const firstMonth = (firstMeetingDate || caseData.caseAddedDate || today).slice(0, 7)
    const { company } = useCompanyInfo()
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
    // 一度保存したのに写していない案件は、写さないと決めたものとして印を外して始める
    const hasCopy = progress.some(isScheduleProgress)
    const [copyToProgress, setCopyToProgress] = useState(!saved || hasCopy)
    // 工程メモに予定を写す案件は、「次の予定」と同じ回を今回にする。写さない案件だけ、月で決めて手で移せる
    const followsProgress = hasCopy || copyToProgress
    const currentId = followsProgress ? findCurrentScheduleId(progress, steps) : chosenCurrentId ?? defaultCurrentId(firstMonth)
    // 「標準工程に戻す」「削除」、並べ替え、1回分の内容の入れ替えの直前の内容。次に何か直すまでは取り消せる。
    // stepId があるもの（開いた行の中での操作）は、開いている行の中に「戻す」を出す
    const [undo, setUndo] = useState<{ label: string; stepId?: string; steps: ScheduleStep[]; currentId: string | null } | null>(null)

    const [paper, setPaper] = useState<PaperKind>("final")

    // 入力欄を開いている行。迷わないよう一度に1つだけ開く
    const [openRow, setOpenRow] = useState<string | null>(null)
    const toggleRow = (id: string) => setOpenRow(current => current === id ? null : id)

    const content: ScheduleContent = { addressee, startMonth, currentStepId: currentId, steps }
    const { isDirty: isContentDirty, resetBaseline } = useUnsavedChanges({ ...content, startMonth: chosenStartMonth, currentStepId: chosenCurrentId })
    const [savedAt, setSavedAt] = useState(saved?.updatedAt ?? null)
    // 保存済みの工程表をあとから写すことにしたときも、保存するものがある
    const isDirty = isContentDirty || (savedAt !== null && copyToProgress && !hasCopy)
    useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])
    useEffect(() => onDraftChange({ startMonth, steps }), [startMonth, steps, onDraftChange])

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
        setDecidedDate: (progressId, date) =>
            changeSteps(steps.map(step => scheduleProgressId(step) === progressId ? { ...step, decidedDate: date || undefined } : step)),
    }))

    const saveStatus = isDirty ? "未保存の変更あり" : savedAt ? `保存済み（${formatSavedAt(savedAt)}）` : "標準工程のまま"

    const deadline = scheduleDeadline(caseData.dateOfDeath)
    const plan = resolveSchedulePlan(startMonth, steps)
    const timings = plan.map(({ timing }) => timing)
    const timingWarnings = scheduleTimingWarnings(timings, deadline)
    const inputWarnings = [
        ...steps.flatMap((step, index) => step.title.trim() ? [] : [`第${index + 1}回の内容を入れてください。`]),
        ...(addressee.trim() ? [] : ["宛先を入れてください。"]),
        ...(issueDate ? [] : ["発行日を入れてください。"]),
    ]
    const isMonthly = isMonthlySchedule(timings)
    const currentIndex = steps.findIndex(step => step.id === currentId)
    const canPrint = Boolean(issueDate && addressee.trim()) && timings.every(formatScheduleTiming) && steps.every(step => step.title.trim())

    const changeSteps = (next: ScheduleStep[]) => {
        setSteps(next)
        setUndo(null)
    }

    const replaceStep = (next: ScheduleStep) => {
        setSteps(steps.map(step => step.id === next.id ? next : step))
        setUndo({ label: "直前の内容に戻す", stepId: next.id, steps, currentId: chosenCurrentId })
    }

    /** 決定した日付は回と一緒に動かす。前後が合わなくなれば、時期の注意が出る。inRow は開いた行の「上へ」「下へ」 */
    const moveStep = (id: string, overId: string, inRow = false) => {
        setSteps(moveById(steps, id, overId))
        setUndo({ label: "並べ替えを取り消す", stepId: inRow ? id : undefined, steps, currentId: chosenCurrentId })
    }

    const resetSteps = () => {
        setUndo({ label: "戻す前の内容にする", steps, currentId: chosenCurrentId })
        setSteps(resetScheduleSteps(works, steps))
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

    const handlePrint = (kind: PaperKind) => {
        // 紙の中身を差し替え終えてから印刷画面を開く
        flushSync(() => setPaper(kind))
        const title = exportFileName([caseData.deceasedName, kind === "draft" ? "工程表（ご相談用）" : "工程表"], "pdf").replace(/\.pdf$/, "")
        if (!printReport("printing-schedule", title)) toast.error("印刷画面を開けませんでした。再度お試しください。")
    }

    // お客様に渡した紙と案件の控えが食い違わないよう、保存できてから刷る
    const savesOnPrint = isDirty || savedAt === null

    const handlePrintFinal = async () => {
        if (savesOnPrint && !await onSaveForPrint()) return
        handlePrint("final")
    }

    const printButtons = (onPress?: () => void) => <>
        <Button type="button" variant="outline" disabled={!canPrint || isSaving} onClick={() => { onPress?.(); handlePrint("draft") }}>
            <Printer className="mr-1.5 h-4 w-4" />ご相談用を印刷
        </Button>
        <Button type="button" variant="outline" disabled={!canPrint || isSaving} onClick={() => { onPress?.(); void handlePrintFinal() }}>
            <Printer className="mr-1.5 h-4 w-4" />{savesOnPrint ? "保存して印刷" : "印刷"}
        </Button>
    </>

    return <>
        <FoldSection title={SECTION_TITLE} note={`全${steps.length}回${isMonthly ? "（月1回）" : ""}`}
            trailing={<span role="status" className={isDirty ? "text-amber-800" : undefined}>{saveStatus}</span>}>
            <div className="space-y-3">
                <p className="text-xs text-muted-foreground">変えたいところだけ「直す」を押してください。順番は左のつまみで動かせます。相談しながら決めるときは、先に「ご相談用」をお渡しします。</p>
                <WarningList warnings={timingWarnings.map(({ message }) => message)} />
                <SortableRows items={steps.map(sortableItem)} onMove={moveStep}>
                    <EditableRowList header={<EditableRow name="宛先・会社・日付" isOpen={openRow === HEADER_ROW} onToggle={() => toggleRow(HEADER_ROW)} summary={
                        <span className="flex flex-wrap gap-x-6 gap-y-1">
                            <span>宛先：{addressee.trim() || "未入力"}</span>
                            {/* 会社名の途中で折り返さない */}
                            <span>会社：<span className="inline-block">{company.name}</span></span>
                            <span>初回：{formatScheduleTiming(startMonth) || "未入力"}</span>
                            <span>発行日：{formatWareki(issueDate) || "未入力"}</span>
                        </span>
                    }>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="scheduleAddressee">宛先</Label>
                                <Input id="scheduleAddressee" value={addressee} maxLength={100} onChange={event => setAddressee(event.target.value)} />
                            </div>
                            <CompanySelect id="scheduleCompany" />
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
                            <StepCard key={step.id} works={works} step={step} index={index} count={steps.length} timing={plan[index]} monthBase={startMonth || firstMonth}
                                warnings={timingWarnings.filter(warning => warning.index === index).map(({ message }) => message)} isCurrent={step.id === currentId}
                                isOpen={openRow === step.id} onToggle={() => toggleRow(step.id)} onMove={to => moveStep(step.id, steps[to].id, true)}
                                onChange={next => changeSteps(steps.map(item => item.id === next.id ? next : item))}
                                onReplace={replaceStep} undo={undo?.stepId === step.id ? { label: undo.label, onUndo: applyUndo } : undefined}
                                onSelectCurrent={followsProgress ? undefined : () => setCurrentId(step.id)} onRemove={() => removeStep(index)} />
                        ))}
                    </EditableRowList>
                </SortableRows>

                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={steps.length >= MAX_SCHEDULE_STEPS} onClick={addStep}>
                        <Plus className="mr-1 h-4 w-4" />1回増やす
                    </Button>
                    {undo && !undo.stepId && <Button type="button" variant="outline" size="sm" onClick={applyUndo}>
                        <Undo2 className="mr-1 h-4 w-4" />{undo.label}
                    </Button>}
                    {!isDefaultSchedule(works, steps) && <Button type="button" variant="outline" size="sm" onClick={resetSteps}>
                        <RotateCcw className="mr-1 h-4 w-4" />標準工程に戻す
                    </Button>}
                </div>

                {/* 入れないと印刷できないものは、印刷ボタンのそばに出す */}
                <WarningList warnings={inputWarnings} />
                <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                    <label className="mr-auto flex cursor-pointer items-start gap-2 text-sm">
                        <InlineCheckbox checked={copyToProgress} onChange={event => setCopyToProgress(event.target.checked)} />
                        保存するとき、予定を工程メモにも写す
                    </label>
                    {printButtons()}
                </div>
            </div>
        </FoldSection>
        <Modal isOpen={isPrintOpen} onClose={onPrintClose} title={PRINT_TITLE}>
            <div className="space-y-4">
                <CompanySelect id="schedulePrintCompany" />
                <p className="text-sm text-slate-600">
                    「ご相談用」は、ご希望を書き込んでいただく案です（保存しません）。決まった工程表は「{savesOnPrint ? "保存して印刷" : "印刷"}」でお渡しします。
                    {savesOnPrint && isDirty && "案件のほかの変更も一緒に保存されます。"}
                </p>
                <WarningList warnings={[...inputWarnings, ...timingWarnings.map(({ message }) => message)]} />
                <div className="flex flex-wrap justify-end gap-2">{printButtons(onPrintClose)}</div>
            </div>
        </Modal>
        <SchedulePaper kind={paper} issueDate={issueDate} addressee={addressee} deceasedName={caseData.deceasedName} deadline={deadline}
            assigneeName={caseData.assignee?.name ?? ""} steps={steps} startMonth={startMonth} currentIndex={currentIndex} />
    </>
}
