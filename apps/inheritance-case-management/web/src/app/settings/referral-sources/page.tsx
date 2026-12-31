"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { MasterReturnLink } from "@/components/master-list/MasterReturnLink"
import { MasterLoadError } from "@/components/master-list/MasterLoadError"
import { parseError } from "@/hooks/use-error-handler"
import { useToast } from "@/components/ui/Toast"
import type { Company, CompanyBranch, MergeResult, Referrer } from "@/types/shared"
import { createCompany, deleteCompany, getCompanies, mergeCompanies, updateCompany } from "@/lib/api/companies"
import { createCompanyBranch, deleteCompanyBranch, getCompanyBranches, updateCompanyBranch } from "@/lib/api/company-branches"
import { createReferrer, deleteReferrer, getReferrers } from "@/lib/api/referrers"
import { CompanyMergeModal } from "./CompanyMergeModal"
import { ReferralSourceDetails } from "./ReferralSourceDetails"
import { ReferralSourceTree } from "./ReferralSourceTree"
import {
    findReferrer,
    getBranchesFor,
    getReferralNodeName,
    resolveReferralNode,
    type ReferralTreeNode,
} from "./referral-source-utils"

function ReferralSourcesContent() {
    const toast = useToast()
    const searchParams = useSearchParams()
    const returnTo = searchParams.get("returnTo")

    const [companies, setCompanies] = useState<Company[]>([])
    const [branches, setBranches] = useState<CompanyBranch[]>([])
    const [referrers, setReferrers] = useState<Referrer[]>([])
    const [loading, setLoading] = useState(true)
    // トーストは消えるので、読めなかったことは帯で残す（空の一覧と区別が付かなくなる）。
    const [loadError, setLoadError] = useState<string | null>(null)

    const [selectedNode, setSelected] = useState<ReferralTreeNode | null>(null)
    // 読み直したあとの内容で引き直す（改名・削除が詳細に残らないように）
    const selected = useMemo(
        () => resolveReferralNode(selectedNode, companies, branches),
        [selectedNode, companies, branches],
    )
    const [isUpdating, setIsUpdating] = useState(false)

    const [mergeSource, setMergeSource] = useState<Company | null>(null)
    const [mergeTargetId, setMergeTargetId] = useState<number | null>(null)
    const [merging, setMerging] = useState(false)
    const [mergeResult, setMergeResult] = useState<MergeResult | null>(null)

    const reload = useCallback(async () => {
        try {
            const [companyData, branchData, referrerData] = await Promise.all([getCompanies(), getCompanyBranches(), getReferrers()])
            setCompanies(companyData.filter(company => company.active).sort((a, b) => a.name.localeCompare(b.name)))
            setBranches(branchData.filter(branch => branch.active))
            setReferrers(referrerData.filter(referrer => referrer.active))
            setLoadError(null)
        } catch (e) {
            const info = parseError(e)
            setLoadError(info.status ? `${info.message}（HTTP ${info.status}）` : info.message)
            toast.error("データの取得に失敗しました")
        } finally {
            setLoading(false)
        }
    }, [toast])

    useEffect(() => { reload() }, [reload])

    const isCompanyReferrer = (companyId: number) => !!findReferrer(referrers, companyId, null)
    const isBranchReferrer = (companyId: number, branchId: number) => !!findReferrer(referrers, companyId, branchId)

    const handleAddCompany = async (name: string) => {
        try {
            const created = await createCompany({ name })
            await createReferrer({ companyId: created.id, branchId: null })
            await reload()
            setSelected({ type: "company", company: created })
            toast.success(`${name} を追加しました`)
            return true
        } catch {
            toast.error("会社の追加に失敗しました")
            return false
        }
    }

    const handleAddBranch = async (companyId: number, name: string) => {
        try {
            const created = await createCompanyBranch({ companyId, name })
            await createReferrer({ companyId, branchId: created.id })
            await reload()
            toast.success(`${name} を追加しました`)
            return true
        } catch {
            toast.error("部門の追加に失敗しました")
            return false
        }
    }

    const handleToggleReferrer = async (node: ReferralTreeNode) => {
        const branchId = node.type === "branch" ? node.branch.id : null
        const existing = findReferrer(referrers, node.company.id, branchId)
        const label = getReferralNodeName(node)
        setIsUpdating(true)
        try {
            if (existing) await deleteReferrer(existing.id)
            else await createReferrer({ companyId: node.company.id, branchId })
            toast.success(existing ? `${label} を選択肢から外しました` : `${label} を選択肢に出しました`)
            await reload()
        } catch {
            toast.error("選択肢の更新に失敗しました")
        } finally {
            setIsUpdating(false)
        }
    }

    const handleRename = async (node: ReferralTreeNode, name: string) => {
        try {
            if (node.type === "company") await updateCompany(node.company.id, { name })
            else await updateCompanyBranch(node.branch.id, { companyId: node.company.id, name })
            await reload()
            toast.success("名前を変えました")
            return true
        } catch {
            toast.error("名前の変更に失敗しました")
            return false
        }
    }

    const handleDelete = async (node: ReferralTreeNode) => {
        const label = getReferralNodeName(node)
        const scope = node.type === "company" ? "この会社の部門も削除され、" : ""
        if (!confirm(`「${label}」を削除しますか？\n${scope}案件の紹介者として選べなくなります。`)) return

        setIsUpdating(true)
        try {
            if (node.type === "company") {
                const companyReferrers = referrers.filter(referrer => referrer.companyId === node.company.id)
                for (const referrer of companyReferrers) await deleteReferrer(referrer.id)
                for (const branch of getBranchesFor(branches, node.company.id)) await deleteCompanyBranch(branch.id)
                await deleteCompany(node.company.id)
            } else {
                const branchReferrer = findReferrer(referrers, node.company.id, node.branch.id)
                if (branchReferrer) await deleteReferrer(branchReferrer.id)
                await deleteCompanyBranch(node.branch.id)
            }
            toast.success(`${label} を削除しました`)
        } catch {
            toast.error("削除に失敗しました。案件で使用中の可能性があります。")
        } finally {
            // 途中で失敗しても、済んだところまでを画面に出す
            await reload()
            setIsUpdating(false)
        }
    }

    const handleMerge = async () => {
        if (!mergeSource || !mergeTargetId) return
        setMerging(true)
        try {
            const result = await mergeCompanies(mergeSource.id, mergeTargetId)
            setMergeResult(result)
            setSelected(null)
            await reload()
        } catch {
            toast.error("会社をまとめられませんでした")
            setMergeSource(null)
        } finally {
            setMerging(false)
        }
    }

    const closeMergeModal = () => {
        setMergeSource(null)
        setMergeTargetId(null)
        setMergeResult(null)
    }

    if (loading) {
        return <div className="container mx-auto py-10 max-w-4xl px-4"><p className="text-muted-foreground">読み込み中...</p></div>
    }

    return (
        <div className="container mx-auto py-10 max-w-4xl px-4">
            <MasterReturnLink returnTo={returnTo} />

            <h1 className="mb-5 text-xl font-bold">紹介元</h1>

            {loadError && (
                <div className="mb-6">
                    <MasterLoadError label="紹介元" message={loadError} onReload={reload} />
                </div>
            )}

            {/* 狭い画面では、選ぶと一覧に代えて詳細を出す（下に並べると選んだことが分からない） */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-[320px_1fr] md:items-start">
                <div className={selected ? "hidden md:block" : ""}>
                    <ReferralSourceTree
                        companies={companies}
                        branches={branches}
                        selected={selected}
                        isCompanyReferrer={isCompanyReferrer}
                        isBranchReferrer={isBranchReferrer}
                        onSelect={setSelected}
                        onAddCompany={handleAddCompany}
                    />
                </div>

                <ReferralSourceDetails
                    key={selected ? `${selected.type}-${selected.type === "branch" ? selected.branch.id : selected.company.id}` : "none"}
                    selected={selected}
                    branches={branches}
                    canMerge={companies.length >= 2}
                    isUpdating={isUpdating}
                    isCompanyReferrer={isCompanyReferrer}
                    isBranchReferrer={isBranchReferrer}
                    onBack={() => setSelected(null)}
                    onSelect={setSelected}
                    onRename={handleRename}
                    onDelete={handleDelete}
                    onAddBranch={handleAddBranch}
                    onToggleReferrer={handleToggleReferrer}
                    onStartMerge={(company) => {
                        setMergeSource(company)
                        setMergeTargetId(null)
                        setMergeResult(null)
                    }}
                />
            </div>

            <CompanyMergeModal
                companies={companies}
                mergeSource={mergeSource}
                mergeTargetId={mergeTargetId}
                merging={merging}
                mergeResult={mergeResult}
                onTargetChange={setMergeTargetId}
                onMerge={handleMerge}
                onClose={closeMergeModal}
            />
        </div>
    )
}

export default function ReferralSourcesPage() {
    return (
        <Suspense fallback={<div className="container mx-auto py-10 px-4"><p className="text-muted-foreground">読み込み中...</p></div>}>
            <ReferralSourcesContent />
        </Suspense>
    )
}
