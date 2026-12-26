"use client"

import { useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { EMPTY_INTERVIEW_DATA, InterviewSheet, type InterviewSheetData } from "./InterviewSheet"
import { useToast } from "@/components/ui/Toast"
import { exportFileName } from "@/lib/export-filename"
import { printReport } from "@/lib/print-report"

/** 初回面談シートを刷る。data を渡さなければ、お名前などが空欄の紙になる。何も保存しない */
export function useInterviewSheetPrint(): { print: (data?: InterviewSheetData) => void; paper: ReactNode } {
    const toast = useToast()
    const [data, setData] = useState<InterviewSheetData | null>(null)

    const print = (next: InterviewSheetData = EMPTY_INTERVIEW_DATA) => {
        // 紙の中身を入れ終えてから印刷画面を開く
        flushSync(() => setData(next))
        const title = exportFileName([next.deceasedName, "初回面談シート"], "pdf").replace(/\.pdf$/, "")
        if (!printReport("printing-interview", title)) toast.error("印刷画面を開けませんでした。再度お試しください。")
    }

    return { print, paper: data && <InterviewSheet data={data} /> }
}
