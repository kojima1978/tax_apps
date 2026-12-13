// お客様配布用文書。案件データを含まない共通の案内を、A4縦1枚で印刷する。
import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { CompanySwitcher } from '@/shared/staff-directory/CompanySwitcher';
import { getContactLine, getFullAddress, useCompanyInfo } from '@/shared/staff-directory/company';

const TITLE = '預金取引確認のご案内';
const MINCHO = { fontFamily: '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif' };
const PAGE_CSS = '@media print { @page { size: A4 portrait; margin: 20mm 25mm; } body { background: white; } }';

export function CustomerLetterPage() {
  const navigate = useNavigate();
  const { company, companies, status } = useCompanyInfo();
  // 住所・電話の無い会社でも空行を刷らない
  const firmLines = [getFullAddress(company), getContactLine(company)].filter(Boolean);

  useEffect(() => {
    // 印刷すると用紙の端にも出る題なので、アプリ名のままにしない
    const before = document.title;
    document.title = TITLE;
    return () => {
      document.title = before;
    };
  }, []);

  const close = () => {
    window.close();
    // 閉じさせないブラウザがある。この画面にはヘッダーが無いので、閉じられなければ戻る口を出す
    window.setTimeout(() => {
      if (!window.closed) navigate('/');
    }, 100);
  };

  return (
    <main className="min-h-screen bg-slate-100 pb-6 print:min-h-0 print:bg-white print:pb-0">
      <style>{PAGE_CSS}</style>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white shadow-sm print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-3 py-3 sm:px-5">
          <button type="button" onClick={close} className="btn btn-secondary">
            <X size={16} aria-hidden="true" />閉じる
          </button>
          <span className="hidden text-sm font-semibold lg:inline">お客様配布用文書</span>
          <span className="mr-auto text-xs text-slate-600">A4縦・1枚</span>
          {status === 'loading' ? (
            <span role="status" className="order-last w-full text-sm text-slate-600 sm:order-none sm:w-auto">発行元を確認中…</span>
          ) : (status === 'fallback' || companies.length > 1) && (
            <div className="order-last flex w-full min-w-0 items-center gap-2 text-sm sm:order-none sm:w-auto sm:max-w-64">
              <span className="shrink-0 text-slate-600">発行元</span>
              <CompanySwitcher className="min-w-0 flex-1 py-1.5" />
            </div>
          )}
          <button type="button" onClick={() => window.print()} disabled={status === 'loading'} className="btn btn-primary">
            <Printer size={16} aria-hidden="true" />印刷・PDF保存
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-3 py-3 text-xs text-slate-600 sm:px-0 print:hidden">
        <span>PDFにする場合は、印刷画面の送信先で「PDFに保存」を選びます。</span>
        <Link to="/" className="text-blue-800 underline underline-offset-2">案件一覧へ</Link>
      </div>

      <article
        aria-labelledby="letter-title"
        className="mx-auto min-h-0 w-full max-w-[210mm] bg-white px-5 py-7 text-[15px] leading-[1.95] text-slate-900 shadow-sm sm:px-[10%] sm:py-14 md:min-h-[297mm] md:px-[25mm] md:py-[20mm] print:m-0 print:min-h-0 print:max-w-none print:p-0 print:text-[11pt] print:shadow-none"
      >
        <header className="border-b-2 border-slate-700 pb-4 text-right [overflow-wrap:anywhere]">
          <p className="text-base font-semibold leading-relaxed text-slate-900 sm:text-lg">{company.name}</p>
          {firmLines.length > 0 && (
            <div className="mt-1 text-xs leading-relaxed text-slate-700 print:text-[9pt]">
              {firmLines.map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
        </header>
        <h1 id="letter-title" className="my-8 text-center text-xl font-bold tracking-wide sm:my-10 sm:text-2xl" style={MINCHO}>
          {TITLE}
        </h1>
        <section>
          <h2 className="mb-3 border-l-[3px] border-slate-700 pl-3 text-base font-semibold leading-6">確認の目的</h2>
          <p style={MINCHO}>税務調査においては被相続人の預金取引に関する内容が最も指摘される可能性の高いものであるため、税務調査と同じ確認を事前に弊社で行い、生前贈与や生命保険契約、直前の現金引出し等の有無を確認しております。</p>
        </section>
        <section className="mt-8">
          <h2 className="mb-3 border-l-[3px] border-slate-700 pl-3 text-base font-semibold leading-6">お知らせいただきたい金額</h2>
          <div className="space-y-3" style={MINCHO}>
            <p>相続開始日時点での被相続人のお手元にあった現金の金額も相続税の課税対象となります。</p>
            <p>なお、葬式費用の準備のため等として死亡日よりも前に現金を引き出している場合は、その引き出した金額も合計した額をお知らせください。</p>
          </div>
        </section>
      </article>
    </main>
  );
}
