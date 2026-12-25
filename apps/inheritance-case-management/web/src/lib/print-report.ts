/**
 * body 直下に置いた印刷専用の紙だけを刷る。
 * bodyClass が付いている間だけ globals.css の @media print がほかの要素を消す。
 * title は印刷ダイアログで PDF に保存するときの既定のファイル名になる。
 */
export function printReport(bodyClass: string, title: string): boolean {
    const originalTitle = document.title
    document.title = title
    document.body.classList.add(bodyClass)
    try {
        window.print()
        return true
    } catch {
        return false
    } finally {
        document.body.classList.remove(bodyClass)
        document.title = originalTitle
    }
}
