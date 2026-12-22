import { useCallback, useEffect, useRef, type FormEvent } from "react";
import Header from "@/components/Header";
import RetirementForm from "@/components/RetirementForm";
import ResultSection from "@/components/ResultSection";
import PrintFooter from "@/components/PrintFooter";
import { useRetirementTaxForm } from "@/hooks/useRetirementTaxForm";
import { usePrintFileName } from "@/hooks/usePrintFileName";

export default function App() {
    const formApi = useRetirementTaxForm();
    const formRef = useRef<HTMLFormElement>(null);
    const resultRef = useRef<HTMLDivElement>(null);
    usePrintFileName();

    // 計算できたら結果へ、足りない欄があればその欄へ移る
    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        const ok = formApi.calculate();
        requestAnimationFrame(() => {
            if (!ok) {
                formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
                return;
            }
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            resultRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        });
    };

    // Ctrl+Enter はフォームの外にいても計算する（欄の中の Enter はフォームの送信で動く）
    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        if (e.ctrlKey && e.key === "Enter") {
            e.preventDefault();
            formRef.current?.requestSubmit();
        }
    }, []);
    useEffect(() => {
        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [handleKeyDown]);

    return (
        <div className="container-custom">
            <Header onPrint={() => window.print()} />
            <main className="main-layout">
                <h1 className="page-title">退職金 税額計算シミュレーター</h1>
                <RetirementForm ref={formRef} formApi={formApi} onSubmit={handleSubmit} />
                <div ref={resultRef} className="result-anchor">
                    <ResultSection results={formApi.results} isDirty={formApi.isDirty} />
                </div>
            </main>
            <PrintFooter />
        </div>
    );
}
