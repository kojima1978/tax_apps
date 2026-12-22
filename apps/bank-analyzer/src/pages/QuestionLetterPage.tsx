// お客様への確認事項。質問候補タブでメモ（質問文）を書いた取引を、お客様へ渡す書面にする。
// ヘッダーの無い別タブで開く印刷用の画面（A4 横・複数ページ）。
//
// - 行と並びは質問候補タブと同じ（?keyword= ?sort= をそのまま受ける）。中身はサーバの
//   questionSheet が作り、Excel も同じものから作る（services/questions.ts）
// - メモが空の質問候補は出さない（事務所内の覚え書きの段階。件数だけ帯に出す）
// - 口座番号は下4桁だけ（lib/questions.ts）
// - 2ページ目からも表の見出しが出る（thead）。行はページをまたがせない
// - 「預金取引確認のご案内」（/letter）は案件によらない1枚の案内で、この書面とは別紙。
//   一緒に渡すことが多いので、帯から開けるようにしてある

import { useEffect } from 'react';
import { ArrowLeft, Download, Mail, Printer, RefreshCw } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CompanySwitcher } from '@/shared/staff-directory/CompanySwitcher';
import { useCompanyInfo } from '@/shared/staff-directory/company';
import { DownloadButton } from '../components/DownloadButton';
import { useApiData } from '../hooks/useApiData';
import { api } from '../lib/api';
import { num, yen } from '../lib/format';
import { RefDateBadge } from './analysis/txParts';
import { QUESTION_SHEET_COLUMNS, QUESTION_SHEET_INTRO, QUESTION_SHEET_TITLE, questionAddressee } from '../../server/lib/questions';

// サーバーの型から引くと Prisma の型まで画面側の型検査に入るので書き写す（services/questions.ts の QuestionSheet）
type Sheet = {
  case: { id: number; name: string; referenceDate: string | null };
  createdOn: string;
  rows: {
    no: number;
    id: number;
    date: string;
    dateIso: string | null;
    accountLines: string[];
    description: string;
    amountOut: number;
    amountIn: number;
    question: string;
  }[];
  skippedCount: number;
};

const SANS = { fontFamily: "'Noto Sans JP', 'Yu Gothic', 'Meiryo', sans-serif" };

// 列の幅（mm。A4 横の印字幅 277mm に合わせてある）と寄せ方。並びは QUESTION_SHEET_COLUMNS と同じ
const COLUMNS = [
  { width: 9, align: 'text-center' },
  // 日付は「平成29年10月21日」が1行に収まる幅（折り返すと「日」だけ次の行へ落ちる）
  { width: 32, screenWidth: 44, align: 'text-left whitespace-nowrap' },
  { width: 36, align: 'text-left' },
  { width: 34, align: 'text-left' },
  { width: 23, align: 'text-right' },
  { width: 23, align: 'text-right' },
  { width: 63, align: 'text-left' },
  { width: 57, screenWidth: 45, align: 'text-left' },
] as const;

// @page と改ページは Tailwind で書けないのでここだけ CSS。
// 見出しの薄い網掛けは印刷でも残す（帳票の共通ルールで可としている範囲）
const PAGE_CSS = `
@media print {
  @page { size: A4 landscape; margin: 10mm; }
  .q-sheet col { width: var(--print-width); }
  body { background: white; }
  .q-sheet thead { display: table-header-group; }
  .q-sheet tr { break-inside: avoid; page-break-inside: avoid; }
  .q-sheet th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
@media screen {
  .q-sheet col { width: var(--screen-width, var(--print-width)); }
}
.q-sheet { border-collapse: collapse; table-layout: fixed; width: 277mm; }
.q-sheet th, .q-sheet td { border: 0.3mm solid #000; padding: 1.2mm 1.5mm; vertical-align: top; overflow-wrap: anywhere; }
.q-sheet th { background: #f1f5f9; font-weight: 700; text-align: center; vertical-align: middle; }
.q-sheet td { height: 18mm; }
`;

// 画面では印の幅を固定し、お客様向けの印刷には和暦だけを残す。
function QuestionDate({ row, referenceDate }: { row: Sheet['rows'][number]; referenceDate: string | null }) {
  if (!referenceDate) return <span className="whitespace-nowrap tabular-nums">{row.date || <span className="print:hidden">日付なし</span>}</span>;
  return (
    <span className="inline-grid grid-cols-[1.5rem_auto] items-center align-top gap-1 whitespace-nowrap tabular-nums print:inline">
      <span className="print:hidden"><RefDateBadge date={row.dateIso} referenceDate={referenceDate} /></span>
      <span>{row.date || <span className="print:hidden">日付なし</span>}</span>
    </span>
  );
}

