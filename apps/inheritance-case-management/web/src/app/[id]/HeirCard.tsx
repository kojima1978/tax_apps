import { ageOnDate } from "@/lib/age"
import type { CaseHeir } from "@/types/shared"
import { PersonCard } from "./PersonCard"

interface HeirCardProps {
    heir: CaseHeir
    index: number
    dateOfDeath?: string
    onEdit: (index: number) => void
    onRemove: (index: number) => void
}

export function HeirCard({ heir, index, dateOfDeath, onEdit, onRemove }: HeirCardProps) {
    const age = ageOnDate(heir.person.dateOfBirth, dateOfDeath)

    return (
        <PersonCard
            person={heir.person}
            kind="相続人"
            nameSuffix={age != null ? `（${age}歳）` : undefined}
            badge={
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${heir.relationship ? "bg-blue-50 text-blue-800" : "bg-amber-50 text-amber-900"}`}>
                    {heir.relationship || "続柄未設定"}
                </span>
            }
            onEdit={() => onEdit(index)}
            onRemove={() => onRemove(index)}
        >
            {heir.memo && <p className="whitespace-pre-wrap break-words border-t pt-2 text-sm text-slate-600">案件メモ：{heir.memo}</p>}
        </PersonCard>
    )
}
