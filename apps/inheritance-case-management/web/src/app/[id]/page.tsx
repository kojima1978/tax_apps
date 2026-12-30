"use client"

import { useEffect, useState, use, Suspense } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import type { InheritanceCase } from "@/types/shared"
import { EditCaseForm } from "./edit-case-form"
import { getCase, deleteCase } from "@/lib/api/cases"
import { CASES_QUERY_KEY } from "@/hooks/use-cases"
import { useToast } from "@/components/ui/Toast"

export default function InheritanceCaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params)
    const router = useRouter()
    const queryClient = useQueryClient()
    const toast = useToast()
    const [caseItem, setCaseItem] = useState<InheritanceCase | undefined>(undefined)
    const [isLoading, setIsLoading] = useState(true)
    const [isDeleting, setIsDeleting] = useState(false)
    const [loadError, setLoadError] = useState<string | null>(null)

    useEffect(() => {
        const load = async () => {
            setLoadError(null)
            try {
                const item = await getCase(Number(id))
                if (item) {
                    setCaseItem(item)
                } else {
                    setCaseItem(undefined)
                }
            } catch (e) {
                const message = e instanceof Error ? e.message : "案件詳細の取得に失敗しました"
                setLoadError(message)
                setCaseItem(undefined)
            } finally {
                setIsLoading(false)
            }
        }
        load()
    }, [id])

    const handleDelete = async () => {
        if (!confirm(`「${caseItem?.deceasedName}」の案件を削除してもよろしいですか？\n削除した案件は、設定の「削除した案件」から元に戻せます。`)) {
            return
        }

        setIsDeleting(true)
        try {
            await deleteCase(Number(id))
            queryClient.removeQueries({ queryKey: CASES_QUERY_KEY })
            toast.success("案件を削除しました")
            router.replace("/")
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e)
            toast.error("削除に失敗しました: " + message)
        } finally {
            setIsDeleting(false)
        }
    }

    if (isLoading || (caseItem && String(caseItem.id) !== id)) {
        return <div className="p-10 text-center">読み込み中...</div>
    }

    if (!caseItem) {
        return <div className="container mx-auto py-10">{loadError || "案件が見つかりません。"}</div>
    }

    return (
        <div className="case-workspace container mx-auto max-w-7xl px-2.5 py-3 lg:px-3">
            <div className="rounded-lg border bg-card p-3 text-card-foreground shadow-sm lg:p-3.5">
                <Suspense fallback={<div>Loading...</div>}>
                    <EditCaseForm key={caseItem.id} initialData={caseItem} onDelete={handleDelete} isDeleting={isDeleting} />
                </Suspense>
            </div>
        </div>
    )
}
