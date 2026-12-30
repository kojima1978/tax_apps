import { getDeadlineDate } from "@/lib/deadline-utils"
import { gregorianToWareki, formatWareki, isRealIsoDate } from "@/lib/japanese-era"

/**
 * お客様に渡す「おおまかな工程表」の中身。
 *
 * 選べる内容と会社の標準工程は ScheduleWork[] の並び1つで決まる（isStandard の内容を並び順に並べたものが標準工程）。
 * 設定の「標準工程」で直して DB（ScheduleStandard）に残す。まだ保存していないあいだは INITIAL_SCHEDULE_WORKS を使う。
 * お打ち合わせは月1回が基本で、案件ごとの変更は工程表の画面で行い、案件に保存する。
 */
export interface ScheduleWork {
    id: string
    title: string
    /** 標準工程に並べるか */
    isStandard: boolean
    /** お客様にしていただくこと・当事務所が行うこと */
    client: ScheduleWorkTask[]
    office: ScheduleWorkTask[]
}

/** 作業の候補。standard は内容を選んだときに最初から印が付くもの */
export interface ScheduleWorkTask {
    name: string
    standard: boolean
}

/** 設定に保存した標準工程。まだ保存していなければ works は初期の内容、updatedAt は null */
export interface ScheduleStandard {
    works: ScheduleWork[]
    updatedAt: string | null
}

/** 先頭から standardCount 件を標準の作業にする */
const tasks = (names: string[], standardCount: number): ScheduleWorkTask[] =>
    names.map((name, index) => ({ name, standard: index < standardCount }))

/**
 * 設定で直す前の、はじめの登録（設定の「初期の内容に戻す」もここに戻す）。
 * 資料は1回ではそろわないので、第1回から第3回まで資料のご用意を標準の作業に入れておく
 */
export const INITIAL_SCHEDULE_WORKS: readonly ScheduleWork[] = [
    {
        id: "kickoff", title: "初回のご説明", isStandard: false,
        client: tasks(["ご家族と財産の状況のお知らせ", "遺言書の有無のご確認", "ご契約の手続き"], 2),
        office: tasks(["申告の流れのご説明", "必要な資料のご案内", "お見積りのご提示"], 2),
    },
    {
        id: "documents", title: "資料集め", isStandard: true,
        client: tasks(["戸籍・通帳・保険などの資料のご用意", "不動産の資料のご用意", "過去の贈与の資料のご用意", "葬儀費用・債務の資料のご用意"], 1),
        office: tasks(["必要な資料のご案内", "内容の確認", "残高証明書などの取得のお手伝い"], 2),
    },
    {
        id: "final-income-tax", title: "準確定申告", isStandard: false,
        client: tasks(["亡くなった年の収入・医療費などの資料のご用意", "内容のご確認", "所得税の納付"], 2),
        office: tasks(["準確定申告書の作成", "準確定申告書の提出"], 2),
    },
    {
        id: "valuation", title: "財産の評価", isStandard: true,
        client: tasks(["追加の資料のご用意", "ご質問へのご回答", "土地・建物の現地確認のお立ち会い"], 2),
        office: tasks(["届いた資料の確認", "土地・株式などの評価", "財産の一覧の作成", "土地・建物の現地確認", "預貯金の動きの確認"], 3),
    },
    {
        id: "division", title: "分け方の話し合い", isStandard: true,
        client: tasks(["残りの資料のご用意", "ご家族での話し合い", "分け方のご希望のお知らせ"], 2),
        office: tasks(["届いた資料の確認", "税額の試算とご説明", "分け方ごとの税額の比較", "次の相続を見すえたご説明"], 2),
    },
    {
        id: "agreement", title: "遺産分割協議書の作成", isStandard: false,
        client: tasks(["内容のご確認", "署名と実印の押印", "印鑑証明書のご用意"], 3),
        office: tasks(["遺産分割協議書の案の作成", "内容のご説明"], 2),
    },
    {
        id: "review", title: "申告書の確認", isStandard: true,
        client: tasks(["内容のご確認", "納税資金のご準備", "マイナンバーなどの確認書類のご用意"], 2),
        office: tasks(["申告書の作成とご説明", "納付書のご用意"], 1),
    },
    {
        id: "filing", title: "申告と納付", isStandard: true,
        client: tasks(["相続税の納付"], 1),
        office: tasks(["申告書の提出", "控えのお渡し", "お預かりした資料のご返却"], 2),
    },
    {
        id: "transfer", title: "名義変更の手続き", isStandard: false,
        client: tasks(["不動産の名義変更（相続登記）", "預貯金・株式などの名義変更や解約"], 2),
        office: tasks(["手続きのご案内", "司法書士など専門家のご紹介"], 1),
    },
    {
        id: "extra", title: "追加のお打ち合わせ", isStandard: false,
        client: tasks(["追加の資料やご質問へのご回答"], 1),
        office: tasks(["内容の確認とご説明"], 1),
    },
]

