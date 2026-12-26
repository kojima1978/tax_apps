"use client"

import { useState } from "react"
import { flushSync } from "react-dom"
import { Printer } from "lucide-react"
import { SchedulePaper } from "@/components/schedule/SchedulePaper"
import { Button } from "@/components/ui/Button"
import { DropdownMenu } from "@/components/ui/DropdownMenu"
import { useToast } from "@/components/ui/Toast"
import { getScheduleStandard } from "@/lib/api/schedule-standard"
import { todayIsoDate } from "@/lib/date-utils"
import { exportFileName } from "@/lib/export-filename"
import { printReport } from "@/lib/print-report"
import { createDefaultScheduleSteps, resolveScheduleTimings, type ScheduleStep } from "@/lib/schedule-plan"
import { useInterviewSheetPrint } from "./use-interview-sheet-print"

/**
 * 案件を登録する前（お客様の名前がまだ分からないとき）に、お客様用の紙を刷る。
 * 名前などは手書きの空欄になる。何も保存しない
 */
export function BlankPaperMenu() {
    const toast = useToast()
    const interview = useInterviewSheetPrint()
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

    return <>
        <DropdownMenu icon={Printer} label="お名前なしで印刷">
            <Button variant="ghost" className="justify-start" onClick={() => interview.print()}>初回面談シート</Button>
            <Button variant="ghost" className="justify-start" disabled={isLoading} onClick={() => void printSchedule()}>工程表（ご相談用）</Button>
            <p className="px-3 py-2 text-xs text-muted-foreground">お名前は手書きの空欄になります。登録済みの方は、案件を開いて印刷するとお名前が入ります。</p>
        </DropdownMenu>
        {interview.paper}
        {schedule && <SchedulePaper kind="draft" issueDate={schedule.today} addressee="" deceasedName="" deadline="" assigneeName=""
            steps={schedule.steps} timings={resolveScheduleTimings(schedule.today.slice(0, 7), schedule.steps)} />}
    </>
}
