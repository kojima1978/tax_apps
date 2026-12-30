"use client"

import { useState, useEffect } from "react"
import { SectionPanel } from "@/components/ui/SectionPanel"
import { ClipboardList } from "lucide-react"
import { getCaseAuditLogs } from "@/lib/api/cases"
import { AuditLogList } from "@/components/AuditLogList"
import type { Assignee, AuditLogEntry, Referrer } from "@/types/shared"

interface AuditLogSectionProps {
    caseId: number
    assignees: Assignee[]
    referrers: Referrer[]
    /** 変更履歴のタブが選ばれているか（選ばれたときに1度だけ読み込む） */
    isActive?: boolean
    refreshKey?: number
}

export function AuditLogSection({ caseId, assignees, referrers, isActive, refreshKey }: AuditLogSectionProps) {
    const [logs, setLogs] = useState<AuditLogEntry[]>([])
    const [hasLoaded, setHasLoaded] = useState(false)
    const isLoading = !!isActive && !hasLoaded

    useEffect(() => {
        if (!isActive || hasLoaded) return
        let cancelled = false
        getCaseAuditLogs(caseId)
            .then((data) => { if (!cancelled) setLogs(data) })
            .catch(console.error)
            .finally(() => { if (!cancelled) setHasLoaded(true) })
        return () => { cancelled = true }
    }, [isActive, caseId, hasLoaded])

    useEffect(() => {
        if (refreshKey && hasLoaded) {
            getCaseAuditLogs(caseId).then(setLogs).catch(console.error)
        }
    }, [refreshKey, caseId, hasLoaded])

    return (
        <SectionPanel title="変更履歴" icon={ClipboardList} badge={hasLoaded ? `${logs.length}件` : undefined} compact>
            {isLoading ? (
                <div className="text-sm text-muted-foreground py-4 text-center">読み込み中...</div>
            ) : logs.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center">変更履歴はありません</div>
            ) : (
                <AuditLogList logs={logs} assignees={assignees} referrers={referrers} />
            )}
        </SectionPanel>
    )
}
