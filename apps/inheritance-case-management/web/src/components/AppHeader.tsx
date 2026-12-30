"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Home } from "lucide-react"
import { cn } from "@/lib/utils"
import { OperatorButton } from "./OperatorButton"
import { APP_NAV_FOCUS_STYLE as FOCUS_STYLE, APP_NAV_LINKS as NAV_LINKS, PORTAL_HREF, isAppNavLinkActive } from "./app-navigation"

/** 狭い画面の入口。広い画面は左の `AppSidebar` が受け持つので、この帯は出さない */
export function AppHeader() {
    const pathname = usePathname()
    const isActive = (href: string) => isAppNavLinkActive(pathname, href)

    return (
        <>
        <header className="sticky top-0 z-50 border-b border-slate-200 bg-white shadow-sm lg:hidden">
            <div className="container mx-auto flex h-14 items-center gap-1.5 px-3 sm:gap-3 md:gap-5 md:px-4">
                <a
                    href={PORTAL_HREF}
                    aria-label="ポータルへ戻る"
                    title="ポータルへ戻る"
                    className={cn("flex h-11 w-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 md:w-auto md:px-2", FOCUS_STYLE)}
                >
                    <Home className="h-5 w-5" aria-hidden="true" />
                    <span className="hidden text-sm font-medium xl:inline">ポータル</span>
                </a>
                <div className="hidden shrink-0 sm:block sm:border-l sm:border-slate-200 sm:pl-3 md:pl-5">
                    <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-slate-800">相続案件管理</span>
                </div>
                <nav aria-label="メインナビゲーション" className="ml-auto flex min-w-0 items-center gap-1 md:gap-2">
                    {NAV_LINKS.filter(link => !link.sidebarOnly).map(({ href, label, icon: Icon }) => (
                        <Link
                            key={href}
                            href={href}
                            aria-current={isActive(href) ? "page" : undefined}
                            className={cn(
                                "flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-[11px] font-medium transition-colors md:flex-row md:gap-2 md:px-3 md:text-sm",
                                isActive(href)
                                    ? "bg-blue-50 font-semibold text-blue-800"
                                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                                FOCUS_STYLE
                            )}
                        >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                            <span className="whitespace-nowrap">{label}</span>
                        </Link>
                    ))}
                </nav>
            </div>
        </header>
        {/* 帯は入口で幅が埋まるので、その下に置く。固定しない（スクロールで流れ、縦の幅を取り続けない） */}
        <div className="no-print flex justify-end bg-slate-50 px-3 pt-2 md:px-4 lg:hidden">
            <OperatorButton className="min-h-11" />
        </div>
        </>
    )
}
