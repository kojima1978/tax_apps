"use client"

import { SettingsHeading } from "@/components/SettingsHeading"
import { useState, useRef, Suspense, type DragEvent, type ChangeEvent } from "react"
import { Download, Upload, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { BACKUP_TABLES, backupDataSchema, getBackupCountsTotal, getBackupDataTotal, type BackupData } from "@/types/backup"
import { exportBackup, restoreBackup } from "@/lib/api/backup"
import { useToast } from "@/components/ui/Toast"

function BackupContent() {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [backupData, setBackupData] = useState<BackupData | null>(null)
  const [fileName, setFileName] = useState("")
  const [parseError, setParseError] = useState("")
  const [confirmInput, setConfirmInput] = useState("")
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleExport = async () => {
    setExporting(true)
    try {
      await exportBackup()
    } catch {
      toast.error("データの保存に失敗しました")
    } finally {
      setExporting(false)
    }
  }

  const parseFile = (file: File) => {
    setParseError("")
    setBackupData(null)
    setConfirmInput("")
    setFileName(file.name)

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const raw = (e.target?.result as string).replace(/^\uFEFF/, '')
        const json = JSON.parse(raw)
        const parsed = backupDataSchema.parse(json)
        setBackupData(parsed)
      } catch {
        setParseError("このファイルは読めません。「ファイルに保存」で作ったファイル（.json）を選んでください。")
      }
    }
    reader.readAsText(file, 'UTF-8')
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) parseFile(file)
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) parseFile(file)
  }

  const handleRestore = async () => {
    if (!backupData) return
    setRestoring(true)
    try {
      const res = await restoreBackup(backupData)
      if (res.success) {
        const total = getBackupCountsTotal(res.counts)
        toast.success(`復元しました（合計 ${total} 件）。`)
        setBackupData(null)
        setFileName("")
        setConfirmInput("")
        if (fileRef.current) fileRef.current.value = ""
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : ""
      toast.error(detail ? `復元できませんでした: ${detail}` : "復元できませんでした。ファイルを確認してください。")
    } finally {
      setRestoring(false)
    }
  }

  const caseCount = backupData?.data.cases.length ?? 0
  const previewTotal = backupData ? getBackupDataTotal(backupData.data) : 0
  const confirmValid = confirmInput === String(caseCount)
  const lacksSchedules = !!backupData && backupData.data.caseSchedules === undefined
  const lacksStandards = !!backupData && backupData.data.scheduleStandards === undefined
  const isLegacyBackup = !!backupData && (backupData.data.administrativeFeeItems === undefined || backupData.data.caseAdministrativeFees === undefined)

  return (
    <div className="max-w-3xl">
      <SettingsHeading title="バックアップと復元" />

      {/* Export Section */}
      <section className="mb-4 rounded-lg border bg-white p-4 sm:p-5">
        <h2 className="mb-1 text-base font-semibold">データを保存する</h2>
        <p className="text-sm text-muted-foreground mb-4">
          案件・担当者・料金表など、全部のデータを1つのファイルにして、このパソコンへ保存します。
        </p>
        <Button onClick={handleExport} disabled={exporting}>
          <Download className="h-4 w-4 mr-2" />
          {exporting ? "保存中..." : "ファイルに保存"}
        </Button>
      </section>

      {/* Import Section */}
      <section className="rounded-lg border bg-white p-4 sm:p-5">
        <h2 className="mb-1 text-base font-semibold">保存したファイルから復元する</h2>
        <p className="text-sm text-muted-foreground mb-4">
          ファイルを選ぶと中身の件数を確認できます。選んだだけでは、今のデータは変わりません。
        </p>

        {/* File Drop Zone */}
        <button
          type="button"
          aria-label="復元するファイルを選択"
          disabled={restoring}
          className={`block w-full border border-dashed rounded-lg p-6 sm:p-8 text-center cursor-pointer transition-colors ${
            dragging ? "border-primary bg-primary/5" : "border-muted-foreground/30 hover:border-primary/50"
          }`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="h-8 w-8 mx-auto mb-2 text-blue-700" aria-hidden="true" />
          <span className="block text-sm text-muted-foreground">
            ここを押してファイルを選ぶか、ファイルをここへ重ねて離してください
          </span>
          {fileName && <span className="block break-all text-sm mt-2 font-medium">{fileName}</span>}
        </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleFileChange}
          />

        {/* Parse Error */}
        {parseError && (
          <div role="alert" className="flex items-center gap-2 p-3 rounded-lg bg-red-50 text-red-800 border border-red-200 text-sm mb-4">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {parseError}
          </div>
        )}

        {/* Preview Table */}
        {backupData && (
          <div className="space-y-4">
            <div className="text-sm text-muted-foreground">
              保存した日時: {new Date(backupData.exportedAt).toLocaleString("ja-JP")}
            </div>

            <table className="w-full text-sm border rounded-lg overflow-hidden">
              <thead>
                <tr className="bg-muted/50">
                  <th className="text-left px-4 py-2 font-medium">データの種類</th>
                  <th className="text-right px-4 py-2 font-medium">件数</th>
                </tr>
              </thead>
              <tbody>
                {BACKUP_TABLES.map(({ key, label }) => (
                  <tr key={key} className="border-t">
                    <td className="px-4 py-2">{label}</td>
                    <td className="px-4 py-2 text-right font-mono">
                      {backupData.data[key]?.length ?? <span className="font-sans text-muted-foreground">含まれていない</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/30 font-medium">
                  <td className="px-4 py-2">合計</td>
                  <td className="px-4 py-2 text-right font-mono">{previewTotal}</td>
                </tr>
              </tfoot>
            </table>

            {/* Warning */}
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>復元すると、今のデータはすべて消えて、このファイルの内容に置き換わります。先に上の「ファイルに保存」で今のデータを残しておいてください。</p>
                {isLegacyBackup && (
                  <p>このファイルは遺産整理の料金表・明細を含まない旧形式です。料金表は今の内容を残し、明細は同じ番号の案件があるものだけ残します。</p>
                )}
                {lacksSchedules && (
                  <p>このファイルは工程表（お客様用）を含まない旧形式です。今の工程表は、同じ番号の案件があるものだけ残します。</p>
                )}
                {lacksStandards && (
                  <p>このファイルは標準工程を含まない旧形式です。今の標準工程をそのまま残します。</p>
                )}
              </div>
            </div>

            {/* Confirmation Input */}
            <div className="space-y-2">
              <label htmlFor="restore-confirm-count" className="text-sm font-medium">
                確認のため、上の表の案件数「<span className="font-mono font-bold">{caseCount}</span>」を入力してください
              </label>
              <input
                id="restore-confirm-count"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                className="block w-32 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {/* Restore Button */}
            <Button
              variant="destructive"
              onClick={handleRestore}
              disabled={!confirmValid || restoring}
            >
              <Upload className="h-4 w-4 mr-2" />
              {restoring ? "復元しています..." : "このファイルの内容に置き換える"}
            </Button>
          </div>
        )}

      </section>
    </div>
  )
}

export default function BackupSettingsPage() {
  return (
    <Suspense fallback={<p className="p-4 text-muted-foreground">読み込み中...</p>}>
      <BackupContent />
    </Suspense>
  )
}
