import type { ReactNode } from "react"

/**
 * 設定画面の見出し行。右にボタンがある画面と無い画面で見出しの高さがずれないよう、
 * 行の高さをボタンと同じ 40px に固定する。
 */
export function SettingsHeading({ title, description, children }: {
    title: string
    description?: ReactNode
    children?: ReactNode
}) {
    return (
        <div className="mb-4">
            <div className="flex min-h-10 items-center justify-between gap-3">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
                {children}
            </div>
            {description && <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>}
        </div>
    )
}