export function QuestionLetterPage() {
  const { caseId } = useParams();
  const [params] = useSearchParams();
  const { company, companies, status } = useCompanyInfo();

  // 質問候補タブから引き継ぐ条件（それ以外は送らない）
  const query = new URLSearchParams();
  for (const k of ['keyword', 'sort'] as const) {
    const v = params.get(k);
    if (v) query.set(k, v);
  }
  const queryText = query.toString();
  const { data, error, loading, reload } = useApiData(`questions-${caseId}-${queryText}`, () =>
    api.get<{ sheet: Sheet }>(`/cases/${caseId}/questions${queryText ? `?${queryText}` : ''}`),
  );
  const sheet = !error && data?.sheet.case.id === Number(caseId) ? data.sheet : null;
  const canExport = !!sheet?.rows.length && !loading && status !== 'loading';

  useEffect(() => {
    // 印刷すると用紙の端にも出る題・PDF に保存するときのファイル名になるので、アプリ名のままにしない
    if (!sheet) return;
    const before = document.title;
    document.title = `${sheet.case.name}_${QUESTION_SHEET_TITLE}`;
    return () => {
      document.title = before;
    };
  }, [sheet]);

  const backTo = { pathname: `/cases/${caseId}`, search: new URLSearchParams({ tab: 'flagged', ...Object.fromEntries(query) }).toString() };
  const excelParams = new URLSearchParams(query);
  excelParams.set('firm', company.name);
  const keyword = query.get('keyword');
  const unfiltered = new URLSearchParams(query);
  unfiltered.delete('keyword');

  return (
    <main className="min-h-screen bg-slate-100 pb-6 text-slate-900 print:min-h-0 print:bg-white print:pb-0 print:text-black" style={SANS}>
      <style>{PAGE_CSS}</style>

      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white shadow-sm print:hidden">
        <div className="mx-auto flex max-w-[297mm] flex-wrap items-center gap-2 px-3 py-3 sm:px-4">
          <Link to={backTo} className="mr-auto inline-flex items-center gap-1 py-1.5 text-sm font-medium text-blue-800 hover:underline">
            <ArrowLeft size={16} aria-hidden="true" />
            質問候補<span className="hidden sm:inline">へ戻る</span>
          </Link>
          {status === 'loading' ? (
            <span role="status" className="order-last w-full text-xs text-slate-600 md:order-none md:w-auto">発行元を確認中…</span>
          ) : (status === 'fallback' || companies.length > 1) && (
            <div className="order-last flex w-full min-w-0 items-center gap-2 text-sm md:order-none md:w-auto md:max-w-64">
              <span className="shrink-0 text-slate-600">発行元</span>
              <CompanySwitcher className="min-w-0 flex-1 py-1.5" />
            </div>
          )}
          {sheet && sheet.rows.length > 0 && (
            <fieldset disabled={!canExport} className="flex min-w-0 flex-wrap items-center gap-2">
              <DownloadButton path={`/cases/${caseId}/export/xlsx/questions`} params={excelParams}
                className="btn btn-secondary max-sm:px-2" title="回答を入力できるExcelファイルを保存">
                <Download size={15} aria-hidden="true" />Excel<span className="hidden sm:inline">出力</span>
              </DownloadButton>
              <button type="button" onClick={() => window.print()} className="btn btn-primary max-sm:px-2">
                <Printer size={15} aria-hidden="true" />印刷・PDF保存
              </button>
            </fieldset>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-[297mm] px-3 sm:px-4 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm print:hidden">
          {sheet && (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <strong>掲載 {num(sheet.rows.length)}件</strong>
              {sheet.skippedCount > 0 && <span className="text-slate-600">未記入で対象外 {num(sheet.skippedCount)}件</span>}
              {keyword && (
                <span className="text-blue-800 [overflow-wrap:anywhere]">
                  「{keyword}」で絞り込み中
                  <Link className="ml-2 underline" to={{ search: unfiltered.toString() }}>解除</Link>
                </span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4 sm:ml-auto">
            <button type="button" disabled={loading} onClick={reload} className="inline-flex items-center gap-1 py-1 text-blue-800 hover:underline disabled:text-slate-500">
              <RefreshCw size={14} aria-hidden="true" />{loading ? '読込中…' : '再読み込み'}
            </button>
            <a href={`${import.meta.env.BASE_URL}letter`} target="_blank" rel="noopener"
              className="inline-flex items-center gap-1 py-1 text-blue-800 hover:underline">
              <Mail size={15} aria-hidden="true" />ご案内（別紙）
            </a>
          </div>
        </div>

        {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800 print:hidden">{error}</p>}
        {sheet && sheet.rows.length === 0 && (
          <section className="card px-4 py-10 text-center print:hidden">
            <h1 className="font-semibold">{keyword ? '条件に合う質問はありません' : '書面に掲載する質問がありません'}</h1>
            <p className="my-3 text-sm text-slate-600">質問候補で質問文を入力すると、ここに表示されます。</p>
            <Link to={backTo} className="btn btn-primary">質問候補を開く</Link>
          </section>
        )}

        {sheet && sheet.rows.length > 0 && (
          <article className="bg-white p-4 shadow-sm sm:p-6 print:p-0 print:shadow-none">
            <h1 className="text-center text-lg font-bold tracking-wide sm:text-xl print:text-[16pt]">{QUESTION_SHEET_TITLE}</h1>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-2 text-sm [overflow-wrap:anywhere] print:mt-[3mm]">
              <p className="border-b border-slate-800 pr-4 pb-1 text-base font-bold print:text-[13pt]">{questionAddressee(sheet.case.name)}</p>
              <div className="ml-auto text-right text-xs leading-relaxed print:text-[10pt]">
                <p>{sheet.createdOn}</p>
                <p>{company.name}</p>
              </div>
            </div>
            <p className="my-3 text-sm leading-relaxed print:my-[3mm] print:text-[10pt]">{QUESTION_SHEET_INTRO}</p>
            <p className="mb-3 text-xs text-slate-600 min-[1152px]:hidden print:hidden">印刷・PDF保存では、各質問に手書き用の回答欄が付きます。</p>
            <ol aria-label="確認する取引" className="divide-y divide-slate-200 border-t border-slate-200 min-[1152px]:hidden print:hidden">
              {sheet.rows.map((r) => (
                <li key={r.id} className="space-y-2 py-4 text-sm [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2 font-medium tabular-nums">
                    <span className="w-16 rounded bg-slate-100 py-1 text-center text-xs">No. {r.no}</span>
                    <QuestionDate row={r} referenceDate={sheet.case.referenceDate} />
                    {!!r.amountOut && <span className="text-red-700">出金 {num(r.amountOut)}円</span>}
                    {!!r.amountIn && <span className="text-blue-700">入金 {num(r.amountIn)}円</span>}
                  </div>
                  <p className="text-xs text-slate-600">{r.accountLines.join(' ')}</p>
                  {r.description && <p>{r.description}</p>}
                  <p className="rounded-md bg-blue-50 px-3 py-2 leading-relaxed whitespace-pre-wrap text-blue-950">{r.question}</p>
                </li>
              ))}
            </ol>
            <table className="q-sheet mx-auto hidden text-[9.5pt] leading-snug min-[1152px]:table print:table">
              <colgroup>
                {COLUMNS.map((c, i) => (
                  <col key={QUESTION_SHEET_COLUMNS[i]} style={{
                    '--print-width': `${c.width}mm`,
                    '--screen-width': 'screenWidth' in c ? `${c.screenWidth}mm` : undefined,
                  } as React.CSSProperties} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {QUESTION_SHEET_COLUMNS.map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r) => {
                  const cells = [
                    r.no,
                    <QuestionDate row={r} referenceDate={sheet.case.referenceDate} />,
                    r.accountLines.map((line) => <div key={line}>{line}</div>),
                    r.description,
                    yen(r.amountOut),
                    yen(r.amountIn),
                    <span className="whitespace-pre-wrap">{r.question}</span>,
                    // ご回答（手書き・書き込み用に空けておく）
                    '',
                  ];
                  return (
                    <tr key={r.id}>
                      {cells.map((cell, i) => (
                        <td key={QUESTION_SHEET_COLUMNS[i]} className={`${COLUMNS[i]!.align} ${i === 4 || i === 5 ? 'tabular-nums' : ''}`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </article>
        )}
      </div>
    </main>
  );
}
