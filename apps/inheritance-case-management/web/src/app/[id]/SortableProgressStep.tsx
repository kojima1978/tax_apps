import { CalendarCheck, GripVertical, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { cn } from "@/lib/utils"
import { todayIsoDate } from "@/lib/date-utils"
import { formatWareki } from "@/lib/japanese-era"
import { progressStepLabel } from "@/lib/progress-utils"
import type { ProgressStep } from "@/types/shared"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

interface SortableProgressStepProps {
    step: ProgressStep
    /** 工程表の予定の時期（工程表から写した工程だけ） */
    planned?: string
    index: number
    isLast: boolean
    showAddRound: boolean
    onStepChange: (index: number, field: "date" | "memo", value: string) => void
    onDelete: (index: number) => void
    onAddRound: () => void
}

export function SortableProgressStep({
    step,
    planned,
    index,
    isLast,
    showAddRound,
    onStepChange,
    onDelete,
    onAddRound,
}: SortableProgressStepProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id })
    const isCompleted = !!step.date
    const name = progressStepLabel(step)

    return (
        <div
            ref={setNodeRef}
            style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}
            className="relative pl-9"
        >
            {!isLast && <div className="absolute left-[17px] top-12 bottom-0 w-0.5 bg-border" />}
            <div
                className={cn(
                    "absolute left-[7px] top-[23px] h-4 w-4 rounded-full border-2 transition-colors",
                    isCompleted ? "border-black bg-black" : "border-muted-foreground/40 bg-background",
                )}
            />
            <div className="pb-2">
                {/* 広い画面は1行。狭い画面は名前の下に入力欄を回す */}
                <div
                    className={cn(
                        "flex flex-wrap items-center gap-2 rounded-lg border bg-card/60 p-2 transition-colors",
                        isDragging && "shadow-md",
                    )}
                >
                    <button
                        type="button"
                        aria-label={`${name}をドラッグして順序変更`}
                        className="flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground/50 transition-colors hover:bg-muted hover:text-muted-foreground active:cursor-grabbing"
                        {...attributes}
                        {...listeners}
                    >
                        <GripVertical className="h-4 w-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold">{name}</p>
                        {(planned || step.date) && (
                            <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                                {planned && <span className="whitespace-nowrap">予定 {planned}</span>}
                                {step.date && <span className="whitespace-nowrap">完了 {formatWareki(step.date)}</span>}
                            </p>
                        )}
                    </div>
                    <div className="order-last grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[160px_auto_minmax(0,1fr)] lg:order-none lg:w-3/5">
                        <Input
                            type="date"
                            value={step.date || ""}
                            onChange={(e) => onStepChange(index, "date", e.target.value)}
                            aria-label={`${name}の完了日`}
                        />
                        <Button type="button" variant="outline" size="sm" className="h-11" disabled={isCompleted}
                            onClick={() => onStepChange(index, "date", todayIsoDate())} aria-label={`${name}の完了日に今日を入れる`}>
                            <CalendarCheck className="mr-1.5 h-3.5 w-3.5" />今日
                        </Button>
                        <Input
                            className="col-span-2 sm:col-span-1"
                            placeholder="備考（場所、結果など）"
                            value={step.memo || ""}
                            onChange={(e) => onStepChange(index, "memo", e.target.value)}
                            aria-label={`${name}の備考`}
                        />
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 shrink-0 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                        onClick={() => onDelete(index)}
                        aria-label={`${name}を削除`}
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
                {showAddRound && (
                    <div className="pt-2 pl-4">
                        <Button type="button" variant="outline" size="sm" onClick={onAddRound}>
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            1回増やす
                        </Button>
                    </div>
                )}
            </div>
        </div>
    )
}
