import { Ban, Pencil, RotateCcw, Trash2, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { isTempId } from "@/lib/master-list-changes"
import type { MasterListItem } from "@/components/master-list/types"

const TONE_CLASS = {
    muted: "text-muted-foreground hover:text-foreground",
    destructive: "text-destructive hover:text-destructive hover:bg-destructive/10",
}

function IconAction({ icon: Icon, label, target, tone = "muted", onClick }: {
    icon: LucideIcon
    label: string
    /** 読み上げで、どの行のボタンか分かるように添える名前。 */
    target: string
    tone?: keyof typeof TONE_CLASS
    onClick: () => void
}) {
    return (
        <Button
            variant="ghost"
            size="icon"
            className={`h-9 w-9 ${TONE_CLASS[tone]}`}
            onClick={onClick}
            title={label}
            aria-label={`${target}を${label}`}
        >
            <Icon className="h-4 w-4" />
        </Button>
    )
}

export function RowActionButtons<T extends MasterListItem>({
    item,
    label,
    onStartEdit,
    onToggleActive,
    onPermanentDelete,
}: {
    item: T
    label: string
    onStartEdit: (item: T) => void
    onToggleActive: (id: number) => void
    onPermanentDelete: (id: number) => void
}) {
    const remove = (text: string) => (
        <IconAction icon={Trash2} label={text} target={label} tone="destructive" onClick={() => onPermanentDelete(item.id)} />
    )
    return (
        <div className="flex flex-wrap items-center justify-end">
            <IconAction icon={Pencil} label="編集" target={label} onClick={() => onStartEdit(item)} />
            {isTempId(item.id) ? remove("取り消す") : item.active === false ? (
                <>
                    <IconAction icon={RotateCcw} label="有効に戻す" target={label} onClick={() => onToggleActive(item.id)} />
                    {remove("完全に削除")}
                </>
            ) : (
                <IconAction icon={Ban} label="無効にする" target={label} onClick={() => onToggleActive(item.id)} />
            )}
        </div>
    )
}
