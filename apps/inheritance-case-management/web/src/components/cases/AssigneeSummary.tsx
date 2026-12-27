import type { CaseListItem } from "@/types/shared"

/** 一覧の「担当」。売上の「確定／見込」と同じ形で名前の前に見出しを付ける。紹介は社内紹介者がいるときだけ出す */
export function AssigneeSummary({ caseData }: { caseData: CaseListItem }) {
    const rows = [
        { label: "担当", name: caseData.assignee?.name, isMain: Boolean(caseData.assignee?.name) },
        ...(caseData.internalReferrer?.name ? [{ label: "紹介", name: caseData.internalReferrer.name, isMain: false }] : []),
    ]
    return (
        <dl className="space-y-0.5 text-xs leading-tight">
            {rows.map(({ label, name, isMain }) => (
                <div key={label} className={`flex items-baseline gap-1.5 ${isMain ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                    <dt className="shrink-0 font-normal text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 truncate" title={name}>{name || "未設定"}</dd>
                </div>
            ))}
        </dl>
    )
}
