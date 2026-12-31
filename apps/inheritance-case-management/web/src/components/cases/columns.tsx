"use client"

import { ColumnDef } from "@tanstack/react-table"
import type { CaseListItem, CaseStatus } from "@/types/shared"
import { toWareki } from "@/lib/analytics-utils"
import { isCompleted, isDeadlineTracked, isHandlingEnded } from "@/types/constants"
import { getDeadlineDate, getDeadlineStatus } from "@/lib/deadline-utils"
import Link from "next/link"
import { AssigneeSummary } from "./AssigneeSummary"
import { AmountSummary } from "./AmountSummary"
import { ProgressSummary } from "./ProgressSummary"
import { FileText, PencilLine, Eye } from "lucide-react"

interface ColumnOptions {
    rowNumberOffset: number
    selectedIds: Set<number>
    onToggleSelected: (id: number) => void
    allSelected: boolean
    onToggleAll: () => void
    /** 複数の年度が並ぶときだけ、案件ごとの年度を出す */
    showFiscalYear: boolean
    onPreview: (item: CaseListItem) => void
}

function formatCompactWareki(date: string | Date): string {
    return toWareki(date)
        .replace(/^令和/, "R")
        .replace(/^平成/, "H")
        .replace(/^昭和/, "S")
        .replace(/^大正/, "T")
        .replace(/^明治/, "M")
        .replace(/年$/, "")
}

function formatSlashDate(date: string | Date): string {
    const value = new Date(date)
    const month = String(value.getMonth() + 1).padStart(2, "0")
    const day = String(value.getDate()).padStart(2, "0")
    return `${value.getFullYear()}/${month}/${day}`
}

// ── Status color bar (left border) ────────────────────────
// グレー9段階は隣り合う段階を肉眼で区別できず、さらに「見積前」と「見送り」が同じ色で
// 全く同じ表示だった。読み取れる粒度まで粗くして「受託前 / 進行中 / 完了」の3段階にまとめ、
// 打ち切った「見送り」だけ破線で別扱いにする。
//
// Tailwind の border-l-* は使えない。globals.css の
// `:where(.case-workspace) :where([class*="border"]) { border-color: #e2e8f0 }` が
// レイヤの外側にあるため、@layer utilities の Tailwind ユーティリティを
// 詳細度に関係なく上書きする（実測: どのステータスも slate-200 で描かれていた）。
type StatusBorder = { color: string; style: 'solid' | 'dashed' }

const STATUS_BORDER_BEFORE: StatusBorder = { color: '#cbd5e1', style: 'solid' }
const STATUS_BORDER_ONGOING: StatusBorder = { color: '#475569', style: 'solid' }
const STATUS_BORDER_DONE: StatusBorder = { color: '#0f172a', style: 'solid' }
const STATUS_BORDER_DECLINED: StatusBorder = { color: '#94a3b8', style: 'dashed' }

const STATUS_BORDERS: Record<CaseStatus, StatusBorder> = {
    '見積前': STATUS_BORDER_BEFORE,
    '見積中': STATUS_BORDER_BEFORE,
    '見送り': STATUS_BORDER_DECLINED,
    '受託': STATUS_BORDER_ONGOING,
    '手続中': STATUS_BORDER_ONGOING,
    '最終確認': STATUS_BORDER_ONGOING,
    '申告済': STATUS_BORDER_DONE,
    '請求済': STATUS_BORDER_DONE,
    '入金済': STATUS_BORDER_DONE,
}

// ── Mini badge for stacked cells ─────────────────────────────
function MiniBadge({ label, style }: { label: string; style: { dot: string; bg: string; text: string } }) {
    return (
        <span className={`inline-flex max-w-[92px] items-center gap-1 truncate rounded-full border border-black/10 px-1.5 py-0.5 text-[11px] font-medium leading-none ${style.bg} ${style.text}`}>
            <span className={`h-1 w-1 rounded-full ${style.dot}`} />
            <span className="truncate">{label}</span>
        </span>
    )
}