export type ScheduleSide = "client" | "office"

/** 作業の欄の見出し。だれが行うことかを、紙・画面・設定とも同じ言葉で書く */
export const SCHEDULE_SIDES: readonly { key: ScheduleSide; label: string }[] = [
    { key: "client", label: "お客様が行うこと" },
    { key: "office", label: "当事務所が行うこと" },
]

/**
 * 時期の目安。auto = 初回は「初回の月」、2回目からは前の回の翌月。
 * date は以前の保存にだけ残る形（日付は decidedDate に持つ。restoreScheduleSteps が移す）
 */
export type ScheduleTiming = { mode: "auto" } | { mode: "month" | "date"; value: string }

export interface ScheduleStep {
    id: string
    /** ScheduleWork の id。空文字は自由入力 */
    workId: string
    title: string
    /** 印を付けた作業 */
    client: string[]
    office: string[]
    /** 候補に無い作業（自由入力） */
    clientOther: string
    officeOther: string
    timing: ScheduleTiming
    /** お客様と決めた日（YYYY-MM-DD）。決まるまでは持たない */
    decidedDate?: string
}

/** 案件に保存する工程表の中身（発行日は毎回今日から始めるので持たない） */
export interface ScheduleContent {
    addressee: string
    /** 初回の月（YYYY-MM） */
    startMonth: string
    /** 「今回」の回の id */
    currentStepId: string
    steps: ScheduleStep[]
}

/** 時期を引くのに要る分だけ（編集中の工程表の受け渡し用） */
export type ScheduleDraft = Pick<ScheduleContent, "startMonth" | "steps">

export interface SavedSchedule extends ScheduleContent {
    updatedAt: string
}

/** おおまかな流れとして渡せる上限（作業が多いと印刷は2枚になる） */
export const MAX_SCHEDULE_STEPS = 10

/** 設定に登録できる内容と、お客様・当事務所それぞれの作業の上限 */
export const MAX_SCHEDULE_WORKS = 30
export const MAX_SCHEDULE_WORK_TASKS = 10

type Works = readonly ScheduleWork[]

/** 標準工程に並べる内容（並び順） */
export const standardScheduleWorks = (works: Works): ScheduleWork[] => works.filter(work => work.isStandard)

const findWork = (works: Works, workId: string) => works.find(work => work.id === workId)

/** その回の作業の候補。登録から外した作業も、保存済みの工程表で印が付いていれば後ろに残す */
export function scheduleTaskOptions(works: Works, step: Pick<ScheduleStep, "workId" | ScheduleSide>, side: ScheduleSide): string[] {
    const names = (findWork(works, step.workId)?.[side] ?? []).map(task => task.name)
    return [...names, ...step[side].filter(name => !names.includes(name))]
}

/** 内容を選び直した回。作業はその内容の標準に入れ替え、時期と決定した日付はそのまま。登録に無ければ自由入力の空の回にする */
export function chooseScheduleWork(works: Works, step: Pick<ScheduleStep, "id" | "timing" | "decidedDate">, workId: string): ScheduleStep {
    const work = findWork(works, workId)
    const standard = (side: ScheduleSide) => (work?.[side] ?? []).filter(task => task.standard).map(task => task.name)
    return {
        id: step.id, timing: step.timing, decidedDate: step.decidedDate, workId: work?.id ?? "", title: work?.title ?? "",
        client: standard("client"), office: standard("office"), clientOther: "", officeOther: "",
    }
}

export const createDefaultScheduleSteps = (works: Works): ScheduleStep[] =>
    standardScheduleWorks(works).map(({ id }) => chooseScheduleWork(works, { id, timing: { mode: "auto" } }, id))

/** 会社の標準工程に戻す。同じ回の決定した日付は、お客様との約束なので残す */
export const resetScheduleSteps = (works: Works, steps: readonly ScheduleStep[]): ScheduleStep[] =>
    createDefaultScheduleSteps(works).map(step => ({ ...step, decidedDate: steps.find(({ id }) => id === step.id)?.decidedDate }))

