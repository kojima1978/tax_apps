import { CurrencyField } from "@/components/ui/CurrencyField"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Label } from "@/components/ui/Label"
import { formatCurrency } from "@/lib/analytics-utils"
import { cn } from "@/lib/utils"
import type { InheritanceCase } from "@/types/shared"
import { getReferralAmount } from "./financial-section-utils"

interface RevenueBlockProps {
    title: string
    amount: { id: "estimateAmount" | "feeAmount"; label: string; value: number; onChange: (value: string | undefined) => void }
    referral: { id: "estimateReferralFeeAmount" | "referralFeeAmount"; value: number; isManual: boolean; onChange: (value: string | undefined) => void; onRecalculate: () => void }
    netRevenue: number
    highlight?: boolean
}

const FIELD_ROW = "grid grid-cols-1 items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_14rem]"

/** 見積書・請求書のそれぞれの金額。欄の並びは同じ */
function RevenueBlock({ title, amount, referral, netRevenue, highlight = false }: RevenueBlockProps) {
    return (
        <section aria-label={title} className={cn("space-y-3 rounded-lg border p-3 transition-colors duration-200", highlight ? "bg-amber-50 ring-1 ring-amber-300" : "bg-white")}>
            <h4 className="text-sm font-semibold">{title}</h4>
            <div className={FIELD_ROW}>
                <Label htmlFor={amount.id} className="text-xs">{amount.label}{highlight && <span className="ml-1 text-black">← 入力してください</span>}</Label>
                <CurrencyField id={amount.id} name={amount.id} className="w-56 max-w-full" value={amount.value} onValueChange={amount.onChange} />
            </div>
            <div className={FIELD_ROW}>
                <div className="flex flex-wrap items-center gap-2">
                    <Label htmlFor={referral.id} className="text-xs">
                        紹介料額
                        <span className="ml-1 text-[11px] text-muted-foreground">{referral.isManual ? "手動" : "自動"}</span>
                    </Label>
                    {referral.isManual && (
                        <Button type="button" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={referral.onRecalculate}>
                            率から再計算
                        </Button>
                    )}
                </div>
                <CurrencyField id={referral.id} name={referral.id} className="w-56 max-w-full" value={referral.value} onValueChange={referral.onChange} />
            </div>
            <div className="flex items-end justify-between border-t pt-1.5">
                <span className="text-[11px] font-medium">手取り</span>
                <span className="text-sm font-bold tabular-nums">{formatCurrency(netRevenue)}</span>
            </div>
        </section>
    )
}

interface FinancialRevenuePanelProps {
    formData: InheritanceCase
    netRevenue: number
    estimateNetRevenue: number
    setFormData: React.Dispatch<React.SetStateAction<InheritanceCase>>
    highlightFee?: boolean
}

export function FinancialRevenuePanel({
    formData,
    netRevenue,
    estimateNetRevenue,
    setFormData,
    highlightFee,
}: FinancialRevenuePanelProps) {
    const handleReferralFeeRateChange = (value: string) => {
        const rate = value === "" ? undefined : Number(value)
        setFormData((prev) => ({
            ...prev,
            referralFeeRate: rate,
            referralFeeAmount: getReferralAmount(prev.feeAmount || 0, rate),
            estimateReferralFeeAmount: getReferralAmount(prev.estimateAmount || 0, rate),
            isReferralFeeManual: false,
            isEstimateReferralFeeManual: false,
        }))
    }

    const handleEstimateAmountChange = (value: string | undefined) => {
        const estimateAmount = value ? Number(value) : 0
        setFormData((prev) => ({
            ...prev,
            estimateAmount,
            estimateReferralFeeAmount: prev.isEstimateReferralFeeManual
                ? prev.estimateReferralFeeAmount
                : getReferralAmount(estimateAmount, prev.referralFeeRate),
        }))
    }

    const handleFeeAmountChange = (value: string | undefined) => {
        const feeAmount = value ? Number(value) : 0
        setFormData((prev) => ({
            ...prev,
            feeAmount,
            referralFeeAmount: prev.isReferralFeeManual
                ? prev.referralFeeAmount
                : getReferralAmount(feeAmount, prev.referralFeeRate),
        }))
    }

    const handleReferralAmountChange = (kind: "estimate" | "fee", value: string | undefined) => {
        const amount = value ? Number(value) : 0
        setFormData(prev => kind === "estimate"
            ? { ...prev, estimateReferralFeeAmount: amount, isEstimateReferralFeeManual: true }
            : { ...prev, referralFeeAmount: amount, isReferralFeeManual: true })
    }

    const recalculateReferralAmount = (kind: "estimate" | "fee") => {
        setFormData(prev => kind === "estimate"
            ? {
                ...prev,
                estimateReferralFeeAmount: getReferralAmount(prev.estimateAmount || 0, prev.referralFeeRate),
                isEstimateReferralFeeManual: false,
            }
            : {
                ...prev,
                referralFeeAmount: getReferralAmount(prev.feeAmount || 0, prev.referralFeeRate),
                isReferralFeeManual: false,
            })
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <Label htmlFor="referralFeeRate" className="text-xs">紹介料率 (%)</Label>
                <Input id="referralFeeRate" name="referralFeeRate" type="number" min="0" max="100" step="0.1" inputMode="decimal" className="w-24 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={formData.referralFeeRate?.toString() ?? ""} onChange={(e) => handleReferralFeeRateChange(e.target.value)} />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
                <RevenueBlock
                    title="見積書"
                    amount={{ id: "estimateAmount", label: "見積額（税抜）", value: formData.estimateAmount, onChange: handleEstimateAmountChange }}
                    referral={{
                        id: "estimateReferralFeeAmount",
                        value: formData.estimateReferralFeeAmount || 0,
                        isManual: !!formData.isEstimateReferralFeeManual,
                        onChange: (value) => handleReferralAmountChange("estimate", value),
                        onRecalculate: () => recalculateReferralAmount("estimate"),
                    }}
                    netRevenue={estimateNetRevenue}
                />
                <RevenueBlock
                    title="請求書"
                    amount={{ id: "feeAmount", label: "報酬額（税抜）", value: formData.feeAmount, onChange: handleFeeAmountChange }}
                    referral={{
                        id: "referralFeeAmount",
                        value: formData.referralFeeAmount || 0,
                        isManual: !!formData.isReferralFeeManual,
                        onChange: (value) => handleReferralAmountChange("fee", value),
                        onRecalculate: () => recalculateReferralAmount("fee"),
                    }}
                    netRevenue={netRevenue}
                    highlight={highlightFee}
                />
            </div>
        </div>
    )
}
