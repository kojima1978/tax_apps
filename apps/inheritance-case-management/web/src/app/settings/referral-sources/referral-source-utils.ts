import type { Company, CompanyBranch, Referrer } from "@/types/shared"
import { normalizePersonSearchText } from "@/lib/person-search"

export type ReferralTreeNode =
    | { type: "company"; company: Company }
    | { type: "branch"; branch: CompanyBranch; company: Company }

export function getBranchesFor(branches: CompanyBranch[], companyId: number) {
    return branches
        .filter(branch => branch.companyId === companyId)
        .sort((a, b) => a.name.localeCompare(b.name))
}

export function findReferrer(referrers: Referrer[], companyId: number, branchId: number | null) {
    return referrers.find(referrer =>
        referrer.companyId === companyId && (branchId ? referrer.branchId === branchId : !referrer.branchId)
    )
}

export function isSameReferralNode(a: ReferralTreeNode | null, b: ReferralTreeNode | null) {
    if (!a || !b || a.type !== b.type) return false
    if (a.type === "company" && b.type === "company") return a.company.id === b.company.id
    if (a.type === "branch" && b.type === "branch") return a.branch.id === b.branch.id
    return false
}

export function getReferralNodeName(node: ReferralTreeNode) {
    return node.type === "company" ? node.company.name : node.branch.name
}

/** 選んだ会社・部門を、読み直したあとの内容で引き直す（改名が見出しに残らないように）。消えていれば null。 */
export function resolveReferralNode(
    node: ReferralTreeNode | null,
    companies: Company[],
    branches: CompanyBranch[],
): ReferralTreeNode | null {
    if (!node) return null
    const company = companies.find(item => item.id === node.company.id)
    if (!company) return null
    if (node.type === "company") return { type: "company", company }
    const branch = branches.find(item => item.id === node.branch.id)
    return branch ? { type: "branch", company, branch } : null
}

/** 会社名・部門名で絞る。会社名が当たればその部門を全部、部門名だけが当たればその部門だけ残す。 */
export function searchReferralSources(companies: Company[], branches: CompanyBranch[], query: string) {
    const normalizedQuery = normalizePersonSearchText(query)
    const matches = (name: string) => normalizePersonSearchText(name).includes(normalizedQuery)
    return companies.flatMap(company => {
        const companyBranches = getBranchesFor(branches, company.id)
        if (!normalizedQuery || matches(company.name)) return [{ company, branches: companyBranches }]
        const matched = companyBranches.filter(branch => matches(branch.name))
        return matched.length > 0 ? [{ company, branches: matched }] : []
    })
}
