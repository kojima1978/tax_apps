"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { flushSync } from "react-dom"
import { CalendarDays, ClipboardList, PencilLine, Printer } from "lucide-react"
import { SchedulePaper } from "@/components/schedule/SchedulePaper"
import { Button } from "@/components/ui/Button"
import { useToast } from "@/components/ui/Toast"
import { getScheduleStandard } from "@/lib/api/schedule-standard"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { printReport } from "@/lib/print-report"
import { createDefaultScheduleSteps, type ScheduleStep } from "@/lib/schedule-plan"
import { useInterviewSheetPrint } from "@/components/print/use-interview-sheet-print"

// 会社の一覧はブラウザーでしか読めない（社員台帳の共通部品がサーバーでの描画に対応していない）
const CompanySelect = dynamic(() => import("@/components/print/CompanySelect").then(module => module.CompanySelect), { ssr: false })
const InterviewPrintModal = dynamic(() => import("@/components/print/InterviewPrintModal").then(module => module.InterviewPrintModal), { ssr: false })

/**
 * 案件を登録する前（お客様の名前がまだ分からないとき）に、お客様用の紙を刷る画面。
 * 名前などは手書きの空欄になる（面談シートは、分かっていることを入れてからも刷れる）。何も保存しない
 */
export default function PapersPage() {
    const toast = useToast()
    const interview = useInterviewSheetPrint()
    const [showInterviewInput, setShowInterviewInput] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [schedule, setSchedule] = useState<{ today: string; steps: ScheduleStep[] } | null>(null)

    const printSchedule = async () => {
        setIsLoading(true)
        try {
            const { works } = await getScheduleStandard()
            // 紙の中身を入れ終えてから印刷画面を開く
            flushSync(() => setSchedule({ today: todayIsoDate(), steps: createDefaultScheduleSteps(works) }))
            const title = exportFileName("工程表（ご相談用）", "pdf").replace(/\.pdf$/, "")
            if (!printReport("printing-schedule", title)) toast.error("印刷画面を開けませんでした。再度お試しください。")
        } catch {
            toast.error("標準工程を読み込めませんでした。再度お試しください。")
        } finally {
            setIsLoading(false)
        }
    }

    const papers = [
        { title: "初回面談シート", icon: ClipboardList, description: "A4 2枚。ご家族・遺言・財産などを、お客様と一緒に確かめます。", print: () => interview.print(), onInput: () => setShowInterviewInput(true) },
        { title: "工程表（ご相談用）", icon: CalendarDays, description: "A4 2枚。1枚目で標準の進め方をお見せして、2枚目にご希望を書き込みます。", print: () => void printSchedule(), disabled: isLoading },
    ]

    return <>
        <div className="mx-auto max-w-5xl px-4 py-6 lg:py-10">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">印刷用紙</h1>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-slate-600">お名前が空欄の紙を印刷します。登録済みの方は、<Link href="/" className="text-blue-700 underline underline-offset-2">案件一覧</Link>から案件を開いて印刷するとお名前が入ります。</p>
            <div className="mb-4 min-h-16 max-w-sm"><CompanySelect id="paperCompany" /></div>
            <div className="grid gap-3 md:grid-cols-2">
                {papers.map(paper => <section key={paper.title} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5">
                    <div className="mb-3 flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><paper.icon className="h-5 w-5" aria-hidden="true" /></span>
                        <h2 className="text-base font-semibold text-slate-900">{paper.title}</h2>
                    </div>
                    <p className="mb-4 text-sm leading-relaxed text-slate-600">{paper.description}</p>
                    <div className="mt-auto flex flex-wrap gap-2">
                        <Button variant="outline" aria-label={`${paper.title}を印刷`} disabled={paper.disabled} onClick={paper.print}><Printer className="mr-2 h-4 w-4" aria-hidden="true" />印刷</Button>
                        {paper.onInput && <Button variant="outline" aria-label={`${paper.title}に入力して印刷`} onClick={paper.onInput}><PencilLine className="mr-2 h-4 w-4" aria-hidden="true" />入力して印刷</Button>}
                    </div>
                </section>)}
            </div>
        </div>
        <InterviewPrintModal isOpen={showInterviewInput} onClose={() => setShowInterviewInput(false)} onPrint={interview.print} />
        {interview.paper}
        {schedule && <SchedulePaper kind="draft" issueDate={schedule.today} addressee="" deceasedName="" deadline="" assigneeName=""
            steps={schedule.steps} startMonth={schedule.today.slice(0, 7)} />}
    </>
}