/** 以前の「日付を選ぶ」で保存した回は、その月を目安、その日を決定した日付にする */
function restoreTiming({ timing, decidedDate }: ScheduleStep): Pick<ScheduleStep, "timing" | "decidedDate"> {
    if (timing.mode === "month") return { timing: { mode: "month", value: timing.value }, decidedDate }
    if (timing.mode === "auto" || !timing.value) return { timing: { mode: "auto" }, decidedDate }
    return { timing: { mode: "month", value: timing.value.slice(0, 7) }, decidedDate: decidedDate ?? timing.value }
}

/**
 * 保存した回を画面の形に戻す。お渡しした紙と食い違わないよう、設定を後から変えても名前と作業は保存したまま残す。
 * 登録から消えた内容は自由入力として扱う
 */
export const restoreScheduleSteps = (works: Works, steps: readonly ScheduleStep[]): ScheduleStep[] => steps.map(step => ({
    id: step.id, ...restoreTiming(step),
    workId: findWork(works, step.workId)?.id ?? "", title: step.title,
    client: step.client, office: step.office, clientOther: step.clientOther, officeOther: step.officeOther,
}))

const chosenParts = (step: ScheduleStep) =>
    [step.workId, step.title, step.client, step.office, step.clientOther, step.officeOther, step.timing]

const isSameChoice = (a: readonly ScheduleStep[], b: readonly ScheduleStep[]) =>
    JSON.stringify(a.map(chosenParts)) === JSON.stringify(b.map(chosenParts))

/** 標準工程から変えていないか（内容・作業・時期の目安・並び）。決定した日付は、入れても標準のまま */
export const isDefaultSchedule = (works: Works, steps: readonly ScheduleStep[]): boolean =>
    isSameChoice(steps, createDefaultScheduleSteps(works))

/** その回の標準の内容（標準工程の回は登録の id を引き継ぐ）。足した回には無い */
export const standardScheduleStep = (works: Works, step: Pick<ScheduleStep, "id">): ScheduleStep | undefined =>
    createDefaultScheduleSteps(works).find(item => item.id === step.id)

/** 一覧の回に付ける印。標準のままなら null */
export function scheduleStepChange(works: Works, step: ScheduleStep): "追加" | "変更" | null {
    const standard = standardScheduleStep(works, step)
    if (!standard) return "追加"
    return isSameChoice([step], [standard]) ? null : "変更"
}

/** 作業の印を付け外しする。並びは付けた順ではなく候補の順 */
export function toggleScheduleTask(works: Works, step: ScheduleStep, side: ScheduleSide, task: string): ScheduleStep {
    const selected = step[side].includes(task) ? step[side].filter(item => item !== task) : [...step[side], task]
    return { ...step, [side]: scheduleTaskOptions(works, step, side).filter(item => selected.includes(item)) }
}

/** 紙に刷る作業（印を付けたもの＋自由入力） */
export const scheduleTasks = (step: ScheduleStep, side: ScheduleSide): string[] =>
    [...step[side], step[`${side}Other`].trim()].filter(Boolean)

/** 第1回の呼び名。初回連絡を第0回、初回面談を第1回と数える（工程メモと同じ数え方） */
export const FIRST_MEETING_NAME = "初回面談"

/** 画面・紙・工程メモに出す回の名前。第1回は「初回面談（資料集め）」のように、初回面談だと分かる形にする */
export function scheduleStepTitle(step: Pick<ScheduleStep, "title">, index: number): string {
    const title = step.title.trim()
    if (index > 0 || title.includes(FIRST_MEETING_NAME)) return title
    return title ? `${FIRST_MEETING_NAME}（${title}）` : FIRST_MEETING_NAME
}

/** 最後の回（申告と納付）の手前に1回足す（1回だけのときは初回面談の次）。「追加のお打ち合わせ」が設定から消えていれば自由入力の回にする */
export function addScheduleStep(works: Works, steps: readonly ScheduleStep[], id: string): ScheduleStep[] {
    if (steps.length >= MAX_SCHEDULE_STEPS) return [...steps]
    const at = Math.max(steps.length - 1, Math.min(steps.length, 1))
    return [...steps.slice(0, at), chooseScheduleWork(works, { id, timing: { mode: "auto" } }, "extra"), ...steps.slice(at)]
}

