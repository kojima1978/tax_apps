import { describe, expect, it } from "vitest"
import type { Company, CompanyBranch } from "@/types/shared"
import { resolveReferralNode, searchReferralSources } from "./referral-source-utils"

const companies: Company[] = [
    { id: 1, name: "見本銀行", active: true },
    { id: 2, name: "サンプル不動産", active: true },
]
const branches = [
    { id: 10, companyId: 1, name: "東支店", active: true },
    { id: 11, companyId: 1, name: "西支店", active: true },
    { id: 20, companyId: 2, name: "東営業所", active: true },
] as CompanyBranch[]

describe("searchReferralSources", () => {
    const names = (query: string) =>
        searchReferralSources(companies, branches, query).map(row => [row.company.name, ...row.branches.map(b => b.name)])

    it("空なら全部", () => {
        expect(names(" ")).toHaveLength(2)
    })

    it("会社名が当たれば部門は全部残す", () => {
        expect(names("見本")).toEqual([["見本銀行", expect.any(String), expect.any(String)]])
    })

    it("部門名だけが当たればその部門だけ残す", () => {
        expect(names("東")).toEqual([["見本銀行", "東支店"], ["サンプル不動産", "東営業所"]])
        expect(names("無い名前")).toEqual([])
    })
})

describe("resolveReferralNode", () => {
    it("改名したあとの名前で引き直す", () => {
        const renamed = [{ ...companies[0], name: "新見本銀行" }, companies[1]]
        expect(resolveReferralNode({ type: "branch", company: companies[0], branch: branches[0] }, renamed, branches)?.company.name).toBe("新見本銀行")
    })

    it("消えた会社・部門は選択を外す", () => {
        expect(resolveReferralNode({ type: "company", company: companies[0] }, [companies[1]], branches)).toBeNull()
        expect(resolveReferralNode({ type: "branch", company: companies[0], branch: branches[0] }, companies, [])).toBeNull()
        expect(resolveReferralNode(null, companies, branches)).toBeNull()
    })
})
