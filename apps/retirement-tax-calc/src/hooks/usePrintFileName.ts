import { useEffect } from "react";
import { exportFileName } from "@/lib/exportFileName";

/**
 * 印刷の間だけページの題名をファイル名の形にする。
 * 「PDF に保存」の既定のファイル名はページの題名から決まるため。
 * ボタンからでも Ctrl+P からでも効くよう、印刷の前後のイベントで切り替える。
 */
export const usePrintFileName = () => {
    useEffect(() => {
        const original = document.title;
        const handleBefore = () => { document.title = exportFileName([], "pdf").replace(/\.pdf$/, ""); };
        const handleAfter = () => { document.title = original; };
        window.addEventListener("beforeprint", handleBefore);
        window.addEventListener("afterprint", handleAfter);
        return () => {
            window.removeEventListener("beforeprint", handleBefore);
            window.removeEventListener("afterprint", handleAfter);
            handleAfter();
        };
    }, []);
};