const monthIndex = (yearMonth: string): number | null => {
    if (!isRealIsoDate(`${yearMonth}-01`)) return null
    const [year, month] = yearMonth.split("-").map(Number)
    return year * 12 + month - 1
}

/** `2026-12` の n か月後を `YYYY-MM` で返す（読めない値は空文字） */
export function addYearMonths(yearMonth: string, months: number): string {
    const index = monthIndex(yearMonth)
    if (index === null) return ""
    const next = index + months
    return `${String(Math.floor(next / 12)).padStart(4, "0")}-${String((next % 12) + 1).padStart(2, "0")}`
}

/** `2027-01` → `令和9年1月ごろ` */
export function formatScheduleMonth(yearMonth: string): string {
    const wareki = gregorianToWareki(`${yearMonth}-01`)
    return wareki ? `${wareki.era.label}${wareki.eraYear}年${wareki.month}月ごろ` : ""
}

/** 1回分の時期。`YYYY-MM`（月だけ）か `YYYY-MM-DD`（日付まで）。未入力は空文字 */
export interface ResolvedTiming {
    /** 「前回の翌月」（第1回は「初回の月」）を選んだときの月。選ぶ前に何月か分かるよう、選択肢に添える */
    auto: string
    /** 時期の目安 */
    guide: string
    /** 予定として使う時期。決定した日付があればその日、無ければ目安 */
    timing: string
}

/** 各回の時期。途中の回の月や日付を決めると、後ろの auto の回もそこから月1回で続く（未入力なら飛ばさず1か月進める） */
export function resolveSchedulePlan(startMonth: string, steps: readonly ScheduleStep[]): ResolvedTiming[] {
    let next = startMonth
    return steps.map(({ timing, decidedDate }) => {
        const auto = addYearMonths(next, 0)
        const guide = timing.mode === "auto" ? auto : timing.value
        const resolved = decidedDate || guide
        next = addYearMonths(resolved.slice(0, 7) || next, 1)
        return { auto, guide, timing: resolved }
    })
}

/** 時期の目安で選べる月数（1年半。申告期限の10か月より後の手続きまで届く長さ） */
const MONTH_OPTION_COUNT = 18

/** 時期の目安の選択肢（初回の月から順に）。範囲の外の月を選んで保存してあれば、それも残す */
export function scheduleMonthOptions(startMonth: string, chosen: string): string[] {
    const months = Array.from({ length: MONTH_OPTION_COUNT }, (_, index) => addYearMonths(startMonth, index)).filter(Boolean)
    return formatScheduleMonth(chosen) && !months.includes(chosen) ? [...months, chosen].sort() : months
}

/** 各回の予定の時期だけ */
export const resolveScheduleTimings = (startMonth: string, steps: readonly ScheduleStep[]): string[] =>
    resolveSchedulePlan(startMonth, steps).map(({ timing }) => timing)

/** 毎月1回ずつ続いているか（紙に「月1回」と書けるか） */
export const isMonthlySchedule = (timings: readonly string[]): boolean =>
    timings.every((value, index) => index === 0 || value.slice(0, 7) === addYearMonths(timings[index - 1].slice(0, 7), 1))

const WEEKDAYS = "日月火水木金土"

/** `2027-01-15` → `（金）` */
export const weekdayMark = (isoDate: string): string => `（${WEEKDAYS[new Date(isoDate).getUTCDay()]}）`

/** `2027-01` → `令和9年1月ごろ`、`2027-01-15` → `令和9年1月15日（金）` */
export function formatScheduleTiming(value: string): string {
    if (value.length <= 7) return formatScheduleMonth(value)
    if (!isRealIsoDate(value)) return ""
    return `${formatWareki(value)}${weekdayMark(value)}`
}

/** a が b より後か。どちらかが月だけなら月で比べる */
const isAfter = (a: string, b: string) => {
    const length = Math.min(a.length, b.length)
    return a.slice(0, length) > b.slice(0, length)
}

/** 初回の月から見て、今日が何回目に当たるか（0 始まり）。最初の回より前・最後の回より後は端に寄せる */
export function currentScheduleIndex(startMonth: string, today: string, stepCount: number): number {
    const start = monthIndex(startMonth)
    const now = monthIndex(today.slice(0, 7))
    if (start === null || now === null) return 0
    return Math.min(Math.max(now - start, 0), Math.max(stepCount - 1, 0))
}

