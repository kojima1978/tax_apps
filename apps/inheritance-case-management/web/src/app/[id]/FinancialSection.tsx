import { Label } from "@/components/ui/Label"
import { formatCurrency } from "@/lib/analytics-utils"
import { CurrencyField } from "@/components/ui/CurrencyField"
import { SectionPanel } from "@/components/ui/SectionPanel"
import { Banknote } from "lucide-react"
import type { InheritanceCase } from "@/types/shared"
import { FinancialAggregationStatus } from "./FinancialAggregationStatus"
import { FinancialEstimatePanel } from "./FinancialEstimatePanel"
import { FinancialRevenuePanel } from "./FinancialRevenuePanel"

interface FinancialSectionProps {
    formData: InheritanceCase
    netRevenue: number
    estimateNetRevenue: number
    currencyChange: (field: keyof InheritanceCase) => (value: string | undefined) => void
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    highlightFee?: boolean
    onOpenAdministrativeFees?: () => void
}

export function FinancialSection({
    formData, netRevenue, estimateNetRevenue, currencyChange, setFormData, highlightFee, onOpenAdministrativeFees,
}: FinancialSectionProps) {
    return (
        <SectionPanel title="報酬情報" icon={Banknote} compact>
            {/* 主要な金額は1件1行（見出しの右に金額）。横へ並べ、入りきらない幅でだけ折り返す */}
            <dl className="mb-3 flex flex-wrap items-baseline gap-x-8 gap-y-1 rounded-lg bg-blue-50 px-3 py-2" aria-label="主要な金額">
                {[{ label: "報酬額（税抜）", value: formData.feeAmount }, { label: "紹介料", value: formData.referralFeeAmount }, { label: "手取り", value: netRevenue }].map(item => <div key={item.label} className="flex items-baseline gap-2"><dt className="text-xs text-slate-600">{item.label}</dt><dd className="text-lg font-bold tabular-nums text-blue-900">{formatCurrency(item.value || 0)}</dd></div>)}
            </dl>
            <h3 className="mb-3 font-semibold">報酬計算</h3>
            <div className="space-y-4">
            <div className="rounded-lg border bg-white p-3">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="w-56 max-w-full space-y-1.5">
                    <Label htmlFor="propertyValue" className="text-xs">
                        遺産総額
                    </Label>
                    <CurrencyField
                        id="propertyValue"
                        name="propertyValue"
                        value={formData.propertyValue}
                        onValueChange={currencyChange("propertyValue")}
                        aria-describedby="property-value-help"
                    />
                </div>

                <div className="w-56 max-w-full space-y-1.5">
                    <Label htmlFor="taxAmount" className="text-xs">申告納税額</Label>
                    <CurrencyField
                        id="taxAmount"
                        name="taxAmount"
                        value={formData.taxAmount}
                        onValueChange={currencyChange("taxAmount")}
                    />
                </div>
                <p id="property-value-help" className="grow basis-[22rem] text-xs leading-relaxed text-slate-500 lg:pb-3">遺産総額：生前贈与加算額を含み、債務控除・非課税・各種特例の適用前</p>
            </div>
            </div>

                <FinancialEstimatePanel
                    formData={formData}
                    currencyChange={currencyChange}
                    setFormData={setFormData}
                    onOpenAdministrativeFees={onOpenAdministrativeFees}
                />

            </div>
            <section className="mt-5 border-t pt-4" aria-label="見積・請求">
                <h3 className="mb-2 font-semibold">見積・請求</h3>
                <p className="mb-2 text-sm text-muted-foreground">金額は手入力で調整できます。紹介料は率から自動計算され、直接変更すると「手動」になります。</p>
                <FinancialRevenuePanel formData={formData} netRevenue={netRevenue} estimateNetRevenue={estimateNetRevenue} setFormData={setFormData} highlightFee={highlightFee} />
            </section>
            <div className="mt-3"><FinancialAggregationStatus formData={formData} /></div>
        </SectionPanel>
    )
}
