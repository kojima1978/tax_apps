"use client"

import { useState, useRef, useEffect, useMemo } from "react"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { UserPlus, Plus, ArrowDownAZ, Download } from "lucide-react"
import type { CaseHeir, HeirPerson } from "@/types/shared"
import { createHeirPerson, updateHeirPerson } from "@/lib/api/heir-persons"
import { exportCaseHeirsToCSV } from "@/lib/export-csv"
import { fetchAddressFromPostalCode } from "@/lib/postal-code"
import { normalizePostalCodeDigits } from "@/lib/postal-code-format"
import { HeirAddModal } from "./HeirAddModal"
import { HeirCard } from "./HeirCard"
import { HeirPersonEditModal } from "./HeirPersonEditModal"
import { emptyHeirCaseInfo } from "./HeirCaseFields"
import { useToast } from "@/components/ui/Toast"
import {
    createCaseHeir,
    emptyHeirPersonForm,
    getAvailableHeirPersons,
    getHeirPersonFormState,
    getHeirPersonPayload,
    sortHeirsByDateOfBirth,
    updateHeirMemo,
    updateHeirRelationship,
} from "./heir-list-utils"
import { withPostalCodeLookupAddress } from "./case-person-utils"

interface HeirListEditorProps {
    heirs: CaseHeir[]
    persons: HeirPerson[]
    dateOfDeath?: string
    deceasedName?: string
    onChange: (heirs: CaseHeir[]) => void
    onPersonsChange: (persons: HeirPerson[]) => void
}