/** お客様に渡す紙に刷る申告期限（YYYY-MM-DD。画面と同じ計算）。相続開始日が無い・読めないときは空文字 */
export function scheduleDeadline(dateOfDeath: string | null | undefined): string {
    const date = (dateOfDeath ?? "").slice(0, 10)
    return isRealIsoDate(date) ? getDeadlineDate(date).toISOString().slice(0, 10) : ""
}

export interface ScheduleTimingWarning {
    /** 直す回（0 始まり）。その回の入力欄のそばにも出す */
    index: number
    message: string
}

/** 時期の注意（未入力・前後の入れ替わり・申告期限を過ぎる回） */
export function scheduleTimingWarnings(timings: readonly string[], deadline: string): ScheduleTimingWarning[] {
    const warnings: ScheduleTimingWarning[] = []
    timings.forEach((value, index) => {
        if (!formatScheduleTiming(value)) {
            warnings.push({ index, message: `第${index + 1}回の時期を入れてください。` })
            return
        }
        if (index > 0 && timings[index - 1] && isAfter(timings[index - 1], value)) {
            warnings.push({ index, message: `第${index + 1}回が第${index}回より前の時期になっています。` })
        }
    })
    const late = deadline ? timings.findIndex(value => value && isAfter(value, deadline)) : -1
    if (late >= 0) {
        warnings.push({
            index: late,
            message: `第${late + 1}回（${formatScheduleTiming(timings[late])}）が申告期限（${formatWareki(deadline)}）を過ぎます。申告より後の手続きでなければ、回数か時期を見直してください。`,
        })
    }
    return warnings
}

/** id の1件を overId の位置へ動かし、間の分を1つずつずらす。どちらかが無ければそのまま */
export function moveById<T extends { id: string }>(items: readonly T[], id: string, overId: string): T[] {
    const moving = items.find(item => item.id === id)
    const to = items.findIndex(item => item.id === overId)
    if (!moving || to < 0) return [...items]
    const rest = items.filter(item => item !== moving)
    return [...rest.slice(0, to), moving, ...rest.slice(to)]
}

/** 設定の内容を、同じまとまりの中で動かす（標準工程と「必要に応じて」は別々に並べて見せるので、間にある別のまとまりは動かさない） */
export function moveScheduleWork(works: Works, id: string, overId: string): ScheduleWork[] {
    const isStandard = findWork(works, id)?.isStandard
    const moved = moveById(works.filter(work => work.isStandard === isStandard), id, overId)
    return works.map(work => work.isStandard === isStandard ? moved.shift() ?? work : work)
}

/** 名前を入れなかった作業の欄を除く（空の欄が残っていても保存できるようにする） */
export const dropEmptyScheduleTasks = (works: Works): ScheduleWork[] => works.map(work => ({
    ...work, client: work.client.filter(task => task.name.trim()), office: work.office.filter(task => task.name.trim()),
}))

/** 1つの内容を保存できない理由 */
export function scheduleWorkErrors(works: Works, work: ScheduleWork): string[] {
    const title = work.title.trim()
    const errors: string[] = []
    if (!title) errors.push("内容の名前を入れてください。")
    else if (works.findIndex(other => other.title.trim() === title) !== works.indexOf(work)) errors.push(`「${title}」が2つあります。名前を変えてください。`)
    const label = title ? `「${title}」の` : ""
    for (const side of SCHEDULE_SIDES) {
        const names = work[side.key].map(task => task.name.trim())
        if (names.includes("")) errors.push(`${label}「${side.label}」に、空の作業があります。`)
        const filled = names.filter(Boolean)
        if (new Set(filled).size !== filled.length) errors.push(`${label}「${side.label}」に、同じ作業が2つあります。`)
    }
    return errors
}

/** 標準工程の回数の問題 */
export function scheduleStandardCountErrors(works: Works): string[] {
    const count = standardScheduleWorks(works).length
    if (count === 0) return ["標準工程に入れる内容を1つ以上選んでください。"]
    if (count > MAX_SCHEDULE_STEPS) return [`標準工程に入れられるのは${MAX_SCHEDULE_STEPS}回までです（いま${count}回）。`]
    return []
}

/** 設定の標準工程を保存できない理由（画面とサーバーが同じ判定を使う）。問題がなければ空 */
export const scheduleWorksErrors = (works: Works): string[] =>
    [...works.flatMap(work => scheduleWorkErrors(works, work)), ...scheduleStandardCountErrors(works)]
