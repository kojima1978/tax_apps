import { useState } from "react"
import { ArrowLeft, GitMerge, Pencil, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import type { Company, CompanyBranch } from "@/types/shared"
import { NameForm } from "./NameForm"
import { getBranchesFor, getReferralNodeName, type ReferralTreeNode } from "./referral-source-utils"

interface ReferralSourceDetailsProps {
    selected: ReferralTreeNode | null
    branches: CompanyBranch[]
    canMerge: boolean
    isUpdating: boolean
    isCompanyReferrer: (companyId: number) => boolean
    isBranchReferrer: (companyId: number, branchId: number) => boolean
    onBack: () => void
    onSelect: (node: ReferralTreeNode) => void
    onRename: (node: ReferralTreeNode, name: string) => Promise<boolean>
    onDelete: (node: ReferralTreeNode) => void
    onAddBranch: (companyId: number, name: string) => Promise<boolean>
    onToggleReferrer: (node: ReferralTreeNode) => void
    onStartMerge: (company: Company) => void
}

/** 選んだ会社・部門の詳細。名前の変更・削除・部門の追加・選択肢に出すかどうかを、ここでまとめて行う。 */
export function ReferralSourceDetails({
    selected,
    branches,
    canMerge,
    isUpdating,
    isCompanyReferrer,
    isBranchReferrer,
    onBack,
    onSelect,
    onRename,
    onDelete,
    onAddBranch,
    onToggleReferrer,
    onStartMerge,
}: ReferralSourceDetailsProps) {
    const [isRenaming, setIsRenaming] = useState(false)
    const [isAddingBranch, setIsAddingBranch] = useState(false)

    if (!selected) {
        return <p className="hidden rounded-lg border p-6 text-sm text-muted-foreground md:block">会社または部門を選ぶと、ここで名前や設定を直せます。</p>
    }

    const { company } = selected
    const name = getReferralNodeName(selected)
    const companyBranches = getBranchesFor(branches, company.id)
    const isActive = selected.type === "company"
        ? isCompanyReferrer(company.id)
        : isBranchReferrer(company.id, selected.branch.id)

    return (
        <div className="space-y-5 rounded-lg border bg-card p-4 md:p-6">
            <button type="button" onClick={onBack} className="flex min-h-10 items-center gap-1 text-sm font-medium text-primary md:hidden">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />紹介元の一覧へ戻る
            </button>

            <div>
                {selected.type === "branch" && (
                    <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => onSelect({ type: "company", company })}>
                        {company.name}
                    </button>
                )}
                {isRenaming ? (
                    <NameForm
                        label={selected.type === "company" ? "会社名" : "部門名"}
                        initialValue={name}
                        submitLabel="変更"
                        onSubmit={(value) => onRename(selected, value)}
                        onClose={() => setIsRenaming(false)}
                    />
                ) : (
                    <>
                        <h2 className="break-words text-lg font-bold">{name}</h2>
                        <div className="mt-2 flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" className="h-10" onClick={() => setIsRenaming(true)}>
                                <Pencil className="mr-1 h-4 w-4" />名前を変える
                            </Button>
                            {selected.type === "company" && canMerge && (
                                <Button variant="outline" size="sm" className="h-10" onClick={() => onStartMerge(company)}>
                                    <GitMerge className="mr-1 h-4 w-4" />ほかの会社へまとめる
                                </Button>
                            )}
                            <Button variant="ghost" size="sm" className="h-10 text-destructive hover:text-destructive" disabled={isUpdating} onClick={() => onDelete(selected)}>
                                <Trash2 className="mr-1 h-4 w-4" />削除
                            </Button>
                        </div>
                    </>
                )}
            </div>

            <SwitchRow
                label="案件の紹介者の選択肢に出す"
                note={selected.type === "company" ? `「${company.name}」（部門の指定なし）として選べます` : `「${company.name} / ${name}」として選べます`}
                active={isActive}
                disabled={isUpdating}
                onToggle={() => onToggleReferrer(selected)}
            />

            {selected.type === "company" && (
                <section className="space-y-2">
                    <h3 className="text-sm font-semibold">部門</h3>
                    {companyBranches.length > 0 && (
                        <ul className="divide-y border-y">
                            {companyBranches.map(branch => {
                                const node: ReferralTreeNode = { type: "branch", branch, company }
                                return (
                                    <li key={branch.id} className="flex items-center justify-between gap-3 py-1">
                                        <button type="button" className="min-h-10 min-w-0 flex-1 break-words text-left text-sm text-primary underline-offset-2 hover:underline" onClick={() => onSelect(node)}>
                                            {branch.name}
                                        </button>
                                        <ToggleSwitch
                                            label={`${branch.name}を選択肢に出す`}
                                            active={isBranchReferrer(company.id, branch.id)}
                                            disabled={isUpdating}
                                            onToggle={() => onToggleReferrer(node)}
                                        />
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                    {isAddingBranch ? (
                        <NameForm label="部門名" submitLabel="追加" onSubmit={(value) => onAddBranch(company.id, value)} onClose={() => setIsAddingBranch(false)} />
                    ) : (
                        <Button variant="outline" size="sm" className="h-10" onClick={() => setIsAddingBranch(true)}>
                            <Plus className="mr-1 h-4 w-4" />部門を追加
                        </Button>
                    )}
                </section>
            )}
        </div>
    )
}

function SwitchRow({ label, note, ...switchProps }: { label: string; note: string; active: boolean; disabled: boolean; onToggle: () => void }) {
    return (
        <div className="flex items-center justify-between gap-4 border-y py-3">
            <div className="min-w-0">
                <p className="text-sm font-semibold">{label}</p>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">{note}</p>
            </div>
            <ToggleSwitch label={label} {...switchProps} />
        </div>
    )
}

function ToggleSwitch({ label, active, disabled, onToggle }: { label: string; active: boolean; disabled: boolean; onToggle: () => void }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label={label}
            disabled={disabled}
            onClick={onToggle}
            className="flex h-10 shrink-0 items-center gap-2 text-xs disabled:opacity-60"
        >
            <span className="w-14 text-right">{active ? "出す" : "出さない"}</span>
            <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${active ? "bg-primary" : "bg-slate-300"}`}>
                <span className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${active ? "translate-x-6" : "translate-x-1"}`} />
            </span>
        </button>
    )
}
