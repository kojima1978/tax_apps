import { Clock, AlertTriangle, CheckCircle, CalendarPlus, CalendarCheck } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { KPICardFilterKey, KPIData } from "@/lib/kpi-utils"

// key は件数の項目であり、押したときの絞り込みの種類でもある
const KPI_CARD_DEFS: readonly {
    key: KPICardFilterKey
    label: string
    icon: LucideIcon
    color: string
}[] = [
    { key: "ongoing", label: "進行中", icon: Clock, color: "border-blue-200 bg-blue-50 text-blue-700" },
    { key: "deadlineOverdue", label: "期限超過", icon: AlertTriangle, color: "border-red-200 bg-red-50 text-red-700" },
    { key: "deadlineSoon", label: "14日以内", icon: AlertTriangle, color: "border-amber-200 bg-amber-50 text-amber-800" },
    { key: "completed", label: "完了", icon: CheckCircle, color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    { key: "addedThisMonth", label: "当月追加", icon: CalendarPlus, color: "border-blue-200 bg-blue-50 text-blue-700" },
    { key: "completedThisMonth", label: "当月完了", icon: CalendarCheck, color: "border-emerald-200 bg-emerald-50 text-emerald-700" },
]

interface KPICardsProps {
    data: KPIData
    scopeLabel: string
    activeFilter?: KPICardFilterKey | null
    onFilterClick?: (filter: KPICardFilterKey) => void
}

export function KPICards({ data, scopeLabel, activeFilter, onFilterClick }: KPICardsProps) {
    return (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 border-b pb-1 sm:pb-2">
            <div className="grid w-full grid-cols-3 gap-1 sm:flex sm:w-auto sm:flex-wrap">
            {KPI_CARD_DEFS.map(({ key, label, icon: Icon, color }) => {
                const isActive = activeFilter === key
                // 0件は目立たせず、対応の要るものだけ色で残す
                const isMuted = data[key] === 0 && !isActive
                const className = [
                    "flex min-h-11 items-center justify-center gap-2 rounded-lg border bg-white px-2 py-2 sm:px-3 text-left transition-colors",
                    onFilterClick ? "cursor-pointer hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" : "",
                    isActive ? color + " ring-2 ring-inset ring-current" : "border-slate-200",
                ].filter(Boolean).join(" ")

                const content = (
                    <>
                        <div className={`hidden rounded p-1 sm:block ${isMuted ? "bg-slate-100 text-slate-400" : color}`}>
                            <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex min-w-0 items-baseline gap-1 sm:gap-2">
                            <span className={`whitespace-nowrap text-xs sm:text-sm ${isMuted ? "text-slate-500" : ""}`}>{label}</span>
                            <span className={`whitespace-nowrap text-sm tabular-nums sm:text-base ${isMuted ? "text-slate-500" : `font-bold ${color.split(" ").at(-1)}`}`}>{data[key]}件</span>
                        </div>
                    </>
                )

                if (onFilterClick) {
                    return (
                        <button
                            key={key}
                            type="button"
                            className={className}
                            onClick={() => onFilterClick(key)}
                            aria-pressed={isActive}
                            aria-label={`${label} ${data[key]}件で絞り込み${isActive ? "（選択中）" : ""}`}
                            title={`${label}で絞り込み`}
                        >
                            {content}
                        </button>
                    )
                }

                return (
                    <div key={key} className={className}>
                        {content}
                    </div>
                )
            })}
            </div>
            <span className="pt-1.5 text-xs sm:py-2 text-slate-500" title="検索・年度などの基本条件に一致する総件数です。終了案件を含み、上の状態・期限の選択では変わりません。">
                {scopeLabel} · 集計対象 {data.total}件（終了含む）
            </span>
        </div>
    )
}
