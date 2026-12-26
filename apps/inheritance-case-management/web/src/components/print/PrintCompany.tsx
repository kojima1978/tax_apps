import { getContactLine, getFullAddress, type CompanyInfo } from "@/shared/staff-directory/company"

/** お客様に渡す紙の差出人（社員台帳の会社）。住所・電話が台帳に無い会社は会社名だけになる */
export function PrintCompany({ company }: { company: CompanyInfo }) {
    const contact = [getFullAddress(company), getContactLine(company)].filter(Boolean).join("　")
    return (
        <div className="print-company">
            <p className="print-company-name">{company.name}</p>
            {contact && <p>{contact}</p>}
        </div>
    )
}
