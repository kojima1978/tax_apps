"use client"

import { getDeadlineDate, getDeadlineStatus } from "@/lib/deadline-utils"
import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { flushSync } from "react-dom"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/Button"
import { StickyActionBar } from "@/components/ui/StickyActionBar"
import type { InheritanceCase } from "@/types/shared"
import { createCase, updateCase, getCaseDuplicates, getCaseSchedule } from "@/lib/api/cases"
import type { CaseDuplicateResult } from "@/lib/case-duplicates"
import { CaseDuplicateCheck, CaseDuplicateCandidates } from "./CaseDuplicateCheck"
import { toProgressSteps, toProgressItems, toExpenses, toExpenseItems, toAdministrativeFees, toAdministrativeFeeItems } from "@/lib/case-converters"
import { CASES_QUERY_KEY } from "@/hooks/use-cases"
import { useToast } from "@/components/ui/Toast"
import { Modal } from "@/components/ui/Modal"
import { ProgressEditor, schedulePlanQueryKey } from "./ProgressEditor"
import { ExpenseEditor } from "./ExpenseEditor"
import { AdministrativeFeeEditor } from "./AdministrativeFeeEditor"
import { HeirListEditor } from "./HeirListEditor"
import { RelatedPartyListEditor } from "./RelatedPartyListEditor"
import { BasicInfoSection } from "./BasicInfoSection"
import { FinancialSection } from "./FinancialSection"
import { SectionPanel } from "@/components/ui/SectionPanel"
import { DocumentExportModal } from "./DocumentExportModal"
import { InterviewPrintModal } from "@/components/print/InterviewPrintModal"
import { EMPTY_INTERVIEW_DATA, type InterviewSheetData } from "@/components/print/InterviewSheet"
import { useInterviewSheetPrint } from "@/components/print/use-interview-sheet-print"
import { useLinkLeaveGuard } from "@/hooks/use-link-leave-guard"
import { ScheduleSection, type ScheduleSectionHandle } from "./ScheduleSection"
import type { ScheduleDraft } from "@/lib/schedule-plan"
import { AuditLogSection } from "./AuditLogSection"
import { ListChecks, Receipt, Users, Briefcase, StickyNote, FileText, Printer, ScrollText, Trash2 } from "lucide-react"
import { isConflictError, CONFLICT_MESSAGE } from "@/lib/error-utils"
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes"
import {
    calculateEstimateNetRevenue,
    calculateNetRevenue,
    getCaseApiPayload,
    getCaseReturnPath,
    getNeedsConfirmedFee,
    hasInvalidExpense,
    hasInvalidSpecialAddition,
    parseCaseFieldValue,
} from "./edit-case-form-utils"
import { useEditCaseMasters } from "./use-edit-case-masters"
import {
    consumeCaseFormDraft,
    discardCaseFormDraft,
    getCaseFormDraftKey,
    saveCaseFormDraft,
} from "./case-form-draft"
import { CaseDetailHeader } from "./CaseDetailHeader"
import { CaseFavoriteButton, CaseWorkspaceSummary } from "./CaseWorkspaceSummary"
import { CaseBrowseNavigation } from "./CaseBrowseNavigation"
import { getCaseListReturnHref, readCaseListNavigation, saveCaseListNavigation } from "@/lib/case-list-navigation"
import { getChangedCaseSections, type MissingCaseInput } from "./case-workspace-utils"
import {
    buildCaseDetailTabUrl,
    CASE_DETAIL_TAB_PARAM,
    CASE_SECTION_ANCHORS,
    getAvailableCaseDetailTabs,
    getTabForSectionAnchor,
    getTabForSectionKey,
    resolveCaseDetailTab,
    type CaseDetailTabId,
} from "./case-detail-tabs"
import { CaseTabNavigation, getCaseTabButtonId, getCaseTabPanelId } from "./CaseTabNavigation"

