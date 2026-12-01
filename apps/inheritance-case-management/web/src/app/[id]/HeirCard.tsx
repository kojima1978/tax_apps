import { Edit3, X } from "lucide-react"
import { ageOnDate } from "@/lib/age"
import { formatPostalCodeForDisplay } from "@/lib/postal-code-format"
import type { CaseHeir } from "@/types/shared"
import { getDisplayAddress } from "./case-person-utils"

interface HeirCardProps {
    heir: CaseHeir
    index: number
    dateOfDeath?: string
    onEdit: (index: number) => void
    onRemove: (index: number) => void
}

export function HeirCard({
    heir,
    index,
    dateOfDeath,
    onEdit,
    onRemove,
}: HeirCardProps) {
    const age = ageOnDate(heir.person.dateOfBirth, dateOfDeath)
    const address = getDisplayAddress(heir.person)

    return (
        <div className="p-3 border rounded-lg space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1 min-w-0">
                    <div className="mb-1">
                            {heir.person.nameKana && <div className="truncate text-xs text-muted-foreground">{heir.person.nameKana}</div>}
                            <div className="flex min-w-0 items-center gap-2 overflow-x-auto whitespace-nowrap">
                                <span className="shrink-0 text-sm font-medium">{heir.person.name}{age != null && `（${age}歳）`}</span>
                                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${heir.relationship ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>
                                    {heir.relationship || "続柄未設定"}
                                </span>
                            </div>
                    </div>
                    {(heir.person.postalCode || address) && (
                        <p className="overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">
                            {heir.person.postalCode && `${formatPostalCodeForDisplay(heir.person.postalCode)} `}{address}
                        </p>
                    )}
                    {heir.person.phone && <p className="mt-1 overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">{heir.person.phone}</p>}
                    {heir.person.memo && (
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">{heir.person.memo}</p>
                    )}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-1">
                    <button
                        type="button"
                        className="flex min-h-11 items-center gap-1 rounded px-2 text-sm text-slate-700 hover:bg-muted"
                        onClick={() => onEdit(index)}
                        title="相続人を編集"
                        aria-label={`${heir.person.name}の相続人情報を編集`}
                    >
                        <Edit3 className="h-3.5 w-3.5" />
                        編集
                    </button>
                    <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                        onClick={() => onRemove(index)}
                        title="この相続人を外す"
                        aria-label={`${heir.person.name}を案件から外す`}
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>
            {heir.memo && <p className="whitespace-pre-wrap break-words border-t pt-2 text-sm text-slate-600">案件メモ：{heir.memo}</p>}
        </div>
    )
}
