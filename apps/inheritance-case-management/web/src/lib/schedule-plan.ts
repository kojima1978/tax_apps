import { getDeadlineDate } from "@/lib/deadline-utils"
import { gregorianToWareki, formatWareki, isRealIsoDate } from "@/lib/japanese-era"

/**
 * お客様に渡す「おおまかな工程表」の中身。
 *
 * 選べる標準の作業は SCHEDULE_WORKS、はじめに並べる回は DEFAULT_SCHEDULE_WORK_IDS の2つだけで決まる
 * （画面・印刷はこれに従う）。お打ち合わせは月1回が基本で、案件ごとの変更は画面で行い、案件に保存する。
 */
export interface ScheduleWork {
    id: string
    title: string
    /** お客様にしていただくこと・当事務所が行うこと。standard は選んだときに最初から印が付く数（先頭から） */
    client: { tasks: readonly string[]; standard: number }
    office: { tasks: readonly string[]; standard: number }
}

export const SCHEDULE_WORKS: readonly ScheduleWork[] = [
    {
        id: "kickoff", title: "初回のご説明",
        client: { tasks: ["ご家族と財産の状況のお知らせ", "遺言書の有無のご確認", "ご契約の手続き"], standard: 2 },
        office: { tasks: ["申告の流れのご説明", "必要な資料のご案内", "お見積りのご提示"], standard: 2 },
    },
    {
        id: "documents", title: "資料集め",
        client: { tasks: ["戸籍・通帳・保険などの資料のご用意", "不動産の資料のご用意", "過去の贈与の資料のご用意", "葬儀費用・債務の資料のご用意"], standard: 1 },
        office: { tasks: ["必要な資料のご案内", "内容の確認", "残高証明書などの取得のお手伝い"], standard: 2 },
    },
    {
        id: "final-income-tax", title: "準確定申告",
        client: { tasks: ["亡くなった年の収入・医療費などの資料のご用意", "内容のご確認", "所得税の納付"], standard: 2 },
        office: { tasks: ["準確定申告書の作成", "準確定申告書の提出"], standard: 2 },
    },
    {
        id: "valuation", title: "財産の評価",
        client: { tasks: ["追加の資料やご質問へのご回答", "土地・建物の現地確認のお立ち会い"], standard: 1 },
        office: { tasks: ["土地・株式などの評価", "財産の一覧の作成", "土地・建物の現地確認", "預貯金の動きの確認"], standard: 2 },
    },
    {
        id: "division", title: "分け方の話し合い",
        client: { tasks: ["ご家族での話し合い", "分け方のご希望のお知らせ"], standard: 1 },
        office: { tasks: ["税額の試算とご説明", "分け方ごとの税額の比較", "次の相続を見すえたご説明"], standard: 1 },
    },
    {
        id: "agreement", title: "遺産分割協議書の作成",
        client: { tasks: ["内容のご確認", "署名と実印の押印", "印鑑証明書のご用意"], standard: 3 },
        office: { tasks: ["遺産分割協議書の案の作成", "内容のご説明"], standard: 2 },
    },
    {
        id: "review", title: "申告書の確認",
        client: { tasks: ["内容のご確認", "納税資金のご準備", "マイナンバーなどの確認書類のご用意"], standard: 2 },
        office: { tasks: ["申告書の作成とご説明", "納付書のご用意"], standard: 1 },
    },
    {
        id: "filing", title: "申告と納付",
        client: { tasks: ["相続税の納付"], standard: 1 },
        office: { tasks: ["申告書の提出", "控えのお渡し", "お預かりした資料のご返却"], standard: 2 },
    },
    {
        id: "transfer", title: "名義変更の手続き",
        client: { tasks: ["不動産の名義変更（相続登記）", "預貯金・株式などの名義変更や解約"], standard: 2 },
        office: { tasks: ["手続きのご案内", "司法書士など専門家のご紹介"], standard: 1 },
    },
    {
        id: "extra", title: "追加のお打ち合わせ",
        client: { tasks: ["追加の資料やご質問へのご回答"], standard: 1 },
        office: { tasks: ["内容の確認とご説明"], standard: 1 },
    },
]

/** 会社としての標準工程（はじめに並べる回。「標準工程に戻す」もこの並びに戻す）。標準の回数を減らすときはここの行を減らす */
export const DEFAULT_SCHEDULE_WORK_IDS = ["documents", "valuation", "division", "review", "filing"] as const

export type ScheduleSide = "client" | "office"

/** auto = 初回は「初回の月」、2回目からは前の回の翌月 */
export type ScheduleTiming = { mode: "auto" } | { mode: "month" | "date"; value: string }

