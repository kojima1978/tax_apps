import { useId } from "react"
import { Input } from "@/components/ui/Input"
import { Label } from "@/components/ui/Label"
import type { CaseRelatedParty } from "@/types/shared"
import { PersonCard } from "./PersonCard"

interface RelatedPartyCardProps {
    party: CaseRelatedParty
    index: number
    onEdit: (index: number) => void
    onRemove: (index: number) => void
    onMemoChange: (index: number, memo: string) => void
}

export function RelatedPartyCard({ party, index, onEdit, onRemove, onMemoChange }: RelatedPartyCardProps) {
    const memoId = useId()

    return (
        <PersonCard
            person={party.person}
            kind="関係者"
            badge={party.person.profession && (
                <span className="shrink-0 rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-800">{party.person.profession}</span>
            )}
            onEdit={() => onEdit(index)}
            onRemove={() => onRemove(index)}
        >
            <div className="space-y-1">
                <Label htmlFor={memoId} className="text-xs text-muted-foreground">この案件でのメモ</Label>
                <Input
                    id={memoId}
                    value={party.memo}
                    onChange={(e) => onMemoChange(index, e.target.value)}
                    placeholder="案件固有のメモ"
                    className="h-9 text-xs"
                />
            </div>
        </PersonCard>
    )
}
