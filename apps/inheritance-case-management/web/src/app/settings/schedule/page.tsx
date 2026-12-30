"use client"

import { useState, type KeyboardEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useLinkLeaveGuard } from "@/hooks/use-link-leave-guard"
import { Plus, RotateCcw, Save, Trash2, Undo2 } from "lucide-react"
import { MasterLoadError } from "@/components/master-list/MasterLoadError"
import { EditableRow, EditableRowList, RowActions, RowSummary } from "@/components/schedule/EditableRow"
import { SortableRow, SortableRows } from "@/components/schedule/SortableRows"
import { Button } from "@/components/ui/Button"
import { InlineCheckbox } from "@/components/ui/InlineCheckbox"
import { Input } from "@/components/ui/Input"
import { StickyActionBar } from "@/components/ui/StickyActionBar"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { getScheduleStandard, saveScheduleStandard } from "@/lib/api/schedule-standard"
import { randomId } from "@/lib/random-id"
import {
    INITIAL_SCHEDULE_WORKS, MAX_SCHEDULE_WORK_TASKS, MAX_SCHEDULE_WORKS, SCHEDULE_SIDES, dropEmptyScheduleTasks,
    scheduleStandardCountErrors, scheduleWorkErrors, moveScheduleWork,
    type ScheduleStandard, type ScheduleWork, type ScheduleWorkTask,
} from "@/lib/schedule-plan"

const replaceAt = <T,>(items: readonly T[], index: number, item: T): T[] => items.map((current, at) => at === index ? item : current)
const removeAt = <T,>(items: readonly T[], index: number): T[] => items.filter((_, at) => at !== index)

function TaskList({ workName, label, tasks, onChange, onRemove }: {
    workName: string
    label: string
    tasks: ScheduleWorkTask[]
    onChange: (tasks: ScheduleWorkTask[]) => void
    onRemove: (index: number) => void
}) {
    const canAdd = tasks.length < MAX_SCHEDULE_WORK_TASKS
    const add = () => onChange([...tasks, { name: "", standard: true }])
    // 続けて入れられるよう、最後の欄の Enter で次の欄を足す（変換を確定する Enter では足さない）
    const handleEnter = (event: KeyboardEvent, index: number) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (canAdd && index === tasks.length - 1 && tasks[index].name.trim()) add()
    }
    return (
        <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-semibold">{label}</legend>
            {tasks.map((task, index) => {
                const name = `${workName}の${label}${index + 1}`
                return (
                    <div key={index} className="flex items-center gap-1">
                        {/* 印は小さいので、まわりも押せるようにする */}
                        <label className="-ml-2 flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center">
                            <input type="checkbox" className="h-4 w-4" aria-label={`${name}を最初から選んでおく`} checked={task.standard}
                                onChange={event => onChange(replaceAt(tasks, index, { ...task, standard: event.target.checked }))} />
                        </label>
                        {/* 足した欄は空なので、そのまま入力できる */}
                        <Input aria-label={name} placeholder="作業を入力" value={task.name} maxLength={40} autoFocus={!task.name}
                            onKeyDown={event => handleEnter(event, index)}
                            onChange={event => onChange(replaceAt(tasks, index, { ...task, name: event.target.value }))} />
                        <Button type="button" variant="ghost" size="sm" className="shrink-0 !px-2" aria-label={`${name}を削除`} onClick={() => onRemove(index)}>
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                )
            })}
            {canAdd && (
                <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`${workName}の${label}を追加`} onClick={add}>
                    <Plus className="mr-1 h-4 w-4" />作業を追加
                </Button>
            )}
        </fieldset>
    )
}

const workName = (work: ScheduleWork) => work.title.trim() || "名前のない内容"
const sortableItem = (work: ScheduleWork) => ({ id: work.id, name: workName(work), group: String(work.isStandard) })

interface WorkRowProps {
    work: ScheduleWork
    /** 同じまとまり（標準工程／必要に応じて）の中での位置と件数 */
    index: number
    count: number
    canRemove: boolean
    isOpen: boolean
    /** 保存できない理由。「保存」を押すまでは渡さない */
    errors: readonly string[]
    onToggleOpen: () => void
    onChange: (work: ScheduleWork) => void
    onRemoveTask: (work: ScheduleWork) => void
    onMove: (to: number) => void
    onRemove: () => void
    /** この行の中の削除・並べ替えの直後だけ渡す */
    undo?: { label: string; onUndo: () => void }
}

