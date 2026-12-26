import type { ReactNode } from "react"
import { Edit3, X } from "lucide-react"
import { formatPostalCodeForDisplay } from "@/lib/postal-code-format"
import type { PersonBase } from "@/types/shared"
import { getDisplayAddress } from "./case-person-utils"

interface PersonCardProps {
    person: PersonBase
    /** 氏名のすぐ後ろに続ける文字（年齢など） */
    nameSuffix?: string
    /** 氏名の横の印（続柄・職業） */
    badge?: ReactNode
    /** 「相続人」「関係者」。ボタンの説明に使う */
    kind: string
    onEdit: () => void
    onRemove: () => void
    /** 案件ごとのメモ */
    children?: ReactNode
}

/** 相続人・関係者の1人分。どちらのタブでも見せ方とボタンの位置をそろえる */
export function PersonCard({ person, nameSuffix, badge, kind, onEdit, onRemove, children }: PersonCardProps) {
    const address = getDisplayAddress(person)
    return (
        <div className="space-y-2 rounded-lg border p-3">
            {/* ボタンは氏名の行の右端。住所などは下で幅いっぱいを使い、狭い画面でも切らずに折り返す */}
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    {person.nameKana && <div className="break-words text-xs text-muted-foreground">{person.nameKana}</div>}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-words text-sm font-medium">{person.name}{nameSuffix}</span>
                        {badge}
                    </div>
                </div>
                <div className="flex shrink-0 items-center">
                    <button
                        type="button"
                        className="flex min-h-11 items-center gap-1 rounded px-2 text-sm text-slate-700 hover:bg-muted"
                        onClick={onEdit}
                        title={`${kind}を編集`}
                        aria-label={`${person.name}の${kind}情報を編集`}
                    >
                        <Edit3 className="h-3.5 w-3.5" />
                        編集
                    </button>
                    <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={onRemove}
                        title={`この${kind}を外す`}
                        aria-label={`${person.name}を案件から外す`}
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>
            {(person.postalCode || address || person.phone || person.memo) && (
                <div className="space-y-1 break-words text-xs text-muted-foreground">
                    {(person.postalCode || address) && (
                        <p>{person.postalCode && `${formatPostalCodeForDisplay(person.postalCode)} `}{address}</p>
                    )}
                    {person.phone && <p>{person.phone}</p>}
                    {person.memo && <p className="whitespace-pre-wrap">{person.memo}</p>}
                </div>
            )}
            {children}
        </div>
    )
}
