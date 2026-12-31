"use client"

import { Suspense } from "react"
import { AddressCell } from "@/components/AddressCell"
import { SelectWithOther } from "@/components/ui/SelectWithOther"
import type { ColumnDef } from "@/components/MasterListPage"
import {
    PersonMasterSettingsPage,
    PersonMemoCell,
    PersonNameCell,
    createPersonMasterConfig,
    type PersonExtraField,
} from "@/components/person-master/PersonMasterSettingsPage"
import { getRelatedPartyPersons, createRelatedPartyPerson, updateRelatedPartyPerson, deleteRelatedPartyPerson } from "@/lib/api/masters"
import { RELATED_PARTY_PROFESSIONS } from "@/lib/constants/related-party-professions"
import type { RelatedPartyPerson } from "@/types/shared"

const COLUMNS: ColumnDef<RelatedPartyPerson>[] = [
    {
        key: "name",
        label: "氏名",
        width: "190px",
        narrowWidth: "120px",
        renderCell: (item) => <PersonNameCell name={item.name} nameKana={item.nameKana} />,
    },
    {
        key: "profession",
        label: "業種",
        width: "150px",
        narrowWidth: "138px",
        renderCell: (item) =>
            item.profession ? (
                <span className="inline-flex items-center rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[11px]">{item.profession}</span>
            ) : (
                <span className="text-muted-foreground">-</span>
            ),
    },
    { key: "phone", label: "電話番号", width: "130px" },
    {
        key: "address",
        label: "住所",
        width: "260px",
        renderCell: (item) => (
            <AddressCell
                postalCode={item.postalCode}
                address={item.address}
                addressFromPostalCode={item.addressFromPostalCode}
                addressManual={item.addressManual}
            />
        ),
    },
    { key: "memo", label: "メモ", width: "160px", renderCell: (item) => <PersonMemoCell memo={item.memo} /> },
]

/** 業種は追加欄でも選べる（選択肢にないものは「その他」から手入力）。 */
const PROFESSION_FIELD: PersonExtraField = {
    key: "profession",
    label: "業種",
    inNewForm: true,
    normalize: (raw) => (raw || "").trim(),
    renderInput: ({ id, value, onChange }) => (
        <SelectWithOther
            id={id}
            options={RELATED_PARTY_PROFESSIONS}
            value={value}
            onChange={onChange}
            placeholder="業種を選択"
            otherPlaceholder="業種を入力"
        />
    ),
}

const MASTER_CONFIG = createPersonMasterConfig({
    api: {
        fetchAll: getRelatedPartyPersons,
        create: createRelatedPartyPerson,
        update: updateRelatedPartyPerson,
        remove: deleteRelatedPartyPerson,
    },
    entityLabel: "関係者",
    savedParam: "related-party-persons",
    sortFields: ["name", "profession", "phone", "address"],
    extraField: PROFESSION_FIELD,
    getExtraPayload: (item: RelatedPartyPerson) => ({ profession: item.profession || "" }),
})

export default function RelatedPartyPersonsPage() {
    return (
        <Suspense fallback={<div className="container mx-auto py-10 px-4"><p className="text-muted-foreground">読み込み中...</p></div>}>
            <PersonMasterSettingsPage
                config={MASTER_CONFIG}
                title="関係者"
                idPrefix="related-party-person"
                columns={COLUMNS}
                searchPlaceholder="氏名・フリガナ・業種・電話番号・住所で検索"
                newPlaceholders={{ name: "例: 田中 太郎", nameKana: "例: タナカ タロウ" }}
                extraField={PROFESSION_FIELD}
                memoPlaceholder="用途・連絡時の注意点など"
            />
        </Suspense>
    )
}
