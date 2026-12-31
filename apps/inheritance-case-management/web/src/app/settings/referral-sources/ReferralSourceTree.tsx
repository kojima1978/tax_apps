import { useMemo, useState } from "react"
import { Building2, ChevronDown, ChevronRight, GitBranch, Plus } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { MasterSearchControl } from "@/components/master-list/MasterSearchControl"
import { cn } from "@/lib/utils"
import type { Company, CompanyBranch } from "@/types/shared"
import { NameForm } from "./NameForm"
import { isSameReferralNode, searchReferralSources, type ReferralTreeNode } from "./referral-source-utils"

const NODE_CLASS = "flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors"
const BADGE_CLASS = "shrink-0 rounded border px-1.5 text-[11px] leading-5 text-muted-foreground"

interface ReferralSourceTreeProps {
    companies: Company[]
    branches: CompanyBranch[]
    selected: ReferralTreeNode | null
    isCompanyReferrer: (companyId: number) => boolean
    isBranchReferrer: (companyId: number, branchId: number) => boolean
    onSelect: (node: ReferralTreeNode) => void
    onAddCompany: (name: string) => Promise<boolean>
}

/** 会社と部門を選ぶ一覧。直す・消す・部門を足すのは、選んだあとの詳細側に置く。 */
export function ReferralSourceTree({
    companies,
    branches,
    selected,
    isCompanyReferrer,
    isBranchReferrer,
    onSelect,
    onAddCompany,
}: ReferralSourceTreeProps) {
    const [query, setQuery] = useState("")
    const [isAdding, setIsAdding] = useState(false)
    const [expanded, setExpanded] = useState<Set<number>>(new Set())
    const rows = useMemo(() => searchReferralSources(companies, branches, query), [companies, branches, query])
    const isSearching = query.trim() !== ""

    const toggleExpand = (companyId: number) => setExpanded(prev => {
        const next = new Set(prev)
        if (!next.delete(companyId)) next.add(companyId)
        return next
    })
    const nodeClass = (node: ReferralTreeNode) =>
        cn(NODE_CLASS, isSameReferralNode(selected, node) ? "bg-primary/10 text-primary" : "hover:bg-muted/50")

    return (
        <div className="space-y-3">
            <MasterSearchControl value={query} placeholder="会社・部門の名前で検索" label="紹介元を検索" onChange={setQuery} />
            {isAdding ? (
                <NameForm label="会社名" submitLabel="追加" onSubmit={onAddCompany} onClose={() => setIsAdding(false)} />
            ) : (
                <Button variant="outline" size="sm" className="h-10 w-full" onClick={() => setIsAdding(true)}>
                    <Plus className="mr-1 h-4 w-4" />会社を追加
                </Button>
            )}

            {rows.length === 0 && (
                <p className="px-2 text-sm text-muted-foreground">
                    {isSearching ? "条件に一致する会社・部門がありません。" : "会社が登録されていません。"}
                </p>
            )}

            <ul className="space-y-0.5 md:max-h-[calc(100vh-280px)] md:overflow-y-auto">
                {rows.map(({ company, branches: companyBranches }) => {
                    const companyNode: ReferralTreeNode = { type: "company", company }
                    const isExpanded = isSearching || expanded.has(company.id)
                    const branchCount = companyBranches.filter(branch => isBranchReferrer(company.id, branch.id)).length
                    return (
                        <li key={company.id}>
                            <div className="flex items-center">
                                {companyBranches.length > 0 ? (
                                    <button
                                        type="button"
                                        className="flex h-10 w-8 shrink-0 items-center justify-center rounded hover:bg-muted"
                                        aria-expanded={isExpanded}
                                        aria-label={`${company.name}の部門を${isExpanded ? "閉じる" : "開く"}`}
                                        disabled={isSearching}
                                        onClick={() => toggleExpand(company.id)}
                                    >
                                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                    </button>
                                ) : <span className="w-8 shrink-0" />}
                                <button
                                    type="button"
                                    className={cn(nodeClass(companyNode), "font-medium")}
                                    aria-current={isSameReferralNode(selected, companyNode) || undefined}
                                    onClick={() => onSelect(companyNode)}
                                >
                                    <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    <span className="min-w-0 flex-1 break-words">{company.name}</span>
                                    {/* 部門の無い会社は選べるのが普通なので、選べないときだけ印を付ける */}
                                    {branchCount > 0 && isCompanyReferrer(company.id) && <span className={BADGE_CLASS}>会社</span>}
                                    {branchCount === 0 && !isCompanyReferrer(company.id) && <span className={BADGE_CLASS}>選択肢に出さない</span>}
                                    {branchCount > 0 && <span className={BADGE_CLASS}>{branchCount}部門</span>}
                                </button>
                            </div>
                            {isExpanded && companyBranches.length > 0 && (
                                <ul className="ml-4 border-l pl-3">
                                    {companyBranches.map(branch => {
                                        const node: ReferralTreeNode = { type: "branch", branch, company }
                                        return (
                                            <li key={branch.id} className="flex">
                                                <button
                                                    type="button"
                                                    className={nodeClass(node)}
                                                    aria-current={isSameReferralNode(selected, node) || undefined}
                                                    onClick={() => onSelect(node)}
                                                >
                                                    <GitBranch className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                    <span className="min-w-0 flex-1 break-words">{branch.name}</span>
                                                    {!isBranchReferrer(company.id, branch.id) && <span className={BADGE_CLASS}>選択肢に出さない</span>}
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}
