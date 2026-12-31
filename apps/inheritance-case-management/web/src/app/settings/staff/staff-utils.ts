import { normalizePersonSearchText } from "@/lib/person-search"
import type { Assignee, Department } from "@/types/shared"

export type StaffGroup = { dept: Department | null; members: Assignee[] }

export function getGroupedAssignees({
    assignees,
    activeDepts,
    showInactive,
    filterDept,
    searchQuery = "",
}: {
    assignees: Assignee[]
    activeDepts: Department[]
    showInactive: boolean
    filterDept: string
    /** 氏名・フリガナ・社員ID。空白とひらがな/カタカナの違いは問わない。 */
    searchQuery?: string
}): StaffGroup[] {
    const query = normalizePersonSearchText(searchQuery)
    const visibleAssignees = assignees.filter(a =>
        (showInactive || a.active) &&
        (!query || [a.name, a.nameKana, a.employeeId].some(value => normalizePersonSearchText(value ?? "").includes(query))),
    )
    const deptFiltered = filterDept
        ? visibleAssignees.filter(a => filterDept === "none" ? !a.departmentId : a.departmentId === Number(filterDept))
        : visibleAssignees

    const deptOrder = filterDept
        ? (filterDept === "none" ? [null] : activeDepts.filter(d => d.id === Number(filterDept)))
        : [...activeDepts, null]

    const groups: StaffGroup[] = []
    for (const dept of deptOrder) {
        const deptObj = dept && typeof dept === "object" ? dept : null
        const members = deptFiltered
            .filter(a => deptObj ? a.departmentId === deptObj.id : !a.departmentId)
            .sort((a, b) => (a.employeeId || "999").localeCompare(b.employeeId || "999") || a.name.localeCompare(b.name))
        if (members.length > 0 || (deptObj && !filterDept && !query)) {
            groups.push({ dept: deptObj, members })
        }
    }

    return groups
}
