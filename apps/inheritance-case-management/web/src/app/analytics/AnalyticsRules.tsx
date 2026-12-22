import type { ReactNode } from "react"
import { ChevronRight, Info } from "lucide-react"

/** 集計の決まりの開閉。全タブで同じ見た目にする */
export function RulesDisclosure({ children }: { children: ReactNode }) {
    return <details className="group rounded-lg border bg-white text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 [&::-webkit-details-marker]:hidden">
            <Info className="h-4 w-4 text-slate-500" aria-hidden="true" />
            集計ルール
            <ChevronRight className="ml-auto h-4 w-4 text-slate-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <ul className="list-disc space-y-1 border-t py-3 pl-8 pr-4 text-slate-600">{children}</ul>
    </details>
}

export function AnalyticsRules({ referral = false }: { referral?: boolean }) {
    return <RulesDisclosure>
        <li>確定：請求済・入金済案件の確定報酬額を使用</li>
        <li>見込：受託・手続中・最終確認・申告済案件の見積額を使用</li>
        <li>{referral ? "紹介料は上記金額を基準に算出した社外紹介手数料です。" : "売上は税抜で、報酬額から社外紹介手数料を控除した金額です。社内紹介手数料は控除しません。"}</li>
        <li>見積前・見積中・見送りは集計対象外です。</li>
    </RulesDisclosure>
}
