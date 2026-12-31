import { useState } from "react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"

/** 会社・部門の名前を入れる欄。追加と改名で同じ形にする（成功したら onClose）。 */
export function NameForm({ label, initialValue = "", submitLabel, onSubmit, onClose }: {
    label: string
    initialValue?: string
    submitLabel: string
    onSubmit: (name: string) => Promise<boolean>
    onClose: () => void
}) {
    const [name, setName] = useState(initialValue)
    const [busy, setBusy] = useState(false)
    const trimmed = name.trim()
    const canSubmit = !busy && trimmed !== "" && trimmed !== initialValue

    return (
        <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
                e.preventDefault()
                if (!canSubmit) return
                setBusy(true)
                const succeeded = await onSubmit(trimmed)
                setBusy(false)
                if (succeeded) onClose()
            }}
        >
            <Input
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === "Escape" && !e.nativeEvent.isComposing) onClose() }}
                aria-label={label}
                placeholder={label}
                className="h-10 min-w-[10rem] flex-1 text-sm"
                autoFocus
            />
            <Button type="submit" variant="outline" size="sm" className="h-10" disabled={!canSubmit}>
                {busy ? "保存中..." : submitLabel}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-10" onClick={onClose} disabled={busy}>キャンセル</Button>
        </form>
    )
}
