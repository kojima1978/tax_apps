"use client"

import { EditCaseForm } from "../[id]/edit-case-form"
import { Suspense } from "react"
import type { InheritanceCase } from "@/types/shared"
import { DEFAULT_PROGRESS_STEPS } from "@/lib/progress-utils"

const emptyCase: InheritanceCase = {
    id: 0,
    deceasedName: "",
    deceasedNameKana: "",
    // 既定値を入れない。今日の日付を入れておくと、直し忘れたまま申告期限が決まってしまう
    dateOfDeath: "",
    status: "見積前",
    taxAmount: 0,
    assigneeId: null,
    feeAmount: 0,
    fiscalYear: new Date().getFullYear(),
    internalReferrerId: null,
    referrerId: null,
    estimateAmount: 0,
    referralFeeAmount: 0,
    estimateReferralFeeAmount: 0,
    isReferralFeeManual: false,
    isEstimateReferralFeeManual: false,
    propertyValue: 0,
    progress: DEFAULT_PROGRESS_STEPS.map((step, i) => ({
        id: 0, stepId: step.id, name: step.name, sortOrder: i, date: null,
    })),
    heirs: [],
    relatedParties: [],
    expenses: [],
    specialAdditions: [],
}

export default function NewCasePage() {
    return (
        <div className="case-workspace container mx-auto max-w-7xl px-2.5 py-3 lg:px-3">
            <div className="rounded-lg border bg-card p-3 text-card-foreground shadow-sm lg:p-3.5">
                <Suspense fallback={<div>Loading...</div>}>
                    <EditCaseForm initialData={emptyCase} isCreateMode={true} />
                </Suspense>
            </div>
        </div>
    )
}
