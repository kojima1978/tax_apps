"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { ChevronDown, ChevronRight, ChevronUp, Plus, RotateCcw, Save, Trash2 } from "lucide-react"
import { MasterLoadError } from "@/components/master-list/MasterLoadError"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { StickyActionBar } from "@/components/ui/StickyActionBar"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import { getScheduleStandard, saveScheduleStandard } from "@/lib/api/schedule-standard"
import { randomId } from "@/lib/random-id"
import {
    INITIAL_SCHEDULE_WORKS, MAX_SCHEDULE_WORK_TASKS, MAX_SCHEDULE_WORKS, scheduleWorksErrors, standardScheduleWorks,
    type ScheduleSide, type ScheduleStandard, type ScheduleWork, type ScheduleWorkTask,
} from "@/lib/schedule-plan"

const SIDES: { key: ScheduleSide; label: string }[] = [
    { key: "client", label: "お客様" },
    { key: "office", label: "当事務所" },
]

const replaceAt = <T,>(items: readonly T[], index: number, item: T): T[] => items.map((current, at) => at === index ? item : current)
const removeAt = <T,>(items: readonly T[], index: number): T[] => items.filter((_, at) => at !== index)

function TaskList({ workName, label, tasks, onChange }: { workName: string; label: string; tasks: ScheduleWorkTask[]; onChange: (tasks: ScheduleWorkTask[]) => void }) {
    return (
        <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm font-semibold">{label}の作業</legend>
            {tasks.length > 0 && <p className="text-xs text-slate-600">印を付けた作業は、この内容を選ぶと最初から入ります。</p>}
            {tasks.map((task, index) => {
                const name = `${workName}の${label}の作業${index + 1}`
                return (
                    <div key={index} className="flex items-center gap-2">
                        <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`${name}を最初から入れる`} checked={task.standard}
                            onChange={event => onChange(replaceAt(tasks, index, { ...task, standard: event.target.checked }))} />
                        <Input aria-label={name} value={task.name} maxLength={40}
                            onChange={event => onChange(replaceAt(tasks, index, { ...task, name: event.target.value }))} />
                        <Button type="button" variant="ghost" size="sm" className="shrink-0 !px-2" aria-label={`${name}を削除`} onClick={() => onChange(removeAt(tasks, index))}>
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                )
            })}
            <Button type="button" variant="outline" size="sm" aria-label={`${workName}の${label}の作業を追加`} disabled={tasks.length >= MAX_SCHEDULE_WORK_TASKS}
                onClick={() => onChange([...tasks, { name: "", standard: true }])}>
                <Plus className="mr-1 h-4 w-4" />作業を追加
            </Button>
        </fieldset>
    )
}

interface WorkRowProps {
    work: ScheduleWork
    index: number
    count: number
    /** 標準工程の何回目か。標準に入っていなければ 0 */
    standardNumber: number
    isOpen: boolean
    onToggleOpen: () => void
    onChange: (work: ScheduleWork) => void
    onMove: (to: number) => void
    onRemove: () => void
}

