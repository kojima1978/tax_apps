import type { ReactNode } from "react"

/** 下端の帯。背景は画面の地と同じ色にして、白い板が浮いて見えないようにする。 */
export function StickyActionBar({ children }: { children: ReactNode }) {
    return (
        <div className="sticky bottom-0 z-10 mt-4 flex items-center justify-end gap-2 border-t bg-slate-50/95 py-3 backdrop-blur">
            {children}
        </div>
    )
}
