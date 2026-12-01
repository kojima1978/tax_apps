import type { Dispatch, RefObject, SetStateAction } from "react"
import { UserPlus } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Modal } from "@/components/ui/Modal"
import type { HeirPerson } from "@/types/shared"
import { HeirPersonForm } from "./HeirPersonForm"
import { HeirCaseFields, type HeirCaseInfo } from "./HeirCaseFields"
import { getDisplayAddress } from "./case-person-utils"
import {
    emptyHeirPersonForm,
    type HeirPersonFormState,
} from "./heir-list-utils"

interface HeirAddModalProps {
    isOpen: boolean
    showCreateForm: boolean
    searchInputRef: RefObject<HTMLInputElement | null>
    searchQuery: string
    filteredPersons: HeirPerson[]
    newPerson: HeirPersonFormState
    caseInfo: HeirCaseInfo
    deceasedName?: string
    onCaseInfoChange: (value: HeirCaseInfo) => void
    selectedPerson: HeirPerson | null
    onSelectPerson: (person: HeirPerson | null) => void
    isCreating: boolean
    isSearching: boolean
    onClose: () => void
    onSearchQueryChange: (value: string) => void
    onShowCreateFormChange: (show: boolean) => void
    onNewPersonChange: Dispatch<SetStateAction<HeirPersonFormState>>
    onAddPerson: (person: HeirPerson) => void
    onCreateAndAdd: () => void
    onPostalCodeChange: (value: string) => void
    onSearchPostalCode: () => void
}

export function HeirAddModal({
    isOpen,
    showCreateForm,
    searchInputRef,
    searchQuery,
    filteredPersons,
    newPerson,
    caseInfo,
    deceasedName,
    onCaseInfoChange,
    selectedPerson,
    onSelectPerson,
    isCreating,
    isSearching,
    onClose,
    onSearchQueryChange,
    onShowCreateFormChange,
    onNewPersonChange,
    onAddPerson,
    onCreateAndAdd,
    onPostalCodeChange,
    onSearchPostalCode,
}: HeirAddModalProps) {
    const handleStartCreate = () => {
        onShowCreateFormChange(true)
        onNewPersonChange({ ...emptyHeirPersonForm, name: searchQuery })
    }

    return (
        <Modal isOpen={isOpen} onClose={isCreating ? () => {} : onClose} title="相続人を追加" panelClassName="max-w-2xl heir-editor" bodyClassName="flex min-h-0 flex-col overflow-hidden p-0">
            <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
            {selectedPerson ? (
                <>
                    <div className="rounded-lg border bg-slate-50 p-4">
                        <p className="text-xs text-slate-600">追加する相続人</p>
                        {selectedPerson.nameKana && <p className="text-sm text-slate-600">{selectedPerson.nameKana}</p>}
                        <p className="mt-1 text-base font-semibold">{selectedPerson.name}</p>
                        {getDisplayAddress(selectedPerson) && <p className="mt-2 break-words text-sm text-slate-600">{getDisplayAddress(selectedPerson)}</p>}
                    </div>
                    <HeirCaseFields value={caseInfo} onChange={onCaseInfoChange} deceasedName={deceasedName} />
                </>
            ) : showCreateForm ? (
                <div className="space-y-5">
                    <fieldset disabled={isCreating} className="min-w-0">
                    <HeirPersonForm
                        value={newPerson}
                        onChange={onNewPersonChange}
                        isSearching={isSearching}
                        onPostalCodeChange={onPostalCodeChange}
                        onSearchPostalCode={onSearchPostalCode}
                        memoLabel="人物メモ"
                        caseFields={<HeirCaseFields value={caseInfo} onChange={onCaseInfoChange} deceasedName={deceasedName} disabled={isCreating} />}
                    />
                    </fieldset>
                </div>
            ) : (
                <div className="space-y-3">
                    <div className="flex gap-2">
                        <Input
                            ref={searchInputRef}
                            value={searchQuery}
                            onChange={e => onSearchQueryChange(e.target.value)}
                            placeholder="氏名・フリガナ・電話番号・住所で検索"
                            aria-label="追加する相続人を検索"
                            className="flex-1"
                        />
                        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={handleStartCreate}>
                            <UserPlus className="h-3.5 w-3.5 mr-1" />新規作成
                        </Button>
                    </div>
                    <p className="text-sm text-slate-600">人物を選び、続柄を確認してから追加します。</p>
                    <div className="max-h-80 overflow-y-auto border rounded-lg divide-y">
                        {filteredPersons.length === 0 ? (
                            <p className="text-sm text-muted-foreground text-center py-6">
                                {searchQuery ? "該当する人物が見つかりません" : "登録済みの人物がありません"}
                            </p>
                        ) : (
                            filteredPersons.map(person => {
                                const address = getDisplayAddress(person)
                                return (
                                    <button
                                        key={person.id}
                                        type="button"
                                        className="w-full text-left px-3 py-2.5 hover:bg-muted/50 transition-colors"
                                        onClick={() => onSelectPerson(person)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="min-w-0">
                                                {person.nameKana && (
                                                    <div className="truncate text-xs text-muted-foreground">{person.nameKana}</div>
                                                )}
                                                <div className="truncate text-sm font-medium">{person.name}</div>
                                            </div>
                                            {person.phone && <span className="text-xs text-muted-foreground">{person.phone}</span>}
                                        </div>
                                        {address && (
                                            <p className="text-xs text-muted-foreground mt-0.5 truncate">{address}</p>
                                        )}
                                    </button>
                                )
                            })
                        )}
                    </div>
                </div>
            )}
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t bg-white p-4">
                {selectedPerson ? <>
                    <Button type="button" variant="outline" onClick={() => onSelectPerson(null)}>選び直す</Button>
                    <Button type="button" onClick={() => onAddPerson(selectedPerson)}>この相続人を追加</Button>
                </> : showCreateForm ? <>
                    <Button type="button" variant="outline" onClick={() => onShowCreateFormChange(false)} disabled={isCreating}>戻る</Button>
                    <Button type="button" onClick={onCreateAndAdd} disabled={!newPerson.name.trim() || isCreating}>{isCreating ? "作成中..." : "作成して追加"}</Button>
                </> : <Button type="button" variant="outline" onClick={onClose}>キャンセル</Button>}
            </div>
        </Modal>
    )
}