function WorkRow({ work, index, count, canRemove, isOpen, errors, onToggleOpen, onChange, onRemoveTask, onMove, onRemove, undo }: WorkRowProps) {
    const name = workName(work)
    return (
        <SortableRow item={sortableItem(work)} disabled={isOpen || count < 2}>{handle => (
            <EditableRow handle={handle} name={name} isOpen={isOpen} onToggle={onToggleOpen} position={work.isStandard ? index : index + MAX_SCHEDULE_WORKS}
                summary={<RowSummary round={work.isStandard ? `第${index + 1}回` : ""} title={work.title}
                    badges={[errors.length > 0 && { label: "直すところがあります", tone: "amber" }]} />}>
                {errors.length > 0 && <ErrorList errors={errors} className="mb-3" />}
                <div className="flex flex-col gap-x-6 gap-y-1 sm:flex-row sm:items-end">
                    <label className="block min-w-0 flex-1 space-y-1">
                        <span className="block text-xs text-slate-600">内容</span>
                        <Input aria-label={`${name}の名前`} placeholder="内容を入力" value={work.title} maxLength={40} autoFocus={!work.title}
                            onChange={event => onChange({ ...work, title: event.target.value })} />
                    </label>
                    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm">
                        <InlineCheckbox checked={work.isStandard} onChange={event => onChange({ ...work, isStandard: event.target.checked })} />
                        標準工程に入れる
                    </label>
                </div>
                <p className="mb-2 mt-3 text-xs text-slate-600">印を付けた作業は、工程表で最初から選ばれます。</p>
                <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
                    {SCHEDULE_SIDES.map(side => (
                        <TaskList key={side.key} workName={name} label={side.label} tasks={work[side.key]}
                            onChange={tasks => onChange({ ...work, [side.key]: tasks })}
                            onRemove={at => onRemoveTask({ ...work, [side.key]: removeAt(work[side.key], at) })} />
                    ))}
                </div>
                <RowActions name={name} move={{ index, count, onMove }} canRemove={canRemove} onRemove={onRemove}>
                    {undo && <UndoButton label={undo.label} onClick={undo.onUndo} />}
                </RowActions>
            </EditableRow>
        )}</SortableRow>
    )
}

function ErrorList({ errors, className = "" }: { errors: readonly string[]; className?: string }) {
    return (
        <ul role="alert" className={`space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 ${className}`}>
            {errors.map(error => <li key={error}>{error}</li>)}
        </ul>
    )
}

function UndoButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <Button type="button" variant="outline" size="sm" onClick={onClick}>
            <Undo2 className="mr-1 h-4 w-4" />{label}
        </Button>
    )
}

const GROUPS = [
    { isStandard: true, heading: (count: number) => `標準工程（${count}回）`, note: "工程表に、上から順に並びます" },
    { isStandard: false, heading: () => "必要に応じて", note: "工程表で、回を足すときや内容を替えるときに選べます" },
]