const EXPORT_DOCUMENTS = [
    { type: "estimate", label: "見積", name: "見積書を出力" },
    { type: "invoice", label: "請求", name: "請求書を出力" },
    { type: "invoice-request", label: "依頼", name: "請求書発行依頼票を出力" },
] as const

interface EditCaseFormProps {
    initialData: InheritanceCase
    isCreateMode?: boolean
    onDelete?: () => void
    isDeleting?: boolean
}

export function EditCaseForm({ initialData, isCreateMode = false, onDelete, isDeleting = false }: EditCaseFormProps) {
    const router = useRouter()
    const queryClient = useQueryClient()
    const toast = useToast()
    const searchParams = useSearchParams()
    const draftKey = getCaseFormDraftKey(initialData, isCreateMode)
    const [formData, setFormData] = useState<InheritanceCase>(() =>
        consumeCaseFormDraft(draftKey, initialData, isCreateMode) ?? initialData
    )
    const { isDirty: isCaseDirty, resetBaseline, baselineData } = useUnsavedChanges(formData, initialData)
    // 工程表は別の表に残すが、保存ボタンと離れるときの確認は案件と1つにまとめる
    const scheduleRef = useRef<ScheduleSectionHandle>(null)
    const [isScheduleDirty, setIsScheduleDirty] = useState(false)
    const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null)
    const isDirty = isCaseDirty || isScheduleDirty
    const saveButton = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        const saveShortcut = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && !document.querySelector('[aria-modal="true"]')) {
                event.preventDefault()
                saveButton.current?.click()
            }
        }
        window.addEventListener("keydown", saveShortcut)
        return () => window.removeEventListener("keydown", saveShortcut)
    }, [])
    const changedSections = useMemo(() => getChangedCaseSections(formData, baselineData), [formData, baselineData])
    const tabs = useMemo(() => getAvailableCaseDetailTabs(isCreateMode), [isCreateMode])
    // タブは URL に入れる（再読込・貼り付け・戻る／進むで同じタブが開く）。
    // 切り替えるのは表示だけで、フォームの状態は1つのまま ── 隠れているタブの入力も保存・検証される。
    // 旧リンク（#case-progress など）はその区分を含むタブで開く。最初の描画で決めるので、
    // 開いてから切り替わるちらつきが無い（スクロールは下の useEffect）
    const [activeTab, setActiveTab] = useState<CaseDetailTabId>(() => {
        const anchorTab = typeof window === "undefined" ? null : getTabForSectionAnchor(window.location.hash)
        if (anchorTab && tabs.some(tab => tab.id === anchorTab)) return anchorTab
        return resolveCaseDetailTab(searchParams.get(CASE_DETAIL_TAB_PARAM), tabs)
    })
    const selectTab = useCallback((next: CaseDetailTabId, options?: { replaceHistory?: boolean }) => {
        setActiveTab(next)
        if (typeof window === "undefined") return
        const url = buildCaseDetailTabUrl(window.location.pathname, next)
        if (options?.replaceHistory) window.history.replaceState(null, "", url)
        else window.history.pushState(null, "", url)
    }, [])

    useEffect(() => {
        const syncFromUrl = () => {
            const param = new URLSearchParams(window.location.search).get(CASE_DETAIL_TAB_PARAM)
            setActiveTab(resolveCaseDetailTab(param, tabs))
        }
        window.addEventListener("popstate", syncFromUrl)
        return () => window.removeEventListener("popstate", syncFromUrl)
    }, [tabs])

    // 旧リンクで開いたときは、そのまま区分の位置までスクロールする
    useEffect(() => {
        const anchorTab = getTabForSectionAnchor(window.location.hash)
        if (!anchorTab || !tabs.some(tab => tab.id === anchorTab)) return
        document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const [showLeaveModal, setShowLeaveModal] = useState(false)
    const [pendingNavigation, setPendingNavigation] = useState<string | null>(null)
    const [showOtherActions, setShowOtherActions] = useState(false)
    const [exportDocType, setExportDocType] = useState<(typeof EXPORT_DOCUMENTS)[number]["type"] | null>(null)
    const {
        assignees,
        referrers,
        heirPersons,
        relatedPartyPersons,
        setHeirPersons,
        setRelatedPartyPersons,
    } = useEditCaseMasters()

    useEffect(() => {
        const saved = searchParams.get("saved")
        if (saved === "assignees" || saved === "referrers") {
            toast.success(saved === "assignees" ? "担当者設定を保存しました" : "紹介者設定を保存しました")
            router.replace(getCaseReturnPath(formData, isCreateMode, activeTab))
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams])

    // 初回面談シートは画面の入力のまま刷る（紙は控えではないので保存を求めない）
    const { print: printInterviewSheet, paper: interviewPaper } = useInterviewSheetPrint()
    const [showInterviewPrint, setShowInterviewPrint] = useState(false)
    const [showSchedulePrint, setShowSchedulePrint] = useState(false)
    // 面談日は、工程表の第1回（初回面談）に決定した日付があれば入れておく。工程表を直している間は、その内容に合わせる
    const { data: savedSchedule } = useQuery({
        queryKey: schedulePlanQueryKey(formData.id),
        queryFn: () => getCaseSchedule(formData.id),
        enabled: formData.id > 0 && showInterviewPrint,
    })
    const heirs = formData.heirs ?? []
    const interviewData: InterviewSheetData = {
        ...EMPTY_INTERVIEW_DATA,
        meetingDate: (scheduleDraft ?? savedSchedule)?.steps[0]?.decidedDate ?? "",
        deceasedName: formData.deceasedName,
        deceasedNameKana: formData.deceasedNameKana ?? "",
        dateOfDeath: formData.dateOfDeath,
        assigneeName: assignees.find(item => item.id === formData.assigneeId)?.name ?? "",
        heirs: heirs.map(heir => ({ name: heir.person.name, relationship: heir.relationship, dateOfBirth: heir.person.dateOfBirth ?? "" })),
    }

    // 広い画面では操作バーに、狭い画面では「その他」に並べる紙
    const printPapers = [
        { label: "面談", name: "初回面談シートを印刷", onClick: () => setShowInterviewPrint(true) },
        { label: "工程", name: "工程表を印刷", onClick: () => setShowSchedulePrint(true) },
    ]

    const [isSaving, setIsSaving] = useState(false)
    const [duplicateConfirmation, setDuplicateConfirmation] = useState<CaseDuplicateResult | null>(null)
    const [showCreateChecks, setShowCreateChecks] = useState(false)
    const isBusy = isSaving || isDeleting
    const [saveFailed, setSaveFailed] = useState(false)
    const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
    const [auditRefreshKey, setAuditRefreshKey] = useState(0)

    const currencyChange = (field: keyof InheritanceCase) => (value: string | undefined) =>
        setFormData((prev) => ({ ...prev, [field]: value ? Number(value) : 0 }))

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target
        setFormData((prev) => ({
            ...prev,
            [name]: parseCaseFieldValue(name, value),
        }))
    }

    const preserveDraftBeforeMasterNavigation = () => {
        saveCaseFormDraft(draftKey, formData, isCreateMode)
    }

    /**
     * 案件と、直した工程表をまとめて保存する。
     * openCreated: 新規登録のあと、その案件の詳細を開くか（別の画面へ移る途中の保存では開かない）
     * withSchedule: 直していない工程表も残す（印刷して渡すとき）
     */
    const doSave = async (openCreated = true, withSchedule = false): Promise<boolean> => {
        setIsSaving(true)
        setSaveFailed(false)
        try {
            const schedule = withSchedule || scheduleRef.current?.isDirty ? scheduleRef.current : null
            const before = toProgressSteps(formData.progress ?? [])
            const after = schedule?.copyTo(before) ?? before
            const isCopied = JSON.stringify(after) !== JSON.stringify(before)
            const data = isCopied ? { ...formData, progress: toProgressItems(after, formData.progress) } : formData
            const payload = getCaseApiPayload(data)
            if (isCreateMode) {
                const created = await createCase(payload)
                await queryClient.invalidateQueries({ queryKey: CASES_QUERY_KEY })
                discardCaseFormDraft(draftKey)
                toast.success("新規登録しました")
                // 履歴に空の登録画面を残さない（「戻る」で一覧へ帰れる）
                if (openCreated) router.replace(`/${created.id}`)
                return true
            }
            if (schedule) {
                queryClient.setQueryData(schedulePlanQueryKey(data.id), await schedule.save(data.id))
                // このあと案件の保存に失敗しても、写した分を未保存の変更として残す
                setFormData(data)
            }
            if (!schedule || isCaseDirty || isCopied) {
                const updatedAt = data.updatedAt ? new Date(data.updatedAt).toISOString() : undefined
                const updated = await updateCase(data.id, payload, updatedAt)
                await queryClient.invalidateQueries({ queryKey: CASES_QUERY_KEY })
                setFormData(updated)
                resetBaseline(updated)
                discardCaseFormDraft(draftKey)
            }
            setLastSavedAt(new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" }))
            setAuditRefreshKey(k => k + 1)
            toast.success(isCopied ? "保存し、工程表の予定を工程メモにも写しました" : "保存しました")
            return true
        } catch (e) {
            setSaveFailed(true)
            console.error(e)
            if (isConflictError(e)) {
                toast.error(CONFLICT_MESSAGE)
                return false
            }
            toast.error("保存できませんでした: " + (e instanceof Error ? e.message : String(e)))
            return false
        } finally {
            setIsSaving(false)
        }
    }

    /** 保存できない入力は、その欄があるタブへ切り替えてから知らせる */
    const focusInvalidInput = (sectionKey: string, focus?: () => void) => {
        flushSync(() => selectTab(getTabForSectionKey(sectionKey), { replaceHistory: true }))
        focus?.()
    }

    const handleSave = async (openCreated = true, withSchedule = false): Promise<boolean> => {
        setShowCreateChecks(true)
        if (!formData.deceasedName || formData.deceasedName.trim() === "") {
            toast.warning("被相続人氏名を入力してください")
            focusInvalidInput("basicInfo", () => document.getElementById("deceasedName")?.focus())
            return false
        }

        if (!formData.dateOfDeath) {
            toast.warning("相続開始日を入力してください")
            focusInvalidInput("basicInfo", () => document.getElementById("dateOfDeath")?.focus())
            return false
        }

        if (hasInvalidSpecialAddition(formData)) {
            toast.warning("特別業務報酬額の内容を入力してください")
            focusInvalidInput("financial")
            return false
        }

        if (hasInvalidExpense(formData)) {
            toast.warning("立替金の内容を入力してください")
            focusInvalidInput("expenses", () => {
                const input = document.querySelector('[aria-label="立替金の内容"]')
                if (input instanceof HTMLElement) input.focus()
            })
            return false
        }

        if (isCreateMode) {
            setIsSaving(true)
            try {
                const result = await getCaseDuplicates({ deceasedName: formData.deceasedName, deceasedNameKana: formData.deceasedNameKana, dateOfDeath: formData.dateOfDeath })
                if (result.total > 0) {
                    setDuplicateConfirmation(result)
                    return false
                }
            } catch {
                toast.error("重複チェックに失敗しました。通信状態を確認して、もう一度登録してください。")
                return false
            } finally {
                setIsSaving(false)
            }
        }
        return doSave(openCreated, withSchedule)
    }

    const performNavigation = (href: string) => {
        const context = readCaseListNavigation()
        const match = href.match(/^\/(\d+)(?:[?/#]|$)/)
        const id = match ? Number(match[1]) : null
        if (context && id && context.cases.some(item => item.id === id)) saveCaseListNavigation({ ...context, openedId: id })
        router.push(href)
    }
    const navigate = (href: string) => {
        if (isDirty) { setPendingNavigation(href); setShowLeaveModal(true) }
        else performNavigation(href)
    }
    useLinkLeaveGuard(isDirty, navigate)

    const returnToPath = getCaseReturnPath(formData, isCreateMode, activeTab)
    const needsConfirmedFee = getNeedsConfirmedFee(formData)

    const netRevenue = useMemo(() => calculateNetRevenue(formData), [formData])
    const estimateNetRevenue = useMemo(() => calculateEstimateNetRevenue(formData), [formData])

    /** 入力チェックの一覧から、その欄があるタブへ切り替えて欄まで移動する */
    const navigateToMissingInput = (item: MissingCaseInput) => {
        flushSync(() => selectTab(getTabForSectionKey(item.sectionKey)))
        const section = document.getElementById(item.targetId)
        section?.scrollIntoView({ block: "start" })
        if (item.field) {
            const field = section?.querySelector(`[id="${item.field}"], [name="${item.field}"]`)
            if (field instanceof HTMLElement) field.focus({ preventScroll: true })
        }
    }

    // 新規登録は「基本」だけでタブを出さないので、タブの枠としては扱わない
    const tabPanelProps = (tab: CaseDetailTabId) => isCreateMode ? {} : ({
        id: getCaseTabPanelId(tab),
        role: "tabpanel",
        "aria-labelledby": getCaseTabButtonId(tab),
        hidden: activeTab !== tab,
    })

    return (
        <div className="case-detail-readable space-y-3 text-sm">
            {isCreateMode ? (
                <>
                    <CaseBrowseNavigation id={formData.id} tab={activeTab} disabled={isSaving} onNavigate={navigate} />
                    <div className="mb-2 border-b pb-2">
                        <h1 className="text-xl font-bold tracking-tight">新規案件登録</h1>
                        <p className="text-xs text-muted-foreground">氏名と相続開始日があれば登録できます。進捗・報酬・相続人などは、登録したあとに入れます。</p>
                    </div>
                </>
            ) : (
                <>
                    <CaseBrowseNavigation id={formData.id} tab={activeTab} disabled={isSaving} onNavigate={navigate} />
                    <CaseDetailHeader formData={formData} actions={<CaseFavoriteButton id={formData.id} name={baselineData.deceasedName} />} />
                </>
            )}

            {isCreateMode && <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border bg-slate-50 px-4 py-3 text-sm" aria-live="polite">
                <span className="font-semibold">必須項目 {Number(Boolean(formData.deceasedName.trim())) + Number(Boolean(formData.dateOfDeath))}/2</span>
                <span className={formData.deceasedName.trim() ? "text-emerald-800" : "text-slate-600"}>氏名 {formData.deceasedName.trim() ? "入力済" : "未入力"}</span>
                <span className={formData.dateOfDeath ? "text-emerald-800" : "text-slate-600"}>相続開始日 {formData.dateOfDeath ? "入力済" : "未入力"}</span>
                {formData.dateOfDeath && <span className="font-semibold text-blue-800">申告期限 {getDeadlineDate(formData.dateOfDeath).toISOString().slice(0, 10)} · {getDeadlineStatus(getDeadlineDate(formData.dateOfDeath)).badge}</span>}
            </div>}
            {!isCreateMode && <CaseTabNavigation tabs={tabs} activeTab={activeTab} onSelect={selectTab} />}

            {/* 新規登録は、まだ何も入れていない画面で不足を並べない。登録を押して足りなかったときから出す */}
            {(!isCreateMode || showCreateChecks) && <CaseWorkspaceSummary data={formData} onNavigate={navigateToMissingInput} />}

            <div {...tabPanelProps("basic")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.basicInfo} className="scroll-mt-28">
                    <BasicInfoSection
                        formData={formData}
                        assignees={assignees}
                        referrers={referrers}
                        returnToPath={returnToPath}
                        handleChange={handleChange}
                        setFormData={setFormData}
                        onMasterEditNavigate={preserveDraftBeforeMasterNavigation}
                        nameNotice={isCreateMode && <CaseDuplicateCheck deceasedName={formData.deceasedName} deceasedNameKana={formData.deceasedNameKana} dateOfDeath={formData.dateOfDeath} />}
                    />
                </div>

                <div id={CASE_SECTION_ANCHORS.memo} className="scroll-mt-28">
                    <SectionPanel title="メモ" icon={StickyNote} compact>
                        <textarea
                            value={formData.memo || ""}
                            onChange={(e) => setFormData(prev => ({ ...prev, memo: e.target.value }))}
                            placeholder="自由にメモを記載できます"
                            rows={4}
                            className="w-full min-h-[64px] resize-y rounded-md border bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </SectionPanel>
                </div>
            </div>

            {!isCreateMode && <>
            <div {...tabPanelProps("progress")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.progress} className="scroll-mt-28">
                    <SectionPanel title="進捗管理" icon={ListChecks} compact>
                        <ProgressEditor
                            progress={toProgressSteps(formData.progress ?? [])}
                            onChange={(steps) => setFormData(prev => ({ ...prev, progress: toProgressItems(steps, prev.progress) }))}
                            formData={formData}
                            savedData={baselineData}
                            handleChange={handleChange}
                            setFormData={setFormData}
                            scheduleDraft={scheduleDraft}
                            onDecidedDateChange={(progressId, date) => scheduleRef.current?.setDecidedDate(progressId, date)}
                            scheduleSection={
                                <ScheduleSection
                                    ref={scheduleRef}
                                    caseData={formData}
                                    isActive={activeTab === "progress" || showSchedulePrint}
                                    isSaving={isBusy}
                                    onDirtyChange={setIsScheduleDirty}
                                    onDraftChange={setScheduleDraft}
                                    onSaveForPrint={() => handleSave(false, true)}
                                    isPrintOpen={showSchedulePrint}
                                    onPrintClose={() => setShowSchedulePrint(false)}
                                />
                            }
                        />
                    </SectionPanel>
                </div>
            </div>

            <div {...tabPanelProps("money")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.financial} className="scroll-mt-28">
                    <FinancialSection
                        formData={formData}
                        netRevenue={netRevenue}
                        estimateNetRevenue={estimateNetRevenue}
                        currencyChange={currencyChange}
                        setFormData={setFormData}
                        highlightFee={needsConfirmedFee}
                        onOpenAdministrativeFees={() => selectTab("administrative")}
                    />
                </div>
            </div>

            <div {...tabPanelProps("administrative")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.administrativeFees} className="scroll-mt-28">
                    <SectionPanel title="遺産整理業務" icon={ScrollText} badge={`${(formData.administrativeFees || []).length}件`} compact>
                        <AdministrativeFeeEditor
                            fees={toAdministrativeFees(formData.administrativeFees || [])}
                            onChange={(fees) => setFormData(prev => ({ ...prev, administrativeFees: toAdministrativeFeeItems(fees) }))}
                            discount={{
                                enabled: formData.administrativeDiscountEnabled ?? false,
                                amount: formData.administrativeDiscountAmount ?? null,
                            }}
                            onDiscountChange={({ enabled, amount }) => setFormData(prev => ({
                                ...prev,
                                administrativeDiscountEnabled: enabled,
                                administrativeDiscountAmount: amount,
                            }))}
                        />
                    </SectionPanel>
                </div>
            </div>

            <div {...tabPanelProps("expenses")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.expenses} className="scroll-mt-28">
                    <SectionPanel title="立替金" icon={Receipt} badge={`${(formData.expenses || []).length}件`} compact>
                        <ExpenseEditor
                            expenses={toExpenses(formData.expenses || [])}
                            deceasedName={formData.deceasedName}
                            heirs={formData.heirs || []}
                            hasUnsavedChanges={isDirty}
                            onChange={(expenses) => setFormData(prev => ({ ...prev, expenses: toExpenseItems(expenses) }))}
                        />
                    </SectionPanel>
                </div>
            </div>

            <div {...tabPanelProps("heirs")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.heirs} className="scroll-mt-28">
                    <SectionPanel title="相続人" icon={Users} badge={`${(formData.heirs || []).length}人`} compact>
                        <HeirListEditor
                            heirs={formData.heirs || []}
                            persons={heirPersons}
                            dateOfDeath={formData.dateOfDeath}
                            deceasedName={formData.deceasedName}
                            onChange={(heirs) => setFormData(prev => ({ ...prev, heirs }))}
                            onPersonsChange={setHeirPersons}
                        />
                    </SectionPanel>
                </div>
            </div>

            <div {...tabPanelProps("relatedParties")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.relatedParties} className="scroll-mt-28">
                    <SectionPanel title="関係者" icon={Briefcase} badge={`${(formData.relatedParties || []).length}人`} compact>
                        <RelatedPartyListEditor
                            parties={formData.relatedParties || []}
                            persons={relatedPartyPersons}
                            onChange={(relatedParties) => setFormData(prev => ({ ...prev, relatedParties }))}
                            onPersonsChange={setRelatedPartyPersons}
                        />
                    </SectionPanel>
                </div>
            </div>

            <div {...tabPanelProps("history")} className="space-y-3">
                <div id={CASE_SECTION_ANCHORS.auditLog} className="scroll-mt-28">
                    <AuditLogSection
                        caseId={formData.id}
                        assignees={assignees}
                        referrers={referrers}
                        isActive={activeTab === "history"}
                        refreshKey={auditRefreshKey}
                    />
                </div>
            </div>
            </>}

            {/* 変更履歴は見るだけなので普段は出さない。ほかのタブに未保存の変更があるときは出す */}
            {(activeTab !== "history" || isDirty) && <StickyActionBar className="items-center gap-2 !p-3">
                <span role="status" className={`min-w-0 flex-1 text-xs ${saveFailed || isDirty ? "text-amber-800" : "text-muted-foreground"}`}>
                    {isSaving ? "保存中…" : saveFailed ? "保存に失敗しました（未保存）" : isDirty ? `未保存 · ${changedSections.length + (isScheduleDirty ? 1 : 0)}区分に変更` : isCreateMode ? "未登録" : lastSavedAt ? `保存済み · ${lastSavedAt}` : "保存済み"}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {!isCreateMode && (
                        <div role="group" aria-label="帳票出力・その他の操作" className="flex items-center gap-2 border-r border-slate-300 pr-3">
                            <span className="hidden text-xs font-medium text-slate-500 xl:inline">帳票</span>
                            {printPapers.map(paper => (
                                <Button key={paper.label} variant="outline" className="hidden lg:inline-flex" title={paper.name} onClick={paper.onClick} disabled={isBusy}>
                                    <Printer className="mr-1.5 h-4 w-4" />{paper.label}
                                </Button>
                            ))}
                            {EXPORT_DOCUMENTS.map(item => (
                                <Button key={item.type} variant="outline" className="hidden lg:inline-flex" title={item.name} onClick={() => setExportDocType(item.type)} disabled={isBusy}>
                                    <FileText className="mr-1.5 h-4 w-4" />{item.label}
                                </Button>
                            ))}
                            <Button variant="outline" className="!px-3" aria-haspopup="dialog" onClick={() => setShowOtherActions(true)} disabled={isBusy}>
                                {isDeleting ? "削除中..." : "その他"}
                            </Button>
                        </div>
                    )}
                    {/* 変更が無いときに押しても何も起きないので、押せる形にしない（設定画面と同じ） */}
                    <Button ref={saveButton} title="保存（Ctrl+S）" onClick={() => void handleSave()} disabled={isBusy || !(isCreateMode || isDirty || saveFailed)} className="min-w-[130px] !px-4 font-semibold">
                        {isSaving ? "処理中..." : isCreateMode ? "新規登録" : "変更を保存"}
                    </Button>
                </div>
            </StickyActionBar>}

            <Modal
                isOpen={showLeaveModal}
                onClose={() => setShowLeaveModal(false)}
                title="未保存の変更があります"
            >
                <p className="text-sm mb-6">変更内容が保存されていません。保存してから移動できます。</p>
                <div className="flex justify-end gap-3">
                    <Button variant="ghost" onClick={() => { setShowLeaveModal(false); performNavigation(pendingNavigation ?? getCaseListReturnHref(formData.id)) }} disabled={isSaving}>
                        保存せず移動
                    </Button>
                    <Button
                        disabled={isSaving}
                        onClick={async () => {
                            const saved = await handleSave(false)
                            if (saved) {
                                setShowLeaveModal(false)
                                performNavigation(pendingNavigation ?? getCaseListReturnHref(formData.id))
                            }
                        }}
                    >
                        保存して移動
                    </Button>
                </div>
            </Modal>

            <Modal isOpen={duplicateConfirmation !== null} onClose={() => setDuplicateConfirmation(null)} title="登録前に既存案件を確認してください">
                {duplicateConfirmation && <CaseDuplicateCandidates result={duplicateConfirmation} />}
                <p className="my-4 text-sm text-slate-600">同じ案件でないことを確認した場合のみ、新しい案件として登録してください。</p>
                <div className="flex flex-wrap justify-end gap-3">
                    <Button variant="outline" onClick={() => setDuplicateConfirmation(null)}>入力に戻る</Button>
                    <Button disabled={isSaving} onClick={() => { setDuplicateConfirmation(null); void doSave() }}>別案件として登録する</Button>
                </div>
            </Modal>

            <Modal isOpen={showOtherActions} onClose={() => setShowOtherActions(false)} title="その他の操作">
                <div className="grid gap-3">
                    {/* 広い画面では書類のボタンが操作バーに並んでいるので、ここには出さない */}
                    {printPapers.map(paper => (
                        <Button key={paper.label} variant="outline" className="lg:hidden" title={paper.name} onClick={() => { setShowOtherActions(false); paper.onClick() }}>
                            <Printer className="mr-2 h-4 w-4" />{paper.label}
                        </Button>
                    ))}
                    {EXPORT_DOCUMENTS.map(item => (
                        <Button key={item.type} variant="outline" className="lg:hidden" title={item.name} onClick={() => { setShowOtherActions(false); setExportDocType(item.type) }}>
                            <FileText className="mr-2 h-4 w-4" />{item.label}
                        </Button>
                    ))}
                    {onDelete && (
                        <div className="grid gap-2 border-t border-slate-200 pt-3 lg:border-t-0 lg:pt-0">
                            <Button variant="outline" className="text-red-700 hover:bg-red-50 hover:text-red-800" onClick={() => { setShowOtherActions(false); onDelete() }}>
                                <Trash2 className="mr-2 h-4 w-4" />この案件を削除
                            </Button>
                            <p className="text-xs text-muted-foreground">押すと確認が出ます。削除した案件は元に戻せません（変更履歴は設定の「削除した案件」に残ります）。</p>
                        </div>
                    )}
                </div>
            </Modal>

            <InterviewPrintModal isOpen={showInterviewPrint} onClose={() => setShowInterviewPrint(false)} onPrint={printInterviewSheet} caseData={interviewData}
                candidates={heirs.map(({ person, relationship }) => ({ name: person.name, relationship, phone: person.phone, address: person.address }))} />

            {interviewPaper}

            {exportDocType && (
                <DocumentExportModal
                    isOpen={!!exportDocType}
                    onClose={() => setExportDocType(null)}
                    caseData={formData}
                    docType={exportDocType}
                    hasUnsavedChanges={isDirty}
                    onSave={() => handleSave()}
                />
            )}
        </div>
    )
}
