"use client"

import { Label } from "@/components/ui/Label"
import { SelectField } from "@/components/ui/SelectField"
import { useCompanyInfo } from "@/shared/staff-directory/company"

/** 紙に載せる会社を社員台帳から選ぶ欄。選んだ会社はこのパソコンのブラウザーが覚えて、次に刷るときも使う */
export function CompanySelect({ id }: { id: string }) {
    const { company, companies, status, selectCompany } = useCompanyInfo()
    return (
        <div className="min-w-0 space-y-1.5">
            <Label htmlFor={id}>会社名</Label>
            <SelectField id={id} value={company.id ?? ""} disabled={status !== "ok"} onChange={event => selectCompany(Number(event.target.value))}>
                {companies.map(item => <option key={item.id ?? ""} value={item.id ?? ""}>{item.name}</option>)}
            </SelectField>
            {status === "fallback" && <p role="status" className="text-xs text-amber-800">社員台帳につながらないため、選び直せません。この会社名で印刷します。</p>}
        </div>
    )
}
