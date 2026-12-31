import { SettingsNavigation } from "@/components/settings/SettingsNavigation"

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="settings-workspace min-w-0">
            <SettingsNavigation />
            {/* 外枠はここ1か所。画面ごとに幅や余白を変えると、タブを切り替えるたびに見出しの位置が動く */}
            <div className="mx-auto w-full min-w-0 max-w-[1180px] px-4 pb-6 pt-6 lg:pt-8">{children}</div>
        </div>
    )
}
