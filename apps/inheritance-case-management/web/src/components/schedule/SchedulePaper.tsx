import { createPortal } from "react-dom"
import { PrintCompany } from "@/components/print/PrintCompany"
import { formatWareki } from "@/lib/japanese-era"
import { formatScheduleTiming, isMonthlySchedule, resolveSchedulePlan, SCHEDULE_SIDES, scheduleStepTitle, scheduleTasks, type ScheduleStep } from "@/lib/schedule-plan"
import { useCompanyInfo, type CompanyInfo } from "@/shared/staff-directory/company"

/** 刷る紙。draft はお客様と相談するための案（ご希望を書き込む欄つき）、final は決まった工程表 */
export type PaperKind = "draft" | "final"

/** ご相談用の紙の2枚目で、書き込んでもらう欄 */
const WISHES = ["お打ち合わせの場所", "ご都合のよい曜日・時間", "気がかりなこと・ご要望"]

export interface SchedulePaperProps {
    kind: PaperKind
    issueDate: string
    /** 空なら、手書きで名前を入れる下線にする */
    addressee: string
    /** 被相続人・期限・担当が空のとき、ご相談用は手書きの下線、決まった工程表は行ごと省く */
    deceasedName: string
    deadline: string
    assigneeName: string
    steps: readonly ScheduleStep[]
    /** 初回の月（YYYY-MM）。各回の時期はここから決まる */
    startMonth: string
    /** 「今回」の回の位置。ご相談用には刷らない */
    currentIndex?: number
}

/** ご相談用の1枚目で、各回の行が分け合う高さ（mm）。回数が少ないほど、書き込む余白が広くなる */
const DRAFT_ROWS_HEIGHT = 150

const Blank = () => <span className="schedule-print-blank" />

/** ご相談用で、時期の目安の下に置く決定した日付。決まっていなければ、その場で書き込める空欄にする */
const DecidedDate = ({ date }: { date?: string }) => (
    <p className="schedule-print-decided">{date ? <>決定 <b>{formatScheduleTiming(date)}</b></> : "決定　　　月　　　日（　）"}</p>
)

/** お客様に渡す工程表の紙面（A4 縦）。ご相談用は2枚で、1枚目が進め方の表、2枚目がご希望の書き込み欄 */
export function SchedulePaperSheet({ company, kind, issueDate, addressee, deceasedName, deadline, assigneeName, steps, startMonth, currentIndex = -1 }: SchedulePaperProps & { company: CompanyInfo }) {
    const isDraft = kind === "draft"
    // 相談の段階では、どこまで進んだかの印は刷らない
    const printedCurrentIndex = isDraft ? -1 : currentIndex
    const plan = resolveSchedulePlan(startMonth, steps)
    const isMonthly = isMonthlySchedule(plan.map(({ timing }) => timing))
    const summary = [
        { label: "被相続人", value: deceasedName, suffix: " 様" },
        { label: "申告と納付の期限", value: deadline && formatWareki(deadline), className: "schedule-print-deadline" },
        { label: "担当", value: assigneeName },
    ].filter(row => isDraft || row.value)

    return (
        <section className={`schedule-print-report${isDraft ? " schedule-print-draft" : ""}`}>
            <p className="schedule-print-date">{formatWareki(issueDate)}</p>
            <PrintCompany company={company} />
            <p className="schedule-print-addressee">{addressee || <><Blank /> 様</>}</p>
            <h1>相続税の申告までの{isDraft ? "進め方（ご相談用）" : "流れ"}</h1>
            <dl className="schedule-print-summary">
                {summary.map(row => (
                    <div key={row.label}>
                        <dt>{row.label}</dt>
                        <dd className={row.value ? row.className : undefined}>{row.value || <Blank />}{row.suffix}</dd>
                    </div>
                ))}
            </dl>
            {isDraft
                ? <p>これは進め方の一例です。回数・時期・内容は、ご希望をうかがいながら一緒に決めてまいります。申告と納付の期限だけは、法律で決まっています。</p>
                : <p>お打ち合わせは{isMonthly && "月1回、"}全{steps.length}回ほどを目安に進めてまいります。</p>}
            <table>
                <colgroup>{(isDraft ? ["9%", "27%", "19.5%", "24%", "20.5%"] : ["10%", "20%", "20%", "25%", "25%"]).map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
                <thead><tr>{(isDraft ? ["回", "時期の目安", "内容", SCHEDULE_SIDES[0].label, "ご希望・ご都合"] : ["回", "時期", "内容", ...SCHEDULE_SIDES.map(side => side.label)]).map(label => <th key={label}>{label}</th>)}</tr></thead>
                <tbody>
                    {steps.map((step, index) => (
                        <tr
                            key={step.id}
                            className={index === printedCurrentIndex ? "schedule-print-current" : undefined}
                            style={isDraft ? { height: `${DRAFT_ROWS_HEIGHT / steps.length}mm` } : undefined}
                        >
                            <th>第{index + 1}回{index === printedCurrentIndex && <span>今回</span>}</th>
                            <td>{isDraft
                                ? <>{formatScheduleTiming(plan[index].guide)}<DecidedDate date={step.decidedDate} /></>
                                : formatScheduleTiming(plan[index].timing)}</td>
                            <td className="schedule-print-title">{scheduleStepTitle(step, index)}</td>
                            {SCHEDULE_SIDES.map(side => isDraft && side.key === "office" ? <td key={side.key} /> : (
                                <td key={side.key}>{scheduleTasks(step, side.key).map((task, at) => <p key={at} className="schedule-print-task">{task}</p>)}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
            {isDraft
                ? <div className="schedule-print-wishes">
                    <h2>ご希望をお聞かせください</h2>
                    <p>決まっていないところは、空けたままで結構です。</p>
                    <dl>{WISHES.map(wish => <div key={wish}><dt>{wish}</dt><dd /></div>)}</dl>
                </div>
                : <p className="schedule-print-note">回数と時期は目安です。ご都合やお話し合いの進み具合に合わせて変えられますので、いつでもご相談ください。</p>}
        </section>
    )
}

/** 紙面を body 直下に置く（printReport がほかの要素を消して、これだけを刷る）。会社は選んであるものを載せる */
export function SchedulePaper(props: SchedulePaperProps) {
    const { company } = useCompanyInfo()
    return createPortal(<SchedulePaperSheet {...props} company={company} />, document.body)
}
