import { useId, type Dispatch, type SetStateAction, type ReactNode } from "react"
import { JpDateInput } from "@/components/ui/JpDateInput"
import { Label } from "@/components/ui/Label"
import { CasePersonForm } from "./CasePersonForm"
import type { HeirPersonFormState } from "./heir-list-utils"

interface HeirPersonFormProps {
    value: HeirPersonFormState
    onChange: Dispatch<SetStateAction<HeirPersonFormState>>
    isSearching: boolean
    onPostalCodeChange: (value: string) => void
    onSearchPostalCode: () => void
    autoFocusName?: boolean
    memoLabel: string
    caseFields?: ReactNode
}

export function HeirPersonForm({
    value,
    onChange,
    isSearching,
    onPostalCodeChange,
    onSearchPostalCode,
    autoFocusName,
    memoLabel,
    caseFields,
}: HeirPersonFormProps) {
    const birthDateId = useId()
    return (
        <CasePersonForm
            value={value}
            onChange={onChange}
            isSearching={isSearching}
            onPostalCodeChange={onPostalCodeChange}
            onSearchPostalCode={onSearchPostalCode}
            autoFocusName={autoFocusName}
            memoLabel={memoLabel}
            grouped
            betweenIdentityAndContact={caseFields}
            afterIdentityFields={(
                <div className="space-y-1.5">
                    <Label htmlFor={birthDateId}>生年月日</Label>
                    <JpDateInput
                        id={birthDateId}
                        defaultEra="showa"
                        value={value.dateOfBirth}
                        onChange={(dateOfBirth) => onChange(person => ({ ...person, dateOfBirth }))}
                    />
                </div>
            )}
        />
    )
}