function ScheduleStandardEditor({ saved }: { saved: ScheduleStandard }) {
    const [works, setWorks] = useState(saved.works)
    const [savedAt, setSavedAt] = useState(saved.updatedAt)
    const [openId, setOpenId] = useState<string | null>(null)
    // 削除・並べ替えなどの直前の内容。次に何か直すまでは取り消せる。workId があるものは開いている行の中に出す
    const [undo, setUndo] = useState<{ label: string; workId?: string; works: ScheduleWork[] } | null>(null)
    // 入力の途中で注意を出さないよう、「保存」を押してから知らせる
    const [showErrors, setShowErrors] = useState(false)
    const { isDirty, resetBaseline, baselineData } = useUnsavedChanges(works)
    useLinkLeaveGuard(isDirty)
    // 成功・失敗の知らせは共通の設定（ClientLayout）が出す
    const save = useMutation({
        mutationFn: (next: ScheduleWork[]) => saveScheduleStandard(next, savedAt),
        onSuccess: result => {
            setSavedAt(result.updatedAt)
            setWorks(result.works)
            resetBaseline(result.works)
            setUndo(null)
        },
    })
    const cleaned = dropEmptyScheduleTasks(works)
    const rowErrors = new Map(cleaned.map(work => [work.id, scheduleWorkErrors(cleaned, work)]))
    const countErrors = scheduleStandardCountErrors(works)
    const isInitial = JSON.stringify(works) === JSON.stringify(INITIAL_SCHEDULE_WORKS)

    /** undoLabel を渡すと、直後だけ元に戻せる */
    const change = (next: ScheduleWork[], undoLabel?: string, workId?: string) => {
        setWorks(next)
        setUndo(undoLabel ? { label: undoLabel, workId, works } : null)
    }
    const replace = (work: ScheduleWork) => works.map(item => item.id === work.id ? work : item)
    const add = () => {
        const id = randomId()
        change([...works, { id, title: "", isStandard: false, client: [], office: [] }])
        setOpenId(id)
    }
    const remove = (work: ScheduleWork) => {
        change(works.filter(item => item.id !== work.id), `「${workName(work)}」の削除を取り消す`)
        setOpenId(null)
    }
    const replaceAll = (next: readonly ScheduleWork[], undoLabel: string) => {
        change([...next], undoLabel)
        setOpenId(null)
        setShowErrors(false)
    }
    const applyUndo = () => {
        if (!undo) return
        setWorks(undo.works)
        setUndo(null)
    }
    const handleSave = () => {
        const wrong = cleaned.find(work => rowErrors.get(work.id)?.length)
        const hasErrors = Boolean(wrong) || countErrors.length > 0
        setShowErrors(hasErrors)
        if (wrong) setOpenId(wrong.id)
        if (!hasErrors) save.mutate(cleaned)
    }

    return (
        <fieldset disabled={save.isPending} className="min-w-0">
            <SortableRows items={GROUPS.flatMap(group => works.filter(work => work.isStandard === group.isStandard)).map(sortableItem)}
                onMove={(id, overId) => change(moveScheduleWork(works, id, overId), "並べ替えを取り消す")}>
                <EditableRowList>
                    {/* 印を付け外しして移っても入力欄が作り直されないよう、2つのまとまりを1つの並びに置く */}
                    {GROUPS.flatMap(group => {
                        const members = works.filter(work => work.isStandard === group.isStandard)
                        if (members.length === 0 && !group.isStandard) return []
                        return [
                            <li key={group.note} className="flex flex-wrap items-baseline gap-x-3 bg-slate-50 px-3 py-2">
                                <h2 className="text-sm font-semibold">{group.heading(members.length)}</h2>
                                <p className="text-xs text-slate-600">{group.note}</p>
                            </li>,
                            ...members.map((work, index) => (
                                <WorkRow key={work.id} work={work} index={index} count={members.length} canRemove={works.length > 1} isOpen={openId === work.id}
                                    errors={showErrors ? rowErrors.get(work.id) ?? [] : []}
                                    onToggleOpen={() => setOpenId(openId === work.id ? null : work.id)}
                                    onChange={next => change(replace(next))}
                                    onRemoveTask={next => change(replace(next), "作業の削除を取り消す", work.id)}
                                    onMove={to => change(moveScheduleWork(works, work.id, members[to].id), "並べ替えを取り消す", work.id)}
                                    onRemove={() => remove(work)}
                                    undo={undo?.workId === work.id ? { label: undo.label, onUndo: applyUndo } : undefined} />
                            )),
                        ]
                    })}
                </EditableRowList>
            </SortableRows>

            <div className="mt-3 flex flex-wrap gap-2">
                {works.length < MAX_SCHEDULE_WORKS && (
                    <Button type="button" variant="outline" size="sm" onClick={add}>
                        <Plus className="mr-1 h-4 w-4" />内容を追加
                    </Button>
                )}
                {undo && !undo.workId && <UndoButton label={undo.label} onClick={applyUndo} />}
                {!isInitial && (
                    <Button type="button" variant="outline" size="sm" onClick={() => replaceAll(INITIAL_SCHEDULE_WORKS, "戻す前の内容にする")}>
                        <RotateCcw className="mr-1 h-4 w-4" />初期の内容に戻す
                    </Button>
                )}
            </div>

            {showErrors && countErrors.length > 0 && <ErrorList errors={countErrors} className="mt-4" />}

            <StickyActionBar className="items-center gap-2 !p-3">
                <p role="status" className={`min-w-0 flex-1 text-sm ${isDirty ? "text-amber-800" : "text-slate-600"}`}>
                    {isDirty ? "未保存" : savedAt ? "保存済み" : "初期の内容のまま"}
                </p>
                {isDirty && <Button type="button" variant="ghost" className="!px-3" onClick={() => replaceAll(baselineData, "取り消した変更を戻す")}>変更を取り消す</Button>}
                <Button type="button" disabled={!isDirty} onClick={handleSave}>
                    <Save className="mr-1.5 h-4 w-4" />{save.isPending ? "保存中..." : "保存"}
                </Button>
            </StickyActionBar>
        </fieldset>
    )
}

export default function ScheduleStandardPage() {
    const { data, isError, isFetching, error, refetch } = useQuery({
        queryKey: ["schedule-standard"],
        queryFn: getScheduleStandard,
        gcTime: 0,
        staleTime: Infinity,
        retry: false,
    })
    return (
        <div className="container mx-auto max-w-4xl px-4 py-10">
            <h1 className="mb-2 text-xl font-bold">標準工程</h1>
            <p className="mb-5 text-sm leading-relaxed text-slate-600">
                変えたいところだけ「直す」を押してください。順番は左のつまみで動かせます。案件に保存済みの工程表は変わりません。
            </p>
            {data ? <ScheduleStandardEditor saved={data} />
                : isError && !isFetching ? <MasterLoadError label="標準工程" message={error.message} onReload={() => refetch()} />
                : <p role="status" className="text-sm text-muted-foreground">読み込み中...</p>}
        </div>
    )
}
