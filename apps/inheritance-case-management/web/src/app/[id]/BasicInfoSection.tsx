import type { ReactNode } from "react"
import { Label } from "@/components/ui/Label"
import { Input } from "@/components/ui/Input"
import { SelectField } from "@/components/ui/SelectField"
import { SectionPanel } from "@/components/ui/SectionPanel"
import { StaffSelect } from "@/components/ui/StaffSelect"
import Link from "next/link"
import { User } from "lucide-react"
import { toWareki } from "@/lib/analytics-utils"
import type { InheritanceCase, Assignee, Referrer } from "@/types/shared"
import {
    MAX_SUMMARY_LENGTH,
} from "@/types/constants"
import { inputFiscalYearOptions } from "@/lib/fiscal-year-options"
import { ReferrerToggleSelect } from "./ReferrerToggleSelect"

interface BasicInfoSectionProps {
    formData: InheritanceCase
    assignees: Assignee[]
    referrers: Referrer[]
    returnToPath: string
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    onMasterEditNavigate?: () => void
    /** 氏名のすぐ下に出す知らせ（新規登録の重複チェック） */
    nameNotice?: ReactNode
}

export function BasicInfoSection({
    formData, assignees, referrers, returnToPath, handleChange, setFormData, onMasterEditNavigate, nameNotice
}: BasicInfoSectionProps) {
    return (
        <SectionPanel title="基本情報" icon={User} compact>
            <div className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label htmlFor="deceasedName" className="text-xs">被相続人氏名 <span className="text-gray-500">*</span></Label>
                    <Input id="deceasedName" name="deceasedName" value={formData.deceasedName} onChange={handleChange} placeholder="例：山田 太郎" className="max-w-md" />
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor="deceasedNameKana" className="text-xs">被相続人フリガナ</Label>
                    <Input id="deceasedNameKana" name="deceasedNameKana" value={formData.deceasedNameKana || ""} onChange={handleChange} placeholder="例：ヤマダ タロウ" className="max-w-md" />
                </div>

                {nameNotice && <div className="sm:col-span-2">{nameNotice}</div>}

                <div className="space-y-1.5">
                    <Label htmlFor="fiscalYear" className="text-xs">年度（{toWareki(new Date(formData.fiscalYear, 0, 1))}度）</Label>
                    <SelectField id="fiscalYear" name="fiscalYear" wrapperClassName="w-40" value={formData.fiscalYear} onChange={handleChange}>
                        {inputFiscalYearOptions(new Date().getFullYear(), formData.fiscalYear).map(year => (
                            <option key={year} value={year}>{year}年度</option>
                        ))}
                    </SelectField>
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor="dateOfDeath" className="text-xs">相続開始日{formData.dateOfDeath ? `（${toWareki(formData.dateOfDeath)}）` : ""} <span className="text-gray-500">*</span></Label>
                    <Input id="dateOfDeath" name="dateOfDeath" type="date" className="w-44" value={formData.dateOfDeath} onChange={handleChange} />
                </div>

                <div className="space-y-1.5">
                    <Label htmlFor="summary" className="text-xs">特記事項（{MAX_SUMMARY_LENGTH}文字まで）</Label>
                    <div className="relative">
                        <Input
                            id="summary"
                            name="summary"
                            value={formData.summary || ""}
                            onChange={handleChange}
                            placeholder={`特記事項を入力（${MAX_SUMMARY_LENGTH}文字以内）`}
                            maxLength={MAX_SUMMARY_LENGTH}
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                            {(formData.summary || "").length}/{MAX_SUMMARY_LENGTH}
                        </span>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <div className="mb-0 flex h-5.5 items-center justify-between">
                        <Label htmlFor="assigneeId" className="text-xs">担当者</Label>
                        <Link href={`/settings/staff?returnTo=${encodeURIComponent(returnToPath)}`} onClick={onMasterEditNavigate} className="inline-flex min-h-9 items-center text-[11px] text-muted-foreground hover:underline hover:text-primary">
                            担当者を追加・編集
                        </Link>
                    </div>
                    <StaffSelect
                        id="assigneeId"
                        label="担当者"
                        value={formData.assigneeId == null ? "" : String(formData.assigneeId)}
                        assignees={assignees}
                        placeholder="担当者を選択"
                        quick
                        onChange={(value) => setFormData(prev => ({ ...prev, assigneeId: value ? Number(value) : null }))}
                    />
                </div>

                <ReferrerToggleSelect
                    formData={formData}
                    assignees={assignees}
                    referrers={referrers}
                    returnToPath={returnToPath}
                    setFormData={setFormData}
                    onMasterEditNavigate={onMasterEditNavigate}
                />
            </div>
        </SectionPanel>
    )
}
