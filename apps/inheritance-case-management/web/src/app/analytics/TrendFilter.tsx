"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { ALL_DEPARTMENTS_VALUE, getCurrentMonth } from "./analytics-view-state"
import { shiftMonth } from "./trend-utils"

interface TrendFilterProps {
    baseMonth: string
    onBaseMonthChange: (value: string) => void
    departmentOptions: string[]
    selectedDepartment: string
    onDepartmentChange: (value: string) => void
}

const FIELD = "h-11 min-w-0 rounded-lg border bg-white px-2 text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:px-3"
const BUTTON = "inline-flex h-11 shrink-0 items-center justify-center rounded-lg border bg-white hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-40"

/** 年計表の基準月と部門。ほかのタブの対象年度と同じ場所に、同じ1行の高さで出す（スマホでも折り返さない） */
export function TrendFilter({ baseMonth, onBaseMonthChange, departmentOptions, selectedDepartment, onDepartmentChange }: TrendFilterProps) {
    const currentMonth = getCurrentMonth()
    return <div className="flex items-center gap-2 text-sm text-slate-600 sm:gap-4">
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <label htmlFor="annual-base-month" className="sr-only sm:not-sr-only">基準月</label>
            <button type="button" className={`${BUTTON} w-10 sm:w-11`} aria-label="基準月を1か月戻す" onClick={() => onBaseMonthChange(shiftMonth(baseMonth, -1))}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            <input id="annual-base-month" type="month" value={baseMonth} max={currentMonth} onChange={event => onBaseMonthChange(event.target.value)} className={`${FIELD} w-[8.25rem] sm:w-40`} />
            <button type="button" className={`${BUTTON} w-10 sm:w-11`} aria-label="基準月を1か月進める" disabled={baseMonth >= currentMonth} onClick={() => onBaseMonthChange(shiftMonth(baseMonth, 1))}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={`${BUTTON} px-3 max-sm:hidden`} disabled={baseMonth === currentMonth} onClick={() => onBaseMonthChange(currentMonth)}>当月</button>
        </div>
        <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
            <span className="sr-only shrink-0 sm:not-sr-only">部門</span>
            <select value={selectedDepartment} onChange={event => onDepartmentChange(event.target.value)} className={`${FIELD} w-full sm:w-auto`}>
                <option value={ALL_DEPARTMENTS_VALUE}>全部門</option>
                {departmentOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
        </label>
    </div>
}
