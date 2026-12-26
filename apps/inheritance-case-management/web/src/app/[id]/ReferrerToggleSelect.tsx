import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Label } from "@/components/ui/Label"
import { SearchableSelect } from "@/components/ui/SearchableSelect"
import { StaffSelect } from "@/components/ui/StaffSelect"
import { buildSearchableOptionGroups } from "@/lib/searchable-options"
import type { InheritanceCase, Assignee, Referrer } from "@/types/shared"
import { REFERRER_MODE_OPTIONS } from "@/types/constants"

type ReferrerMode = "none" | "internal" | "external"

interface ReferrerToggleSelectProps {
    formData: InheritanceCase
    assignees: Assignee[]
    referrers: Referrer[]
    returnToPath: string
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    onMasterEditNavigate?: () => void
}

export function ReferrerToggleSelect({
    formData, assignees, referrers, returnToPath, setFormData, onMasterEditNavigate
}: ReferrerToggleSelectProps) {
    const initialMode: ReferrerMode = formData.referrerId ? "external"
        : formData.internalReferrerId ? "internal" : "none"
    const [mode, setMode] = useState<ReferrerMode>(initialMode)

    // 退職・廃止は候補から外すが、いま選ばれているものは外さない（選択が黙って消えないため。社内は StaffSelect の中で同じ扱い）
    const internalId = formData.internalReferrerId ?? null
    const externalId = formData.referrerId ?? null

    const externalGroups = useMemo(() => buildSearchableOptionGroups(
        referrers.filter(r => r.active !== false || r.id === externalId),
        {
            group: (r) => r.company.name,
            // 支店名だけでは閉じているときに会社が分からないので、会社名込みで出す
            option: (r) => ({
                value: String(r.id),
                label: r.branch?.name ? `${r.company.name} / ${r.branch.name}` : r.company.name,
                mark: r.active === false ? '廃止' : undefined,
            }),
        },
    ), [referrers, externalId])

    const lastSelected = useRef<{ internal: number | null; external: number | null }>({ internal: null, external: null })
    const handleModeSwitch = (newMode: ReferrerMode) => {
        if (newMode === mode) return
        // 押し間違えて戻したときに選び直さなくて済むよう、切り替える前の選択を覚えておく
        if (mode === "internal") lastSelected.current.internal = internalId
        if (mode === "external") lastSelected.current.external = externalId
        setMode(newMode)
        setFormData(prev => ({
            ...prev,
            internalReferrerId: newMode === "internal" ? lastSelected.current.internal : null,
            referrerId: newMode === "external" ? lastSelected.current.external : null,
        }))
    }

    return (
        <div className="space-y-1.5">
            <div className="flex items-center gap-2">
                <Label className="shrink-0 text-xs">紹介者</Label>
                <div className="inline-flex gap-px bg-muted rounded p-px">
                    {REFERRER_MODE_OPTIONS.map(({ value: m, label }) => (
                        <button
                            key={m}
                            type="button"
                            aria-pressed={mode === m}
                            onClick={() => handleModeSwitch(m)}
                            className={`min-h-9 px-3 text-[11px] leading-tight font-medium rounded-sm transition-colors cursor-pointer ${mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/50"}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {mode === "internal" ? (
                // 担当者の登録画面へのリンクは、すぐ上の担当者欄にある
                <StaffSelect
                    id="internalReferrerId"
                    label="社内紹介者"
                    value={internalId == null ? "" : String(internalId)}
                    assignees={assignees}
                    placeholder="社内紹介者を選択"
                    onChange={(value) => setFormData(prev => ({ ...prev, internalReferrerId: value ? Number(value) : null }))}
                />
            ) : mode === "external" ? (
                <>
                    <SearchableSelect
                        id="referrerId"
                        ariaLabel="社外紹介者"
                        value={externalId == null ? "" : String(externalId)}
                        groups={externalGroups}
                        placeholder="社外紹介者を選択"
                        searchPlaceholder="会社名・支店名で検索"
                        onChange={(value) => setFormData(prev => ({ ...prev, referrerId: value ? Number(value) : null }))}
                    />
                    <div className="text-right text-[11px]">
                        <Link href={`/settings/referral-sources?returnTo=${encodeURIComponent(returnToPath)}`} onClick={onMasterEditNavigate} className="inline-flex min-h-9 items-center text-muted-foreground hover:underline hover:text-primary">
                            紹介元を追加・編集
                        </Link>
                    </div>
                </>
            ) : null}
        </div>
    )
}
