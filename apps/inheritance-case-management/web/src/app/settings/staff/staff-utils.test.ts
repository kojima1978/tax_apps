import { describe, expect, it } from "vitest"
import type { Assignee, Department } from "@/types/shared"
import { getGroupedAssignees } from "./staff-utils"

const departments = [{ id: 1, name: "第一課" }, { id: 2, name: "第二課" }] as Department[]
const assignees = [
    { id: 1, name: "架空　太郎", nameKana: "カクウ　タロウ", employeeId: "001", active: true, departmentId: 1 },
    { id: 2, name: "見本　花子", nameKana: null, employeeId: "002", active: true, departmentId: 2 },
    { id: 3, name: "架空　次郎", nameKana: "カクウ　ジロウ", employeeId: "003", active: false, departmentId: 1 },
] as Assignee[]

const search = (searchQuery: string, showInactive = false, filterDept = "") =>
    getGroupedAssignees({ assignees, activeDepts: departments, showInactive, filterDept, searchQuery })
        .flatMap(group => group.members.map(member => member.id))

describe("担当者の検索", () => {
    it("氏名は空白を問わず、フリガナはひらがなでも、社員IDでも見つかる", () => {
        expect(search("架空太郎")).toEqual([1])
        expect(search("かくうたろう")).toEqual([1])
        expect(search("002")).toEqual([2])
    })

    it("退職者は「退職者も表示」のときだけ出る", () => {
        expect(search("架空")).toEqual([1])
        expect(search("架空", true)).toEqual([1, 3])
    })

    it("部署の絞り込みと重ねて効く", () => {
        expect(search("架空", false, "2")).toEqual([])
    })

    it("検索中は、該当者のいない部署を出さない", () => {
        const groups = getGroupedAssignees({ assignees, activeDepts: departments, showInactive: false, filterDept: "", searchQuery: "見本" })
        expect(groups.map(group => group.dept?.id)).toEqual([2])
    })
})
