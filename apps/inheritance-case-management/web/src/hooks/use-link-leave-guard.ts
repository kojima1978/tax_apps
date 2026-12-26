"use client"

import { useEffect, useRef } from "react"

const CONFIRM_MESSAGE = "保存していない変更があります。保存せずに移動しますか？"

/**
 * 未保存の変更があるとき、アプリ内のリンクで黙って離れないようにする。
 * 左サイドバーのように画面の外側にあるリンクも含めて document で受ける。
 * onLeave を渡すと移動を止めて行き先（/itcm を除いたパス）を知らせ、渡さないときは確認だけ出す。
 * 別タブで開くリンクは画面が残るので止めない。タブを閉じる・再読み込みは beforeunload が受け持つ。
 */
export function useLinkLeaveGuard(isDirty: boolean, onLeave?: (href: string) => void) {
    const onLeaveRef = useRef(onLeave)
    useEffect(() => { onLeaveRef.current = onLeave })

    useEffect(() => {
        if (!isDirty) return
        const handleClick = (event: MouseEvent) => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
            const anchor = event.target instanceof Element ? event.target.closest("a") : null
            if (!anchor?.href || anchor.target === "_blank" || anchor.hasAttribute("download")) return
            const url = new URL(anchor.href)
            if (url.origin !== location.origin || !url.pathname.startsWith("/itcm")) return
            if (url.pathname === location.pathname && url.search === location.search) return
            if (!onLeaveRef.current && confirm(CONFIRM_MESSAGE)) return
            event.preventDefault()
            event.stopPropagation()
            onLeaveRef.current?.((url.pathname.replace(/^\/itcm/, "") || "/") + url.search + url.hash)
        }
        document.addEventListener("click", handleClick, true)
        return () => document.removeEventListener("click", handleClick, true)
    }, [isDirty])
}
