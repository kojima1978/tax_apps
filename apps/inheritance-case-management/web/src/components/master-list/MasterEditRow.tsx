import type { ReactNode } from "react"
import { Check, X } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Label } from "@/components/ui/Label"
import { cn } from "@/lib/utils"

export const MASTER_EDIT_INPUT_CLASS = "h-10 rounded-md border text-sm focus-visible:ring-1 focus-visible:ring-offset-0"

/**
 * 一覧の行を開いて直す欄の外枠。料金表・相続人・関係者で同じ形にする（下に「キャンセル」「確定」）。
 * 表は狭い画面で横に流れるので、画面の幅に合わせて左へ留め、横に動かさなくても全部の欄が見えるようにする。
 */
export function MasterEditRow({ children, onConfirm, onCancel }: {
    children: ReactNode
    onConfirm: () => void
    onCancel: () => void
}) {
    return (
        <div className="sticky left-0 w-[min(100%,calc(100vw-2rem))] space-y-4 whitespace-normal px-3 py-4">
            {children}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                <span className="mr-auto text-xs text-muted-foreground">確定したあと、下の「変更を保存」で保存します</span>
                <Button variant="ghost" size="sm" className="h-9" onClick={onCancel}>
                    <X className="mr-1 h-4 w-4" />
                    キャンセル
                </Button>
                <Button variant="outline" size="sm" className="h-9" onClick={onConfirm}>
                    <Check className="mr-1 h-4 w-4" />
                    確定
                </Button>
            </div>
        </div>
    )
}

export function MasterEditField({ id, label, className, children }: {
    id: string
    label: string
    className?: string
    children: ReactNode
}) {
    return (
        <div className={cn("space-y-1", className)}>
            <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
            {children}
        </div>
    )
}