/** 申告期限の列の見出し。2つの日付を縦にそろえ、列が狭いときは短い名前にする */
function DateLabel({ full, short }: { full: string; short: string }) {
    return (
        <dt className="whitespace-nowrap text-muted-foreground" title={full}>
            <span className="hidden @min-[240px]:inline">{full}</span>
            <span className="@min-[240px]:hidden">{short}</span>
        </dt>
    )
}

/** `2026/06/30(R8)`。列が狭いときは、札を折り返さないよう和暦を省く */
function DateWithEra({ date }: { date: string | Date }) {
    const slash = formatSlashDate(date)
    const era = `(${formatCompactWareki(date)})`
    return (
        <time className="whitespace-nowrap tabular-nums" dateTime={slash.replaceAll("/", "-")} title={slash + era}>
            {slash}<span className="hidden @min-[200px]:inline">{era}</span>
        </time>
    )
}

export function createColumns({ rowNumberOffset, selectedIds, onToggleSelected, allSelected, onToggleAll, showFiscalYear, onPreview }: ColumnOptions): ColumnDef<CaseListItem>[] {
    return [
    {
        id: "select", size: 52,
        header: () => <label className="flex min-h-11 min-w-9 items-center justify-center"><input type="checkbox" aria-label="このページの案件をすべて選択" checked={allSelected} onChange={onToggleAll} className="h-4 w-4 accent-blue-700" /></label>,
        cell: ({ row }) => <label className="flex min-h-11 min-w-9 items-center justify-center"><input type="checkbox" aria-label={`${row.original.deceasedName}様の案件を選択`} checked={selectedIds.has(row.original.id)} onChange={() => onToggleSelected(row.original.id)} className="h-4 w-4 accent-blue-700" /></label>,
    },
    // ── 操作列：狭い画面でも常に左端に表示 ─────────────────────
    {
        id: "actions",
        size: 104,
        header: () => <span className="sr-only">操作</span>,
        cell: ({ row }) => {
            const c = row.original
            return (
                <div className="flex items-center gap-1">
                <button type="button" onClick={() => onPreview(c)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border bg-white text-slate-600 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${c.deceasedName}様の案件概要`} title="案件概要">
                    <Eye className="h-4 w-4" />
                </button>
                <Link
                    href={`/${c.id}`}
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-black/20 bg-white text-black transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`${c.deceasedName}様の案件を編集`}
                >
                    <PencilLine className="h-4 w-4" />
                </Link>
                </div>
            )
        },
    },
    // ── NO列 ──────────────────────────────────────────────────
    {
        id: "rowNumber",
        size: 48,
        header: () => <span className="inline-flex items-center h-8">NO</span>,
        cell: ({ row }) => (
            <div className="text-center text-xs text-muted-foreground tabular-nums">
                {rowNumberOffset + row.index + 1}
            </div>
        ),
    },
    // ── 第1列：識別と基本属性 ─────────────────────────────────
    {
        accessorKey: "deceasedName",
        size: 140,
        header: "被相続人",
        cell: ({ row }) => {
            const c = row.original
            const border = STATUS_BORDERS[c.status as CaseStatus] || STATUS_BORDER_BEFORE
            return (
                <div
                    className="min-w-0 pl-2"
                    style={{ borderLeftWidth: 3, borderLeftColor: border.color, borderLeftStyle: border.style }}
                >
                    <div className="min-w-0 leading-tight">
                        {c.deceasedNameKana && (
                            <div className="truncate text-[11px] text-muted-foreground">{c.deceasedNameKana}</div>
                        )}
                        <Link href={`/${c.id}`} className="block truncate rounded text-sm font-bold text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title={c.deceasedName}>
                            {c.deceasedName || "(氏名未入力)"}
                        </Link>
                    </div>
                    {c.matchedHeirNames && (
                        <div className="mt-0.5 break-words text-[11px] text-slate-600">相続人 {c.matchedHeirNames.join("、")}</div>
                    )}
                    {c.isUndivided && (
                        <div className="mt-0.5 flex min-w-0 gap-1 overflow-hidden">
                            <MiniBadge label="未分割" style={{ dot: 'bg-gray-500', bg: 'bg-white', text: 'text-muted-foreground' }} />
                        </div>
                    )}
                </div>
            )
        },
    },
    // ── 第2列：時間管理（デッドライン） ───────────────────────
    {
        accessorKey: "dateOfDeath",
        size: 172,
        header: "申告期限",
        cell: ({ row }) => {
            const c = row.original
            const deadline = getDeadlineDate(c.dateOfDeath)
            const ended = isHandlingEnded(c.status, c.isUndivided)
            const completed = isCompleted(c.status)
            const tracked = isDeadlineTracked(c.status, c.isUndivided)
            const deadlineStatus = getDeadlineStatus(deadline)
            const remainingLabel = ended ? "終了" : completed ? "申告済" : deadlineStatus.badge
            const deadlineClassName = ended
                ? "text-muted-foreground line-through"
                : completed
                    ? "text-foreground"
                    : deadlineStatus.className
            return (
                <div className="@container">
                    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-1 text-[11px] leading-tight">
                        <DateLabel full="申告期限" short="期限" />
                        <dd className={`flex min-w-0 flex-wrap items-center gap-1 ${deadlineClassName}`}>
                            <DateWithEra date={deadline} />
                            <span className={`shrink-0 rounded px-1 py-0.5 text-[11px] font-medium ${tracked ? deadlineStatus.badgeClassName : "text-slate-600"}`}>{remainingLabel}</span>
                        </dd>
                        <DateLabel full="相続開始日" short="開始" />
                        <dd className="min-w-0 text-muted-foreground"><DateWithEra date={c.dateOfDeath} /></dd>
                    </dl>
                </div>
            )
        },
    },
    // ── 第3列：フェーズと詳細進捗 ─────────────────────────────
    {
        accessorKey: "status",
        size: 132,
        header: "進捗",
        cell: ({ row }) => {
            const c = row.original
            return <ProgressSummary caseData={c} />
        },
    },
    // ── 第4列：担当・リレーション ──────────────────────────────
    {
        id: "assignee",
        size: 100,
        header: "担当",
        cell: ({ row }) => <AssigneeSummary caseData={row.original} />,
    },
    // ── 第5列：報酬・売上管理 ──────────────────────────────────
    {
        id: "amount",
        size: 124,
        header: "売上",
        cell: ({ row }) => <AmountSummary caseData={row.original} />,
    },
    // ── 第6列：補足と年度 ──────────────────────────────────────
    {
        id: "paymentDates",
        size: 120,
        header: () => <span>請求・入金日</span>,
        cell: ({ row }) => (
            <div className="space-y-1 text-xs tabular-nums">
                <div><span className="mr-1 text-muted-foreground">請求</span>{row.original.billedDate ? formatSlashDate(row.original.billedDate) : "未入力"}</div>
                <div><span className="mr-1 text-muted-foreground">入金</span>{row.original.paidDate ? formatSlashDate(row.original.paidDate) : "未入力"}</div>
            </div>
        ),
    },
    {
        accessorKey: "summary",
        size: 120,
        header: () => <span className="inline-flex items-center h-8">特記事項</span>,
        cell: ({ row }) => {
            const c = row.original
            const hasMemo = c.hasMemo
            return (
                <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-medium text-foreground" title={c.summary || undefined}>{c.summary || "-"}</span>
                        {hasMemo && <button type="button" onClick={() => onPreview(c)} title="メモを確認" aria-label={`${c.deceasedName}様のメモを確認`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-ring"><FileText className="h-4 w-4" /></button>}
                    </div>
                    {showFiscalYear && <div className="mt-0.5 text-[11px] text-muted-foreground">{c.fiscalYear}年度</div>}
                </div>
            )
        },
    },
    ]
}