export function HeirListEditor({ heirs, persons, dateOfDeath, deceasedName, onChange, onPersonsChange }: HeirListEditorProps) {
    const toast = useToast()
    const [showAddModal, setShowAddModal] = useState(false)
    const [showCreateForm, setShowCreateForm] = useState(false)
    const [editingIndex, setEditingIndex] = useState<number | null>(null)
    const [searchQuery, setSearchQuery] = useState("")
    const [newPerson, setNewPerson] = useState(emptyHeirPersonForm)
    const [editPerson, setEditPerson] = useState(emptyHeirPersonForm)
    const [newCaseInfo, setNewCaseInfo] = useState(emptyHeirCaseInfo)
    const [editCaseInfo, setEditCaseInfo] = useState(emptyHeirCaseInfo)
    const [selectedPerson, setSelectedPerson] = useState<HeirPerson | null>(null)
    const [creating, setCreating] = useState(false)
    const [updating, setUpdating] = useState(false)
    const [searching, setSearching] = useState(false)
    const [editSearching, setEditSearching] = useState(false)
    const searchInputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (showAddModal && searchInputRef.current) searchInputRef.current.focus()
    }, [showAddModal])

    const filteredPersons = useMemo(
        () => getAvailableHeirPersons(persons, heirs, searchQuery),
        [persons, heirs, searchQuery],
    )

    const handleAddPerson = (person: HeirPerson) => {
        const next = [...heirs, { ...createCaseHeir(person, heirs.length), memo: newCaseInfo.memo }]
        onChange(updateHeirRelationship(next, heirs.length, newCaseInfo.relationship))
        setShowAddModal(false)
        setSearchQuery("")
    }

    const openEditModal = (index: number) => {
        setEditingIndex(index)
        setEditPerson(getHeirPersonFormState(heirs[index].person))
        setEditCaseInfo({ relationship: heirs[index].relationship || "", memo: heirs[index].memo || "" })
    }

    const openAddModal = () => {
        setShowAddModal(true)
        setShowCreateForm(false)
        setSearchQuery("")
        setSelectedPerson(null)
        setNewCaseInfo(emptyHeirCaseInfo)
    }

    const handleCreateAndAdd = async () => {
        if (!newPerson.name.trim()) return
        setCreating(true)
        try {
            const created = await createHeirPerson(getHeirPersonPayload(newPerson))
            onPersonsChange([...persons, created])
            handleAddPerson(created)
            setNewPerson(emptyHeirPersonForm)
            setShowCreateForm(false)
        } catch {
            toast.error("相続人の作成に失敗しました。入力内容を確認して再度お試しください。")
        } finally {
            setCreating(false)
        }
    }

    const handleUpdatePerson = async () => {
        if (editingIndex == null || !editPerson.name.trim()) return
        const heir = heirs[editingIndex]
        setUpdating(true)
        try {
            const payload = getHeirPersonPayload(editPerson)
            const personChanged = JSON.stringify(payload) !== JSON.stringify(getHeirPersonPayload(getHeirPersonFormState(heir.person)))
            const updated = personChanged ? await updateHeirPerson(heir.personId, payload) : heir.person
            if (personChanged) onPersonsChange(persons.map(p => p.id === updated.id ? updated : p))
            const withPerson = heirs.map(h => h.personId === updated.id ? { ...h, person: updated } : h)
            onChange(updateHeirRelationship(updateHeirMemo(withPerson, editingIndex, editCaseInfo.memo), editingIndex, editCaseInfo.relationship))
            setEditingIndex(null)
        } catch {
            toast.error("相続人の編集に失敗しました。入力内容は保持されています。再度お試しください。")
        } finally {
            setUpdating(false)
        }
    }

    const handlePostalCodeChange = async (value: string) => {
        const digits = normalizePostalCodeDigits(value)
        setNewPerson(prev => ({ ...prev, postalCode: digits }))
        if (digits.length === 7) {
            setSearching(true)
            const address = await fetchAddressFromPostalCode(digits)
            if (address) setNewPerson(prev => withPostalCodeLookupAddress({ ...prev, postalCode: digits }, address))
            setSearching(false)
        }
    }

    const searchPostalCodeForNewPerson = async () => {
        setSearching(true)
        const address = await fetchAddressFromPostalCode(newPerson.postalCode)
        if (address) setNewPerson(prev => withPostalCodeLookupAddress(prev, address))
        setSearching(false)
    }

    const handleEditPostalCodeChange = async (value: string) => {
        const digits = normalizePostalCodeDigits(value)
        setEditPerson(prev => ({ ...prev, postalCode: digits }))
        if (digits.length === 7) {
            setEditSearching(true)
            const address = await fetchAddressFromPostalCode(digits)
            if (address) setEditPerson(prev => withPostalCodeLookupAddress({ ...prev, postalCode: digits }, address))
            setEditSearching(false)
        }
    }

    const searchPostalCodeForEditPerson = async () => {
        setEditSearching(true)
        const address = await fetchAddressFromPostalCode(editPerson.postalCode)
        if (address) setEditPerson(prev => withPostalCodeLookupAddress(prev, address))
        setEditSearching(false)
    }

    const handleRemove = (index: number) => {
        if (!confirm("この相続人を案件から外しますか？（人物マスタからは削除されません）")) return
        onChange(heirs.filter((_, i) => i !== index))
    }

    const handleResortByDateOfBirth = () => {
        onChange(sortHeirsByDateOfBirth(heirs))
    }

    const handleExportCsv = () => {
        exportCaseHeirsToCSV(heirs, deceasedName ?? "", dateOfDeath)
    }

    return (
        <div className="space-y-3">
            {/* 0件のときの追加ボタンは、下の案内の中の1つだけにする */}
            {heirs.length > 0 && <div className="flex flex-wrap items-center justify-end gap-2">
                {heirs.length > 1 && (
                    <Button type="button" variant="ghost" size="sm" onClick={handleResortByDateOfBirth} title="生年月日順に並びなおします">
                        <ArrowDownAZ className="h-3.5 w-3.5 mr-1" />生年月日順に並びなおす
                    </Button>
                )}
                <Button type="button" variant="ghost" size="sm" onClick={handleExportCsv} title="この案件の相続人をCSV出力">
                    <Download className="h-3.5 w-3.5 mr-1" />CSV出力
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={openAddModal}>
                    <Plus className="h-3.5 w-3.5 mr-1" />相続人を追加
                </Button>
            </div>}

            {heirs.map((heir, index) => (
                <HeirCard
                    key={heir.personId}
                    heir={heir}
                    index={index}
                    dateOfDeath={dateOfDeath}
                    onEdit={openEditModal}
                    onRemove={handleRemove}
                />
            ))}

            {heirs.length === 0 && (
                <EmptyState
                    compact
                    icon={UserPlus}
                    title="相続人が登録されていません"
                    description="登録済みの人物から選ぶか、新しく登録して追加できます"
                    action={{ label: "相続人を追加", icon: Plus, onClick: openAddModal }}
                />
            )}

            <HeirPersonEditModal
                isOpen={editingIndex != null}
                person={editPerson}
                caseInfo={editCaseInfo}
                deceasedName={deceasedName}
                onCaseInfoChange={setEditCaseInfo}
                isUpdating={updating}
                isSearching={editSearching}
                onClose={() => setEditingIndex(null)}
                onPersonChange={setEditPerson}
                onPostalCodeChange={handleEditPostalCodeChange}
                onSearchPostalCode={searchPostalCodeForEditPerson}
                onSave={handleUpdatePerson}
            />

            <HeirAddModal
                isOpen={showAddModal}
                showCreateForm={showCreateForm}
                searchInputRef={searchInputRef}
                searchQuery={searchQuery}
                filteredPersons={filteredPersons}
                newPerson={newPerson}
                caseInfo={newCaseInfo}
                deceasedName={deceasedName}
                onCaseInfoChange={setNewCaseInfo}
                selectedPerson={selectedPerson}
                onSelectPerson={setSelectedPerson}
                isCreating={creating}
                isSearching={searching}
                onClose={() => setShowAddModal(false)}
                onSearchQueryChange={setSearchQuery}
                onShowCreateFormChange={setShowCreateForm}
                onNewPersonChange={setNewPerson}
                onAddPerson={handleAddPerson}
                onCreateAndAdd={handleCreateAndAdd}
                onPostalCodeChange={handlePostalCodeChange}
                onSearchPostalCode={searchPostalCodeForNewPerson}
            />
        </div>
    )
}
