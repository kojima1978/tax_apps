import { ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { MasterSearchControl } from "@/components/master-list/MasterSearchControl"
import { SelectField } from "@/components/ui/SelectField"
import type { Department } from "@/types/shared"

interface StaffToolbarProps {
    searchQuery: string
    onSearchChange: (value: string) => void
    /** 検索・部署の絞り込み中は該当する部署が必ず開くので、開閉のボタンを出さない。 */
    canToggleAll: boolean
    activeDepts: Department[]
    filterDept: string
    showInactive: boolean
    allExpanded: boolean
    onFilterDeptChange: (value: string) => void
    onToggleShowInactive: () => void
    onToggleExpandAll: () => void
}

export function StaffToolbar({
    searchQuery,
    onSearchChange,
    canToggleAll,
    activeDepts,
    filterDept,
    showInactive,
    allExpanded,
    onFilterDeptChange,
    onToggleShowInactive,
    onToggleExpandAll,
}: StaffToolbarProps) {
    return (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <MasterSearchControl
                value={searchQuery}
                placeholder="氏名・フリガナ・社員IDで検索"
                label="担当者を検索"
                onChange={onSearchChange}
            />
            <SelectField
                value={filterDept}
                onChange={e => onFilterDeptChange(e.target.value)}
                aria-label="部署で絞り込む"
                wrapperClassName="w-48"
                className="h-10 text-sm"
            >
                <option value="">すべての部署</option>
                {activeDepts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                <option value="none">部署なし</option>
            </SelectField>

            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={showInactive} onChange={onToggleShowInactive} className="h-4 w-4" />
                退職者も表示
            </label>

            {canToggleAll && (
                <Button variant="outline" size="sm" className="ml-auto h-10" onClick={onToggleExpandAll}>
                    <ChevronsUpDown className="h-3.5 w-3.5 mr-1" />
                    {allExpanded ? "すべて閉じる" : "すべて開く"}
                </Button>
            )}
        </div>
    )
}
