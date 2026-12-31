"use client"

import { Suspense, useCallback, useState } from "react"
import { Download } from "lucide-react"
import { AddressCell } from "@/components/AddressCell"
import { Button } from "@/components/ui/Button"
import { JpDateInput } from "@/components/ui/JpDateInput"
import type { ColumnDef } from "@/components/MasterListPage"
import {
    PersonMasterSettingsPage,
    PersonMemoCell,
    PersonNameCell,
    createPersonMasterConfig,
    type PersonExtraField,
} from "@/components/person-master/PersonMasterSettingsPage"
import { useToast } from "@/components/ui/Toast"
import { getHeirPersons, createHeirPerson, updateHeirPerson, deleteHeirPerson } from "@/lib/api/masters"
import { getHeirPersonRelatedCaseNames } from "@/lib/api/heir-persons"
import { exportHeirPersonsToCSV } from "@/lib/export-csv"
import { formatWareki } from "@/lib/japanese-era"
import type { HeirPerson } from "@/types/shared"
import { RelatedCasesPopover } from "./RelatedCasesPopover"

const COLUMNS: ColumnDef<HeirPerson>[] = [
    {
        key: "name",
        label: "氏名",
        width: "190px",
        narrowWidth: "120px",
        renderCell: (item) => <PersonNameCell name={item.name} nameKana={item.nameKana} />,
    },
    {
        key: "dateOfBirth",
        label: "生年月日",
        width: "150px",
        narrowWidth: "138px",
        renderCell: (item) => item.dateOfBirth ? (
            <span className="text-sm">{formatWareki(item.dateOfBirth)}</span>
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
    {
        key: "relatedCases",
        label: "関連案件",
        width: "110px",
        renderCell: (item) => (
            <RelatedCasesPopover
                personId={item.id}
                count={item._count?.caseLinks ?? 0}
                personName={item.name}
            />
        ),
    },
    { key: "memo", label: "メモ", width: "160px", renderCell: (item) => <PersonMemoCell memo={item.memo} /> },
]

/** 生年月日は編集でだけ入れる（追加欄には出さない）。 */
const DATE_OF_BIRTH_FIELD: PersonExtraField = {
    key: "dateOfBirth",
    label: "生年月日",
    inNewForm: false,
    normalize: (raw) => raw?.trim() || null,
    renderInput: ({ id, value, onChange }) => (
        <JpDateInput defaultEra="showa" id={id} value={value} onChange={onChange} />
    ),
}

const MASTER_CONFIG = createPersonMasterConfig({
    api: { fetchAll: getHeirPersons, create: createHeirPerson, update: updateHeirPerson, remove: deleteHeirPerson },
    entityLabel: "相続人",
    savedParam: "heir-persons",
    sortFields: ["name", "dateOfBirth", "phone", "address"],
    extraField: DATE_OF_BIRTH_FIELD,
    getExtraPayload: (item: HeirPerson) => ({ dateOfBirth: item.dateOfBirth || null }),
})

/** 絞り込み・並び替え後の一覧を、関連案件の名前つきで CSV に書き出す。 */
function HeirPersonsCsvButton({ persons }: { persons: HeirPerson[] }) {
    const toast = useToast()
    const [isExporting, setIsExporting] = useState(false)

    const handleExportCSV = useCallback(async () => {
        setIsExporting(true)
        try {
            const withCases = persons.filter(p => (p._count?.caseLinks ?? 0) > 0)
            const relatedCaseNames = new Map<number, string[]>()

            if (withCases.length > 0) {
                const result = await getHeirPersonRelatedCaseNames(withCases.map(p => p.id))
                for (const person of withCases) {
                    relatedCaseNames.set(person.id, result[person.id] ?? [])
                }
            }

            exportHeirPersonsToCSV(persons, relatedCaseNames)
        } catch {
            toast.error("CSV出力に失敗しました")
        } finally {
            setIsExporting(false)
        }
    }, [persons, toast])

    return (
        <Button
            variant="outline"
            size="sm"
            className="h-10 rounded-md px-4"
            disabled={isExporting}
            onClick={() => { void handleExportCSV() }}
        >
            <Download className="mr-1.5 h-4 w-4" />{isExporting ? "出力中..." : "CSV出力"}
        </Button>
    )
}

export default function HeirPersonsPage() {
    return (
        <Suspense fallback={<div className="container mx-auto py-10 px-4"><p className="text-muted-foreground">読み込み中...</p></div>}>
            <PersonMasterSettingsPage
                config={MASTER_CONFIG}
                title="相続人"
                idPrefix="heir-person"
                columns={COLUMNS}
                searchPlaceholder="氏名・フリガナ・電話番号・住所で検索"
                newPlaceholders={{ name: "例: 山田 花子", nameKana: "例: ヤマダ ハナコ" }}
                extraField={DATE_OF_BIRTH_FIELD}
                memoPlaceholder="備考・メールアドレスなど"
                renderListToolbar={(persons) => <HeirPersonsCsvButton persons={persons} />}
            />
        </Suspense>
    )
}