function WorkRow({ work, index, count, standardNumber, isOpen, onToggleOpen, onChange, onMove, onRemove }: WorkRowProps) {
    const name = work.title.trim() || `${index + 1}番目の内容`
    return (
        <li className={`rounded-lg border p-3 ${work.isStandard ? "bg-blue-50/60" : "bg-white"}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label className="flex min-h-9 w-24 shrink-0 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" aria-label={`${name}を標準工程に入れる`} checked={work.isStandard}
                        onChange={event => onChange({ ...work, isStandard: event.target.checked })} />
                    {standardNumber ? `第${standardNumber}回` : "入れない"}
                </label>
                <Input aria-label={`${index + 1}番目の内容の名前`} className="min-w-40 flex-1" placeholder="内容を入力" value={work.title} maxLength={40}
                    onChange={event => onChange({ ...work, title: event.target.value })} />
                <div className="ml-auto flex shrink-0 items-center">
                    <Button type="button" variant="ghost" size="sm" className="!px-2" aria-expanded={isOpen} aria-label={`${name}の作業`} onClick={onToggleOpen}>
                        {isOpen ? <ChevronDown className="mr-1 h-4 w-4" /> : <ChevronRight className="mr-1 h-4 w-4" />}作業 {work.client.length + work.office.length}件
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`${name}を上へ`} disabled={index === 0} onClick={() => onMove(index - 1)}>
                        <ChevronUp className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`${name}を下へ`} disabled={index === count - 1} onClick={() => onMove(index + 1)}>
                        <ChevronDown className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="!px-2" aria-label={`${name}を削除`} disabled={count === 1} onClick={onRemove}>
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
            </div>
            {isOpen && (
                <div className="mt-3 grid gap-5 border-t pt-3 md:grid-cols-2">
                    {SIDES.map(side => (
                        <TaskList key={side.key} workName={name} label={side.label} tasks={work[side.key]} onChange={tasks => onChange({ ...work, [side.key]: tasks })} />
                    ))}
                </div>
            )}
        </li>
    )
}

function ScheduleStandardEditor({ saved }: { saved: ScheduleStandard }) {
    const [works, setWorks] = useState(saved.works)
    const [savedAt, setSavedAt] = useState(saved.updatedAt)
    const [openId, setOpenId] = useState<string | null>(null)
    const { isDirty, resetBaseline, baselineData } = useUnsavedChanges(works)
    // 成功・失敗の知らせは共通の設定（ClientLayout）が出す
    const save = useMutation({
        mutationFn: () => saveScheduleStandard(works, savedAt),
        onSuccess: result => {
            setSavedAt(result.updatedAt)
            setWorks(result.works)
            resetBaseline(result.works)
        },
    })
    const errors = scheduleWorksErrors(works)
    const standard = standardScheduleWorks(works)
    const isInitial = JSON.stringify(works) === JSON.stringify(INITIAL_SCHEDULE_WORKS)

    const move = (from: number, to: number) => {
        const next = removeAt(works, from)
        next.splice(to, 0, works[from])
        setWorks(next)
    }
    const add = () => {
        const id = randomId()
        setWorks([...works, { id, title: "", isStandard: false, client: [], office: [] }])
        setOpenId(id)
    }
    const resetToInitial = () => {
        if (confirm("画面の内容を、初期の内容に入れ替えますか？（「保存」を押すまで確定しません）")) setWorks([...INITIAL_SCHEDULE_WORKS])
    }

    return (
        <fieldset disabled={save.isPending} className="min-w-0">
            <section aria-label="標準工程の並び" className="mb-4 rounded-lg border bg-white p-4 text-sm">
                <p className="mb-1 font-semibold">標準工程 {standard.length}回</p>
                <p>{standard.map(work => work.title.trim() || "（名前なし）").join(" → ") || "まだ選ばれていません。"}</p>
            </section>

            <ol className="space-y-2">
                {works.map((work, index) => (
                    <WorkRow key={work.id} work={work} index={index} count={works.length} standardNumber={standard.indexOf(work) + 1} isOpen={openId === work.id}
                        onToggleOpen={() => setOpenId(openId === work.id ? null : work.id)}
                        onChange={next => setWorks(replaceAt(works, index, next))}
                        onMove={to => move(index, to)} onRemove={() => setWorks(removeAt(works, index))} />
                ))}
            </ol>

            <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={works.length >= MAX_SCHEDULE_WORKS} onClick={add}>
                    <Plus className="mr-1 h-4 w-4" />内容を追加
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={isInitial} onClick={resetToInitial}>
                    <RotateCcw className="mr-1 h-4 w-4" />初期の内容に戻す
                </Button>
            </div>

            {errors.length > 0 && (
                <ul role="alert" className="mt-4 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    {errors.map(error => <li key={error}>{error}</li>)}
                </ul>
            )}

            <StickyActionBar className="flex-wrap items-center">
                <p role="status" className={`mr-auto text-sm ${isDirty ? "font-bold text-amber-800" : "text-slate-600"}`}>
                    {isDirty ? "保存していない変更があります。" : savedAt ? "保存済みです。" : "初期の内容のままです。"}
                </p>
                <Button type="button" variant="ghost" disabled={!isDirty} onClick={() => setWorks(baselineData)}>変更を取り消す</Button>
                <Button type="button" disabled={!isDirty || errors.length > 0} onClick={() => save.mutate()}>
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
                お客様用の工程表で選べる内容です。印を付けた内容が、上から順に標準工程になります。変更は、これから作る工程表と「標準工程に戻す」に使われ、保存済みの工程表は変わりません。
            </p>
            {data ? <ScheduleStandardEditor saved={data} />
                : isError && !isFetching ? <MasterLoadError label="標準工程" message={error.message} onReload={() => refetch()} />
                : <p role="status" className="text-sm text-muted-foreground">読み込み中...</p>}
        </div>
    )
}
