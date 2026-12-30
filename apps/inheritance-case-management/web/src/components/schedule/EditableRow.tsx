import { useEffect, useRef, type ReactNode } from "react"
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/Button"

// 工程表（お客様用）・工程メモ（社内用）・標準工程の3画面で、行の見せ方と操作をそろえるための部品

interface EditableRowListProps {
    /** 一覧の先頭に置く、並びに含めない行（宛先と日付など） */
    header?: ReactNode
    /** 行（li） */
    children: ReactNode
}

/** 行をまとめる枠。1件ずつ枠で囲まず、1つの枠の中を線で区切る */
export function EditableRowList({ header, children }: EditableRowListProps) {
    return (
        <div className="overflow-clip rounded-lg border bg-white">
            {header}
            <ol className={`divide-y ${header ? "border-t" : ""}`}>{children}</ol>
        </div>
    )
}

// 一覧の枠で切れないよう、選択中の線は内側に引く
const INNER_OUTLINE = "focus-visible:!outline-offset-[-2px]"

interface EditableRowProps {
    /** 何を直す行か（読み上げ用） */
    name: string
    isOpen: boolean
    onToggle: () => void
    /** 閉じているときに見せる中身 */
    summary: ReactNode
    /** 並べ替えのつまみ（SortableRow が渡す）。左端に置く */
    handle?: ReactNode
    /** 開かずに押せるボタン */
    action?: ReactNode
    /** 開いたときに出す入力欄 */
    children: ReactNode
    /** 今の回・次の予定など、目を留めてほしい行 */
    isHighlighted?: boolean
    /** 並べ替えのある画面で渡す。開いたまま位置が変わったときも、行を見えるところに出す */
    position?: number
}

/** ふだんは要点を1行で見せ、押した行だけ入力欄を開く */
export function EditableRow({ name, isOpen, onToggle, summary, handle, action, children, isHighlighted = false, position }: EditableRowProps) {
    const ref = useRef<HTMLDivElement>(null)
    // 上の行が閉じて位置がずれても、開いた行が見えるところに来るようにする
    useEffect(() => {
        const row = ref.current
        if (!isOpen || !row) return
        // 画面より長い行は "nearest" だと動かないことがあり、先頭が上の固定の帯に隠れたままになる
        const isTopHidden = row.getBoundingClientRect().top < parseFloat(getComputedStyle(row).scrollMarginTop)
        row.scrollIntoView({ block: isTopHidden ? "start" : "nearest" })
    }, [isOpen, position])
    return (
        <div ref={ref} className={`scroll-mb-24 scroll-mt-28 lg:scroll-mt-20 border-l-4 ${isOpen ? "!border-l-blue-600" : isHighlighted ? "!border-l-blue-50" : "!border-l-transparent"}`}>
            <div className={`flex ${isHighlighted ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                {handle}
                <button type="button" aria-expanded={isOpen} aria-label={`${name}を${isOpen ? "たたむ" : "直す"}`} onClick={onToggle}
                    className={`flex min-w-0 flex-1 flex-col justify-start py-3 text-left text-sm sm:justify-center sm:py-2.5 sm:pr-3 ${handle ? "" : "pl-2"} ${INNER_OUTLINE}`}>
                    {summary}
                </button>
                {/* 狭い画面では1行目の右に「直す」、2行目の右に押せるボタンをそろえて並べる */}
                <div className="flex shrink-0 flex-col-reverse items-end justify-end sm:flex-row sm:items-center">
                    {action && <div className="pb-2 pr-3 sm:p-0">{action}</div>}
                    {/* 左の行と同じ働き。開かずに押せるボタンの有無で位置がずれないよう、いつも右端に置く */}
                    <button type="button" tabIndex={-1} aria-hidden="true" onClick={onToggle}
                        className="inline-flex min-h-11 w-20 items-center justify-end gap-1 pr-3 text-sm font-medium text-blue-700 sm:self-stretch">
                        {isOpen ? "たたむ" : "直す"}<ChevronDown className={`h-4 w-4 ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                </div>
            </div>
            {isOpen && <div className="border-t pb-4 pl-2 pr-3 pt-3">{children}</div>}
        </div>
    )
}

const BADGE_TONES = { blue: "bg-blue-100 text-blue-800", amber: "bg-amber-100 text-amber-900", slate: "bg-slate-200 text-slate-800" }

export interface RowBadge {
    label: string
    tone: keyof typeof BADGE_TONES
}

interface RowSummaryProps {
    /** 「第N回」。どの回でもない行は空文字 */
    round: string
    /** 時期。時期を持たない画面では渡さない */
    timing?: string
    /** 時期が空のときの注意 */
    missingTiming?: string
    title: string
    badges?: readonly (RowBadge | false | null | undefined)[]
    /** 下に添える控え。長いものは2行まで見せる */
    note?: string
}

/** 閉じた行の中身。どの画面でも「回・時期・内容・印」の順に並べる */
export function RowSummary({ round, timing, missingTiming, title, badges = [], note }: RowSummaryProps) {
    const shownTiming = timing || missingTiming
    // 時期を挟まない画面では、狭い画面でも回と内容を1行に収める
    const titleLayout = timing === undefined ? "min-w-0" : "order-last w-full sm:order-none sm:w-auto"
    return (
        <>
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:gap-x-4">
                <span className={`font-semibold sm:inline sm:w-14 ${round ? "" : "hidden"}`}>{round}</span>
                {timing !== undefined && (
                    <span className={`sm:inline sm:w-44 ${shownTiming ? "" : "hidden"} ${timing ? "text-slate-600" : "text-amber-800"}`}>{shownTiming}</span>
                )}
                <span className={`${titleLayout} break-words font-semibold ${title.trim() ? "" : "text-amber-800"}`}>{title.trim() || "内容が未入力"}</span>
                {badges.map(badge => badge && <span key={badge.label} className={`order-last rounded px-1.5 text-xs sm:order-none ${BADGE_TONES[badge.tone]}`}>{badge.label}</span>)}
            </span>
            {note && <span className="mt-1 line-clamp-2 whitespace-pre-line break-words text-xs text-slate-600">{note}</span>}
        </>
    )
}

interface RowActionsProps {
    name: string
    /** 並べ替えできる画面だけ渡す。続けて押してもボタンの位置がずれないよう、上端・下端では隠さず押せなくする */
    move?: { index: number; count: number; onMove: (to: number) => void }
    canRemove?: boolean
    onRemove: () => void
    /** その画面だけの操作（左に並ぶ） */
    children?: ReactNode
}

/** 開いた行の下に並べる操作。並べ替えと削除は、どの画面でも右端に置く */
export function RowActions({ name, move, canRemove = true, onRemove, children }: RowActionsProps) {
    return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
            {children}
            <div className="ml-auto flex flex-wrap items-center">
                {move && <>
                    <Button type="button" variant="ghost" size="sm" aria-label={`${name}を上へ`} disabled={move.index === 0} onClick={() => move.onMove(move.index - 1)}>
                        <ChevronUp className="mr-1 h-4 w-4" />上へ
                    </Button>
                    <Button type="button" variant="ghost" size="sm" aria-label={`${name}を下へ`} disabled={move.index === move.count - 1} onClick={() => move.onMove(move.index + 1)}>
                        <ChevronDown className="mr-1 h-4 w-4" />下へ
                    </Button>
                </>}
                {canRemove && <Button type="button" variant="ghost" size="sm" aria-label={`${name}を削除`} onClick={onRemove}>
                    <Trash2 className="mr-1 h-4 w-4" />削除
                </Button>}
            </div>
        </div>
    )
}
