import Link from "next/link"
import { ChevronRight } from "lucide-react"
import { SETTINGS_GROUPS, SETTINGS_MENU } from "@/components/settings/settings-menu"

export default function SettingsMenuPage() {
    return (
        <div className="mx-auto max-w-5xl px-4 py-6 lg:py-8">
            <h1 className="mb-4 text-xl font-bold tracking-tight text-slate-900">設定</h1>
            <div className="grid gap-x-3 gap-y-5 md:grid-cols-2">
                {SETTINGS_GROUPS.map(group => {
                    const groupItems = SETTINGS_MENU.filter(item => item.group === group.id)
                    const hasSeveral = groupItems.length > 1
                    // カードが1枚だけの区分は隣どうしで並べ、カードの幅をそろえる
                    return <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className={hasSeveral ? "md:col-span-2" : "flex flex-col"}>
                        <h2 id={`settings-group-${group.id}`} className="mb-2 text-sm font-semibold text-slate-600">{group.title}</h2>
                        <div className={`grid gap-3 ${hasSeveral ? "md:grid-cols-2" : "flex-1"}`}>
                            {groupItems.map(item => <Link key={item.href} href={item.href}
                                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-blue-300 hover:bg-blue-50/40">
                                <item.icon className="h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
                                <span className="min-w-0 flex-1">
                                    <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                                    <span className="block text-xs leading-relaxed text-slate-600">{item.description}</span>
                                </span>
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            </Link>)}
                        </div>
                    </section>
                })}
            </div>
        </div>
    )
}