export interface ScheduleStep {
    id: string
    /** SCHEDULE_WORKS の id。空文字は自由入力 */
    workId: string
    title: string
    /** 印を付けた作業 */
    client: string[]
    office: string[]
    /** 候補に無い作業（自由入力） */
    clientOther: string
    officeOther: string
    timing: ScheduleTiming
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

export interface SavedSchedule extends ScheduleContent {
    updatedAt: string
}

/** おおまかな流れとして渡せる上限（作業が多いと印刷は2枚になる） */
export const MAX_SCHEDULE_STEPS = 10

const findWork = (workId: string) => SCHEDULE_WORKS.find(work => work.id === workId)

/** その回の作業の候補。登録から外した作業も、保存済みの工程表で印が付いていれば後ろに残す */
export function scheduleTaskOptions(step: Pick<ScheduleStep, "workId" | ScheduleSide>, side: ScheduleSide): string[] {
    const tasks = findWork(step.workId)?.[side].tasks ?? []
    return [...tasks, ...step[side].filter(task => !tasks.includes(task))]
}

/** 内容を選び直した回。作業はその内容の標準に入れ替え、時期はそのまま。空文字なら自由入力の空の回にする */
export function chooseScheduleWork(step: Pick<ScheduleStep, "id" | "timing">, workId: string): ScheduleStep {
    const work = findWork(workId)
    const standard = (side: ScheduleSide) => work ? work[side].tasks.slice(0, work[side].standard) : []
    return {
        id: step.id, timing: step.timing, workId: work?.id ?? "", title: work?.title ?? "",
        client: standard("client"), office: standard("office"), clientOther: "", officeOther: "",
    }
}

export const createDefaultScheduleSteps = (): ScheduleStep[] =>
    DEFAULT_SCHEDULE_WORK_IDS.map(id => chooseScheduleWork({ id, timing: { mode: "auto" } }, id))

/**
 * 保存した回を画面の形に戻す。保存した後に登録（SCHEDULE_WORKS）が変わっても画面と紙が食い違わないよう、
 * 内容の名前は今の登録に合わせ、登録から消えた内容は自由入力として名前を残す
 */
export const restoreScheduleSteps = (steps: readonly ScheduleStep[]): ScheduleStep[] => steps.map(step => {
    const work = findWork(step.workId)
    return {
        id: step.id, timing: step.timing.mode === "auto" ? { mode: "auto" } : { mode: step.timing.mode, value: step.timing.value },
        workId: work?.id ?? "", title: work?.title ?? step.title,
        client: step.client, office: step.office, clientOther: step.clientOther, officeOther: step.officeOther,
    }
})

/** 標準工程から変えていないか（内容・作業・時期・並び） */
export const isDefaultSchedule = (steps: readonly ScheduleStep[]): boolean =>
    JSON.stringify(steps.map(step => chosenParts(step))) === JSON.stringify(createDefaultScheduleSteps().map(step => chosenParts(step)))

const chosenParts = (step: ScheduleStep) =>
    [step.workId, step.title, step.client, step.office, step.clientOther, step.officeOther, step.timing]

/** 作業の印を付け外しする。並びは付けた順ではなく候補の順 */
export function toggleScheduleTask(step: ScheduleStep, side: ScheduleSide, task: string): ScheduleStep {
    const selected = step[side].includes(task) ? step[side].filter(item => item !== task) : [...step[side], task]
    return { ...step, [side]: scheduleTaskOptions(step, side).filter(item => selected.includes(item)) }
}

/** 紙に刷る作業（印を付けたもの＋自由入力） */
export const scheduleTasks = (step: ScheduleStep, side: ScheduleSide): string[] =>
    [...step[side], step[`${side}Other`].trim()].filter(Boolean)

/** 最後の回（申告と納付）の手前に1回足す */
export function addScheduleStep(steps: readonly ScheduleStep[], id: string): ScheduleStep[] {
    if (steps.length >= MAX_SCHEDULE_STEPS) return [...steps]
    const at = Math.max(steps.length - 1, 0)
    return [...steps.slice(0, at), chooseScheduleWork({ id, timing: { mode: "auto" } }, "extra"), ...steps.slice(at)]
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

/**
 * 各回の時期を `YYYY-MM`（月だけ）か `YYYY-MM-DD`（日付まで）で返す。
 * 途中の回の月や日付を決めると、後ろの auto の回もそこから月1回で続く。未入力は空文字（続きは飛ばさず1か月進める）
 */
export function resolveScheduleTimings(startMonth: string, steps: readonly ScheduleStep[]): string[] {
    let next = startMonth
    return steps.map(({ timing }) => {
        const value = timing.mode === "auto" ? addYearMonths(next, 0) : timing.value
        next = addYearMonths(value.slice(0, 7) || next, 1)
        return value
    })
}

const WEEKDAYS = "日月火水木金土"

/** `2027-01` → `令和9年1月ごろ`、`2027-01-15` → `令和9年1月15日（金）` */
export function formatScheduleTiming(value: string): string {
    if (value.length <= 7) return formatScheduleMonth(value)
    if (!isRealIsoDate(value)) return ""
    return `${formatWareki(value)}（${WEEKDAYS[new Date(value).getUTCDay()]}）`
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

/** 時期の注意（未入力・前後の入れ替わり・申告期限を過ぎる回） */
export function scheduleTimingWarnings(timings: readonly string[], deadline: string): string[] {
    const warnings: string[] = []
    timings.forEach((value, index) => {
        if (!formatScheduleTiming(value)) {
            warnings.push(`第${index + 1}回の時期を入れてください。`)
            return
        }
        if (index > 0 && timings[index - 1] && isAfter(timings[index - 1], value)) {
            warnings.push(`第${index + 1}回が第${index}回より前の時期になっています。`)
        }
    })
    const late = deadline ? timings.findIndex(value => value && isAfter(value, deadline)) : -1
    if (late >= 0) {
        warnings.push(`第${late + 1}回（${formatScheduleTiming(timings[late])}）が申告期限（${formatWareki(deadline)}）を過ぎます。申告より後の手続きでなければ、回数か時期を見直してください。`)
    }
    return warnings
}
