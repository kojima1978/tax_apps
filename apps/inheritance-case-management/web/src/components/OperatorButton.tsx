"use client"

import dynamic from "next/dynamic"

/**
 * いま画面を使っている人（全アプリ共通の操作者）を選ぶボタン。
 * 共通部品の選ぶダイアログは document.body へ出すため、サーバーでは描けない。ブラウザでだけ読み込む。
 */
const OperatorPicker = dynamic(
    () => import("@/shared/staff-directory/OperatorPicker").then(module => module.OperatorPicker),
    { ssr: false },
)

export function OperatorButton({ className }: { className?: string }) {
    return <OperatorPicker usage="案件の変更履歴に名前が残ります" className={className} />
}
