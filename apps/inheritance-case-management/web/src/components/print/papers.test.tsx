import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { SchedulePaperSheet, type SchedulePaperProps } from "@/components/schedule/SchedulePaper"
import { FALLBACK_COMPANY, type CompanyInfo } from "@/shared/staff-directory/company"
import { EMPTY_INTERVIEW_DATA, InterviewSheetPages, type InterviewSheetData } from "./InterviewSheet"

/** 台帳で住所・電話が空の会社 */
const nameOnly: CompanyInfo = { ...FALLBACK_COMPANY, name: "見本事務所", postalCode: "", address: "", phone: "" }
const interview = (data: Partial<InterviewSheetData> = {}) => renderToStaticMarkup(<InterviewSheetPages company={FALLBACK_COMPANY} data={{ ...EMPTY_INTERVIEW_DATA, ...data }} />)
const familyRows = (html: string) => html.split("当てはまるもの</th></tr></thead><tbody>")[1].split("</tbody>")[0].split("<tr>").length - 1
const heir = (name: string) => ({ name, relationship: "長男", dateOfBirth: "1980-05-03" })

describe("初回面談シート", () => {
    it("お名前が分からないときは、期限を一般の決まりで示し、ほかは空けておく", () => {
        const html = interview()
        expect(html).toContain("10か月以内")
        expect(html).not.toContain(" 様")
        expect(html).not.toContain("令和")
        expect(familyRows(html)).toBe(6)
    })

    it("案件から刷ると、お名前・日付・期限・担当・相続人が入る", () => {
        const html = interview({ deceasedName: "見本　太郎", deceasedNameKana: "ミホン　タロウ", dateOfDeath: "2026-01-15", assigneeName: "担当　花子", heirs: [heir("見本　一郎")] })
        for (const text of ["見本　太郎 様", "ミホン　タロウ", "令和8年1月15日", "令和8年11月16日", "担当　花子", "見本　一郎", "長男", "昭和55年5月3日"]) expect(html).toContain(text)
        expect(html).not.toContain("10か月以内")
    })

    it("相続人が多いときも全員を載せ、書き足す行を1つ残す", () => {
        expect(familyRows(interview({ heirs: Array.from({ length: 8 }, (_, i) => heir(`相続人${i}`)) }))).toBe(9)
    })
})

describe("紙に載せる会社", () => {
    const sheets = (company: CompanyInfo) => [
        renderToStaticMarkup(<InterviewSheetPages company={company} data={EMPTY_INTERVIEW_DATA} />),
        ...(["draft", "final"] as const).map(kind => renderToStaticMarkup(
            <SchedulePaperSheet company={company} kind={kind} issueDate="2026-12-26" addressee="" deceasedName="" deadline="" assigneeName="" steps={[]} timings={[]} />)),
    ]

    it("面談シートと工程表のどちらにも、選んだ会社の名前・住所・電話が入る", () => {
        for (const html of sheets(FALLBACK_COMPANY)) {
            for (const text of [FALLBACK_COMPANY.name, `〒${FALLBACK_COMPANY.postalCode}`, `TEL ${FALLBACK_COMPANY.phone}`]) expect(html).toContain(text)
        }
    })

    it("住所と電話が台帳に無い会社は、会社名だけにする", () => {
        for (const html of sheets(nameOnly)) {
            expect(html).toContain('<div class="print-company"><p class="print-company-name">見本事務所</p></div>')
        }
    })
})

describe("工程表の空欄", () => {
    const blank: SchedulePaperProps = { kind: "draft", issueDate: "2026-12-26", addressee: "", deceasedName: "", deadline: "", assigneeName: "", steps: [], timings: [] }
    const blanks = (props: SchedulePaperProps) => renderToStaticMarkup(<SchedulePaperSheet company={FALLBACK_COMPANY} {...props} />).split("schedule-print-blank").length - 1

    it("ご相談用は、宛先・被相続人・期限・担当を手書きの下線にする", () => {
        expect(blanks(blank)).toBe(4)
        expect(blanks({ ...blank, addressee: "見本　一郎 様", deceasedName: "見本　太郎" })).toBe(2)
    })

    it("書き込み欄の2枚目が付くのは、ご相談用だけ", () => {
        expect(renderToStaticMarkup(<SchedulePaperSheet company={FALLBACK_COMPANY} {...blank} />)).toContain("ご希望をお聞かせください")
        expect(renderToStaticMarkup(<SchedulePaperSheet company={FALLBACK_COMPANY} {...blank} kind="final" />)).not.toContain("ご希望をお聞かせください")
    })

    it("決まった工程表は、空の行を省く", () => {
        const html = renderToStaticMarkup(<SchedulePaperSheet company={FALLBACK_COMPANY} {...blank} kind="final" addressee="見本　一郎 様" />)
        expect(html).not.toContain("schedule-print-blank")
        expect(html).not.toContain("<dt>")
    })
})
