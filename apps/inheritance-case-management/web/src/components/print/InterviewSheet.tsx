import type { ReactNode } from "react"
import { createPortal } from "react-dom"
import { formatWareki } from "@/lib/japanese-era"
import { formatScheduleTiming, scheduleDeadline } from "@/lib/schedule-plan"
import { useCompanyInfo, type CompanyInfo } from "@/shared/staff-directory/company"
import { PrintCompany } from "./PrintCompany"

/** ご相談に来られた方 */
export interface InterviewVisitor {
    name: string
    relationship: string
    phone: string
    address: string
}

export const EMPTY_VISITOR: InterviewVisitor = { name: "", relationship: "", phone: "", address: "" }

/** 案件と印刷前の画面から分かっていること。空の欄は手書き用に空けて刷る */
export interface InterviewSheetData {
    meetingDate: string
    visitor: InterviewVisitor
    deceasedName: string
    deceasedNameKana: string
    dateOfDeath: string
    assigneeName: string
    heirs: readonly { name: string; relationship: string; dateOfBirth: string }[]
}

export const EMPTY_INTERVIEW_DATA: InterviewSheetData = { meetingDate: "", visitor: EMPTY_VISITOR, deceasedName: "", deceasedNameKana: "", dateOfDeath: "", assigneeName: "", heirs: [] }

/** ご家族の表の行数。登録済みの人が多いときは、書き足せる空の行を1つ残す */
const FAMILY_ROWS = 6

/** ご希望のご連絡の方法。選択肢に無いサービスは、最後のかっこに名前を書いてもらう */
const CONTACT_METHODS = ["電話", "メール", "郵送", "LINE", "SMS", "そのほか（　　　　　　　　）"]

const FAMILY_SITUATIONS = ["養子がいる", "先に亡くなった子がいる", "前の結婚での子がいる", "相続放棄を考えている人がいる"]

/** 「ある・ない・分からない」に印を付けてもらう確認事項。左が見出し、右は書いてもらうことの案内 */
const CHECK_GROUPS = [
    {
        title: "財産",
        memo: "どこに・およその額など",
        rows: [
            ["預貯金・現金", "銀行名"],
            ["土地・建物", "所在地、貸している・お住まいなど"],
            ["株式・投資信託・国債など", "証券会社名"],
            ["生命保険・死亡退職金", "保険会社・勤め先"],
            ["会社の株式・個人事業の財産", "会社名・事業の内容"],
            ["ご家族名義で、亡くなられた方が管理していた預金など", "どなたの名義か"],
            ["そのほか（自動車・貴金属・貸したお金・海外の財産など）", ""],
        ],
    },
    {
        title: "借入金・葬儀の費用",
        memo: "借入先・およその額など",
        rows: [
            ["借入金・未払いの税金や医療費", ""],
            ["葬儀の費用の支払い", "どなたが支払ったか"],
        ],
    },
    {
        title: "過去の贈与・相続",
        memo: "どなたに・いつ・およその額",
        rows: [
            ["亡くなる前7年以内の贈与", ""],
            ["相続時精算課税を使った贈与", ""],
            ["住宅・教育・結婚などの資金の贈与", ""],
            ["10年以内に、亡くなられた方が財産を相続したこと", "どなたから"],
        ],
    },
] as const

const DOCUMENTS = [
    "戸籍謄本", "通帳・残高証明書", "固定資産税の通知書", "証券会社の報告書", "生命保険の支払通知書", "借入金の明細",
    "葬儀の領収書", "過去の確定申告書・贈与税の申告書", "遺言書",
]

const Choices = ({ items }: { items: readonly string[] }) => <>{items.map(item => <span key={item} className="interview-print-choice">{item}</span>)}</>

