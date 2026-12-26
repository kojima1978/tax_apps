import { useRef } from "react"
import { CalendarCheck } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Label } from "@/components/ui/Label"
import { cn } from "@/lib/utils"
import type { InheritanceCase } from "@/types/shared"
import {
    CASE_STATUS_OPTIONS,
    MILESTONE_DATES,
    isMilestoneTriggered,
    type MilestoneDateField,
} from "@/types/constants"
import { todayIsoDate } from "@/lib/date-utils"
import { emptyMilestoneMemory, selectStatusWithMilestones } from "./status-milestones"

interface ProgressStatusSummaryProps {
    formData: InheritanceCase
    /** 保存済みの内容。戻したステータスの日付を元へ戻すのに使う */
    savedData: InheritanceCase
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
}

// メインフロー（見送りは分岐・終端のため分離して表示）
const MAIN_FLOW = CASE_STATUS_OPTIONS.filter(s => s !== "見送り")

function StatusButton({ value, selected, onSelect }: { value: InheritanceCase["status"]; selected: boolean; onSelect: (v: InheritanceCase["status"]) => void }) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(value)}
            className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-white text-muted-foreground hover:bg-muted",
            )}
        >
            <span
                className={cn(
                    "h-2.5 w-2.5 rounded-full border",
                    selected ? "border-white bg-white" : "border-muted-foreground/40",
                )}
            />
            {value}
        </button>
    )
}

function MilestoneDate({
    field,
    label,
    value,
    handleChange,
    onSet,
}: {
    field: MilestoneDateField
    label: string
    value: string
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    onSet: () => void
}) {
    return (
        <div className="space-y-1">
            <Label htmlFor={field} className="flex items-center gap-1.5 text-xs">
                {label}日 <span className="text-gray-500">*</span>
            </Label>
            <div className="flex gap-2">
                <Input id={field} name={field} type="date" value={value} onChange={handleChange} />
                {/* 入っている日付を押し間違いで上書きしないよう、空欄のときだけ出す */}
                {!value && (
                    <Button type="button" variant="outline" size="sm" className="h-11 shrink-0" aria-label={`${label}日に今日を入れる`} onClick={onSet}>
                        <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />
                        今日
                    </Button>
                )}
            </div>
        </div>
    )
}

export function ProgressStatusSummary({
    formData,
    savedData,
    handleChange,
    setFormData,
}: ProgressStatusSummaryProps) {
    const milestoneMemory = useRef(emptyMilestoneMemory())
    const reached = MILESTONE_DATES.filter(({ field }) => isMilestoneTriggered(field, formData.status))
    const upcoming = MILESTONE_DATES.filter(milestone => !reached.includes(milestone))

    const selectStatus = (status: InheritanceCase["status"]) => {
        const { patch, memory } = selectStatusWithMilestones({
            data: formData, status, memory: milestoneMemory.current, saved: savedData, today: todayIsoDate(),
        })
        milestoneMemory.current = memory
        setFormData(prev => ({ ...prev, ...patch }))
    }

    return (
        <div className="rounded-lg border bg-card/50 p-3">
            <div className="mb-2.5">
                <h3 className="text-sm font-semibold">案件ステータスと日付</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    到達した日付は自動で入ります。日付は手で直せます
                </p>
            </div>

            <div className="space-y-1.5">
                <Label className="text-xs">ステータス <span className="text-gray-500">*</span></Label>
                <div className="flex flex-wrap items-center gap-1.5">
                    {MAIN_FLOW.map(s => (
                        <StatusButton key={s} value={s} selected={formData.status === s} onSelect={selectStatus} />
                    ))}
                    <span className="mx-0.5 h-6 w-px bg-border" aria-hidden="true" />
                    <StatusButton value="見送り" selected={formData.status === "見送り"} onSelect={selectStatus} />
                </div>
            </div>

            <label className="mt-3 flex cursor-pointer items-center gap-2 border-t pt-3 text-xs">
                <input
                    type="checkbox"
                    name="isUndivided"
                    checked={!!formData.isUndivided}
                    onChange={(e) => setFormData(prev => ({ ...prev, isUndivided: e.target.checked }))}
                    className="h-4 w-4 rounded border-input"
                />
                遺産未分割
                <span className="text-[11px] text-muted-foreground">（申告済以降で有効）</span>
            </label>

            {reached.length > 0 && <div className="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-2 lg:grid-cols-4">
                {reached.map(({ field, label }) => (
                    <MilestoneDate
                        key={field}
                        field={field}
                        label={label}
                        value={(formData[field] as string | null) || ""}
                        handleChange={handleChange}
                        onSet={() => setFormData(prev => ({ ...prev, [field]: todayIsoDate() }))}
                    />
                ))}
            </div>}
            {/* 見送りは先へ進まないので、これから入る日付の案内は出さない */}
            {upcoming.length > 0 && formData.status !== "見送り" && (
                <p className={cn("mt-3 text-xs text-muted-foreground", reached.length === 0 && "border-t pt-3")}>
                    {upcoming.map(({ label }) => `${label}日`).join("・")}は、ステータスを{upcoming.map(({ statuses }) => statuses[0]).join("・")}にすると入ります
                </p>
            )}
        </div>
    )
}
