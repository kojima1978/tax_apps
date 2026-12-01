import { useId } from "react"
import { Label } from "@/components/ui/Label"
import { Input } from "@/components/ui/Input"
import { SelectWithOther } from "@/components/ui/SelectWithOther"
import { HEIR_RELATIONSHIP_LABELS } from "./heir-list-utils"

export interface HeirCaseInfo {
    relationship: string
    memo: string
}

export const emptyHeirCaseInfo: HeirCaseInfo = { relationship: "", memo: "" }

export function HeirCaseFields({ value, onChange, deceasedName, disabled }: {
    value: HeirCaseInfo
    onChange: (value: HeirCaseInfo) => void
    deceasedName?: string
    disabled?: boolean
}) {
    const id = useId()
    return <fieldset disabled={disabled} className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
        <legend className="px-1 text-sm font-semibold">この案件での情報</legend>
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <div className="space-y-1.5">
                <Label htmlFor={`${id}-relationship`}>続柄</Label>
                <SelectWithOther
                    id={`${id}-relationship`}
                    options={HEIR_RELATIONSHIP_LABELS}
                    value={value.relationship}
                    onChange={relationship => onChange({ ...value, relationship })}
                    placeholder="続柄を選択"
                    otherPlaceholder="続柄を入力"
                    className="min-h-11"
                />
                <p className="text-xs leading-relaxed text-slate-600">{deceasedName ? `${deceasedName} 様` : "被相続人"}との関係</p>
            </div>
            <div className="space-y-1.5">
                <Label htmlFor={`${id}-memo`}>この案件でのメモ</Label>
                <Input id={`${id}-memo`} value={value.memo} onChange={event => onChange({ ...value, memo: event.target.value })} placeholder="連絡時の注意事項など" />
            </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">この案件だけに適用されます。反映後、案件画面の「変更を保存」で確定してください。</p>
    </fieldset>
}