/** 見出しと記入欄を並べた枠。value が空なら書き込めるように空けておく */
const Fields = ({ rows }: { rows: readonly { label: string; value?: ReactNode; wide?: boolean }[] }) => (
    <dl className="interview-print-fields">
        {rows.map(row => <div key={row.label} className={row.wide ? "interview-print-wide" : undefined}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
)

/** 初回面談で一緒に確かめる紙（A4 縦2枚。1枚目はご家族、2枚目は財産） */
export function InterviewSheetPages({ company, data }: { company: CompanyInfo; data: InterviewSheetData }) {
    const { visitor } = data
    const deadline = scheduleDeadline(data.dateOfDeath)
    const familyRows = Array.from({ length: Math.max(FAMILY_ROWS, data.heirs.length + 1) }, (_, index) => data.heirs[index])
    return (
        <section className="interview-print-report">
            <div className={familyRows.length > FAMILY_ROWS ? "interview-print-page interview-print-compact" : "interview-print-page"}>
                <PrintCompany company={company} />
                <h1>初回面談シート</h1>
                <p className="interview-print-lead">相続税の申告に必要なことを、一緒に確かめるための用紙です。分かるところだけで結構です。</p>
                <Fields rows={[{ label: "面談日", value: formatScheduleTiming(data.meetingDate) }, { label: "担当", value: data.assigneeName }]} />

                <h2>1. ご相談に来られた方</h2>
                <Fields rows={[
                    { label: "お名前", value: visitor.name && `${visitor.name} 様` }, { label: "続柄", value: visitor.relationship },
                    { label: "お電話", value: visitor.phone }, { label: "メール" },
                    { label: "ご住所", value: visitor.address, wide: true },
                    { label: "ご連絡の方法", value: <Choices items={CONTACT_METHODS} />, wide: true },
                ]} />

                <h2>2. 亡くなられた方</h2>
                <Fields rows={[
                    { label: "お名前", value: data.deceasedName && <>{data.deceasedNameKana && <small>{data.deceasedNameKana}</small>}{data.deceasedName} 様</> },
                    { label: "生年月日" },
                    { label: "亡くなられた日", value: formatWareki(data.dateOfDeath) },
                    { label: "申告と納付の期限", value: deadline ? formatWareki(deadline) : <small>亡くなったことを知った日の翌日から10か月以内</small> },
                    { label: "最後のご住所", wide: true },
                    { label: "お仕事", value: <Choices items={["会社員", "会社役員", "自営業", "不動産の賃貸", "年金・無職"]} />, wide: true },
                    { label: "毎年の確定申告", value: <Choices items={["していた", "していない", "分からない"]} />, wide: true },
                ]} />

                <h2>3. ご家族（相続人になる方）</h2>
                <table>
                    <colgroup>{["32%", "15%", "25%", "28%"].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                    <thead><tr>{["お名前", "続柄", "生年月日", "当てはまるもの"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                    <tbody>{familyRows.map((heir, index) => (
                        <tr key={index}>
                            <td>{heir?.name}</td><td>{heir?.relationship}</td><td>{formatWareki(heir?.dateOfBirth)}</td>
                            <td><Choices items={["同居", "障害がある"]} /></td>
                        </tr>
                    ))}</tbody>
                </table>
                <p className="interview-print-line"><Choices items={FAMILY_SITUATIONS} /></p>

                <h2>4. 遺言と、遺産の分け方</h2>
                <Fields rows={[
                    { label: "遺言書", value: <><Choices items={["ある（公正証書）", "ある（自筆）", "ない", "分からない"]} /><small>封をした遺言書は、開けずにそのままお持ちください。</small></>, wide: true },
                    { label: "遺産の分け方", value: <Choices items={["決まっている", "話し合い中", "これから"]} />, wide: true },
                ]} />
            </div>

            <div className="interview-print-page">
                <h2>5. 財産・借入金・贈与</h2>
                <table>
                    <colgroup>{["36%", "30%", "34%"].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                    {CHECK_GROUPS.map(group => (
                        <tbody key={group.title}>
                            <tr className="interview-print-group"><th>{group.title}</th><th>当てはまるもの</th><th>{group.memo}</th></tr>
                            {group.rows.map(([label, hint]) => (
                                <tr key={label}><td>{label}</td><td><Choices items={["ある", "ない", "不明"]} /></td><td className="interview-print-hint">{hint}</td></tr>
                            ))}
                        </tbody>
                    ))}
                </table>

                <h2>6. 気がかりなこと・ご要望</h2>
                <div className="interview-print-free" />

                <h2>7. 次回までに</h2>
                <Fields rows={[
                    { label: "次回の日時", wide: true },
                    { label: "ご用意の資料", value: <Choices items={DOCUMENTS} />, wide: true },
                ]} />
            </div>
        </section>
    )
}

/** 紙面を body 直下に置く（printReport がほかの要素を消して、これだけを刷る）。会社は選んであるものを載せる */
export function InterviewSheet({ data }: { data: InterviewSheetData }) {
    const { company } = useCompanyInfo()
    return createPortal(<InterviewSheetPages company={company} data={data} />, document.body)
}
