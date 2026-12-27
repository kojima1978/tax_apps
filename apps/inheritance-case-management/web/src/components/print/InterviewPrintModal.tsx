"use client"

import { useId, useState } from "react"
import { Printer } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Label } from "@/components/ui/Label"
import { Modal } from "@/components/ui/Modal"
import { formatWareki } from "@/lib/japanese-era"
import { CompanySelect } from "./CompanySelect"
import { EMPTY_INTERVIEW_DATA, EMPTY_VISITOR, type InterviewSheetData, type InterviewVisitor } from "./InterviewSheet"

const VISITOR_FIELDS: readonly { key: keyof InterviewVisitor; label: string; type?: string; wide?: boolean }[] = [
    { key: "name", label: "お名前" },
    { key: "relationship", label: "続柄" },
    { key: "phone", label: "お電話", type: "tel" },
    { key: "address", label: "ご住所", wide: true },
]

const DECEASED_FIELDS = [
    { key: "deceasedName", label: "お名前", type: "text" },
    { key: "dateOfDeath", label: "亡くなられた日", type: "date" },
] as const

interface InterviewPrintModalProps {
    isOpen: boolean
    onClose: () => void
    onPrint: (data: InterviewSheetData) => void
    /** 案件から紙に入る内容。案件の登録前（印刷用紙）では渡さず、お名前と日付もここで入れる */
    caseData?: InterviewSheetData
    /** 押すと「来られた方」に入る人（登録済みの相続人） */
    candidates?: readonly InterviewVisitor[]
}

/** 初回面談シートを刷る前に、分かっていることだけを入れる画面。空けた欄は紙で手書きになる。何も保存しない */
export function InterviewPrintModal({ isOpen, onClose, onPrint, caseData, candidates = [] }: InterviewPrintModalProps) {
    const id = useId()
    const base = caseData ?? EMPTY_INTERVIEW_DATA
    // 入れたものだけを持つ。案件側が後から変わっても、触っていない欄は新しい内容で刷る
    const [input, setInput] = useState<Partial<InterviewSheetData>>({})
    const data = { ...base, ...input }
    const { visitor } = data
    const change = (patch: Partial<InterviewSheetData>) => setInput(prev => ({ ...prev, ...patch }))
    // 押したあとで電話や住所を直しても、選んだ印は残す
    const isSelected = (person: InterviewVisitor) => person.name === visitor.name && person.relationship === visitor.relationship

    const summary: readonly [string, readonly string[]][] = [
        ["亡くなられた方", base.deceasedName ? [`${base.deceasedName} 様`] : []],
        ["亡くなられた日", [formatWareki(base.dateOfDeath)]],
        ["担当", [base.assigneeName]],
        ["ご家族", base.heirs.map(heir => heir.name)],
    ]

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="初回面談シートの印刷" panelClassName="max-w-2xl"
            footer={
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {Object.keys(input).length > 0 && <Button variant="ghost" className="mr-auto px-2" onClick={() => setInput({})}>入力を消す</Button>}
                    <Button variant="outline" onClick={onClose}>キャンセル</Button>
                    <Button onClick={() => { onClose(); onPrint(data) }}><Printer className="mr-1.5 h-4 w-4" />印刷</Button>
                </div>
            }>
            <div className="space-y-5">
                <p className="text-sm text-slate-600">分かっているところだけで印刷できます。空欄は、面談で手書きできます。ここに入れた内容は保存されません。</p>

                <div className="grid gap-3 sm:grid-cols-2">
                    <CompanySelect id={`${id}company`} />
                    <div className="space-y-1.5">
                        <Label htmlFor={`${id}date`}>面談日</Label>
                        <Input id={`${id}date`} type="date" value={data.meetingDate} onChange={event => change({ meetingDate: event.target.value })} />
                    </div>
                </div>

                <fieldset className="space-y-3">
                    <legend className="text-sm font-semibold">ご相談に来られた方</legend>
                    {candidates.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {candidates.map((person, index) => (
                                <Button key={index} type="button" variant="outline" size="sm" aria-pressed={isSelected(person)}
                                    className={isSelected(person) ? "border-blue-700 bg-blue-50 text-blue-800" : undefined}
                                    onClick={() => change({ visitor: isSelected(person) ? EMPTY_VISITOR : person })}>
                                    {person.name}{person.relationship && `（${person.relationship}）`}
                                </Button>
                            ))}
                        </div>
                    )}
                    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
                        {VISITOR_FIELDS.map(({ key, label, type, wide }) => (
                            <div key={key} className={wide ? "space-y-1.5 sm:col-span-3" : "space-y-1.5"}>
                                <Label htmlFor={id + key}>{label}</Label>
                                <Input id={id + key} type={type} autoComplete="off" value={visitor[key]} onChange={event => change({ visitor: { ...visitor, [key]: event.target.value } })} />
                            </div>
                        ))}
                    </div>
                </fieldset>

                {caseData ? (
                    <section aria-label="案件から入る内容">
                        <h3 className="text-sm font-semibold">案件から入る内容</h3>
                        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                            {summary.map(([label, items]) => [label, items.filter(Boolean)] as const).map(([label, items]) => (
                                <div key={label} className="flex gap-3">
                                    <dt className="w-28 shrink-0 text-slate-600">{label}</dt>
                                    <dd className={items.length > 0 ? "min-w-0 break-words" : "text-slate-500"}>
                                        {/* お名前の途中で折り返さない */}
                                        {items.length > 0 ? items.map((item, index) => <span key={index} className="inline-block">{item}{index < items.length - 1 && "、"}</span>) : "空欄（手書き）"}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                ) : (
                    <fieldset className="space-y-3">
                        <legend className="text-sm font-semibold">亡くなられた方</legend>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {DECEASED_FIELDS.map(({ key, label, type }) => (
                                <div key={key} className="space-y-1.5">
                                    <Label htmlFor={id + key}>{label}</Label>
                                    <Input id={id + key} type={type} autoComplete="off" value={data[key]} onChange={event => change({ [key]: event.target.value })} />
                                </div>
                            ))}
                        </div>
                    </fieldset>
                )}
            </div>
        </Modal>
    )
}
