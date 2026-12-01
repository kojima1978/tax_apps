import type { Dispatch, SetStateAction } from "react"
import { Button } from "@/components/ui/Button"
import { Modal } from "@/components/ui/Modal"
import { HeirPersonForm } from "./HeirPersonForm"
import type { HeirPersonFormState } from "./heir-list-utils"
import { HeirCaseFields, type HeirCaseInfo } from "./HeirCaseFields"

interface HeirPersonEditModalProps {
    isOpen: boolean
    person: HeirPersonFormState
    caseInfo: HeirCaseInfo
    deceasedName?: string
    onCaseInfoChange: (value: HeirCaseInfo) => void
    isUpdating: boolean
    isSearching: boolean
    onClose: () => void
    onPersonChange: Dispatch<SetStateAction<HeirPersonFormState>>
    onPostalCodeChange: (value: string) => void
    onSearchPostalCode: () => void
    onSave: () => void
}

export function HeirPersonEditModal({
    isOpen,
    person,
    caseInfo,
    deceasedName,
    onCaseInfoChange,
    isUpdating,
    isSearching,
    onClose,
    onPersonChange,
    onPostalCodeChange,
    onSearchPostalCode,
    onSave,
}: HeirPersonEditModalProps) {
    return (
        <Modal isOpen={isOpen} onClose={isUpdating ? () => {} : onClose} title="相続人を編集" panelClassName="max-w-2xl heir-editor" bodyClassName="flex min-h-0 flex-col overflow-hidden p-0">
                <div className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6" aria-busy={isUpdating}>
                    <fieldset className="min-w-0" disabled={isUpdating}>
                    <HeirPersonForm
                        value={person}
                        onChange={onPersonChange}
                        isSearching={isSearching}
                        onPostalCodeChange={onPostalCodeChange}
                        onSearchPostalCode={onSearchPostalCode}
                        memoLabel="人物メモ"
                        caseFields={<HeirCaseFields value={caseInfo} onChange={onCaseInfoChange} deceasedName={deceasedName} disabled={isUpdating} />}
                    />
                    </fieldset>
                    <p className="text-xs leading-relaxed text-slate-600">基本情報・住所・連絡先の変更は、同じ人物を登録したほかの案件にも反映されます。</p>
                </div>

                <div className="flex shrink-0 justify-end gap-2 border-t bg-white p-4">
                    <Button type="button" variant="outline" onClick={onClose} disabled={isUpdating}>キャンセル</Button>
                    <Button type="button" onClick={onSave} disabled={!person.name.trim() || isUpdating}>
                        {isUpdating ? "反映中..." : "反映して閉じる"}
                    </Button>
                </div>
        </Modal>
    )
}
