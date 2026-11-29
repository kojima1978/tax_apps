import { useState } from 'react';
import { Link } from 'react-router-dom';
import { STRATEGY_HEADERS, STRATEGY_SAMPLE, type StrategyRow } from '@/constants/strategyTable';
import { createStrategyWorkbook, parseStrategyTable, strategyMarkdown } from '@/utils/strategyTable';
import { exportFileName } from '@/utils/exportFileName';
import { useCompanyInfo, type CompanyInfo } from '@/shared/staff-directory/company';
import { ResourceFormModal } from './ResourcesPage';
import { StrategyDocument } from './StrategyDocument';

const button = 'min-h-11 cursor-pointer rounded-lg border border-emerald-700 px-4 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950';
const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StrategyTablePage() {
  const { companies } = useCompanyInfo();
  const [title, setTitle] = useState('相続税対策の一覧表');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<StrategyRow[]>(() => STRATEGY_SAMPLE.map((row) => [...row]));
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [registration, setRegistration] = useState<{ file: File; title: string } | null>(null);
  const valid = title.trim() !== '' && rows.length > 0 && rows.every((row) => row.every((cell) => cell.trim() !== ''));

  const output = async (register: boolean) => {
    setError('');
    if (!valid) { setError('タイトルと表のすべての欄を入力してください。'); return; }
    setBusy(true);
    try {
      const bytes = await createStrategyWorkbook({ title: title.trim(), note, rows });
      const file = new File([bytes as BlobPart], exportFileName(title, 'xlsx'), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      if (register) setRegistration({ file, title: title.trim() });
      else { downloadFile(file, file.name); setMessage('Excelを出力しました。参考資料マスタの「追加」から取り込むこともできます。'); }
    } catch {
      setError('Excelの作成に失敗しました。もう一度お試しください。');
    } finally { setBusy(false); }
  };

  const importTable = () => {
    try {
      const imported = parseStrategyTable(source);
      setRows(imported);
      setError('');
      setMessage(`${imported.length}項目を取り込みました。表の内容を確認して出力してください。`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '取り込みに失敗しました。'); }
  };

  return <main className="mx-auto max-w-7xl p-4 md:p-8">
    <div className="no-print mb-5 space-y-4">
      <Link to="/resources" className="inline-flex min-h-11 items-center text-sm font-bold text-emerald-700 dark:text-emerald-300">参考資料に戻る</Link>
      <div><h1 className="text-2xl font-bold">相続税対策の資料作成</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">表を取り込んで編集し、配布用の一覧表として出力できます。最初に10項目のサンプルを表示しています。</p></div>
      <details className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <summary className="min-h-8 cursor-pointer font-bold">Markdownの表を取り込む</summary>
        <p className="my-3 text-sm">見出しが「分類／具体的な対策／効果の仕組み／主な注意点・制約」の表を貼り付けるか、Markdown・テキストファイルを選びます。取り込むと編集中の表を置き換えます。</p>
        <label className="block text-sm">表の原稿<textarea aria-label="表の原稿" value={source} onChange={(event) => setSource(event.target.value)} rows={7} className={`${input} mt-1 font-mono`} placeholder="| 分類 | 具体的な対策 | 効果の仕組み | 主な注意点・制約 |" /></label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="text-sm">原稿ファイル<input aria-label="原稿ファイル" type="file" accept=".md,.txt,text/plain,text/markdown" className="ml-2 max-w-full" onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size > 1024 * 1024) { setError('原稿ファイルは1MB以下にしてください。'); return; }
            try { setSource(await file.text()); setError(''); } catch { setError('原稿ファイルを読み込めませんでした。'); }
            event.target.value = '';
          }} /></label>
          <button type="button" className={button} onClick={importTable}>表を取り込む</button>
        </div>
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">資料タイトル<input value={title} onChange={(event) => setTitle(event.target.value)} className={`${input} mt-1`} /></label>
        <label className="text-sm font-bold">資料末尾の備考<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={1} className={`${input} mt-1`} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => void output(false)}>Excel出力</button>
        <button className={button} disabled={busy} onClick={() => void output(true)}>参考資料に登録</button>
        <button className={button} onClick={() => { if (valid) window.print(); else setError('タイトルと表のすべての欄を入力してください。'); }}>印刷／PDF保存</button>
        <button className={button} onClick={() => { if (!valid) { setError('タイトルと表のすべての欄を入力してください。'); return; } downloadFile(new Blob([strategyMarkdown(rows)], { type: 'text/plain;charset=utf-8' }), exportFileName(title, 'txt')); setMessage('再取り込み用の表原稿を保存しました。タイトル・備考は原稿に含みません。'); }}>表原稿を保存</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{message}</p>}
      <p className="text-sm text-slate-500 dark:text-slate-400">入力はこの画面を離れると消えます。続けて編集するときは「表原稿を保存」で控えを取り、次回取り込んでください。</p>
    </div>

    <section className="no-print rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{rows.length}項目・各欄を直接編集できます</span>
        <button className={button} disabled={rows.length >= 100} onClick={() => setRows((current) => [...current, ['', '', '', '']])}>行を追加</button>
      </div>
      <div className="strategy-table-wrap overflow-x-auto"><table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
        <thead><tr>{STRATEGY_HEADERS.map((header, col) => <th key={header} className={`border border-slate-300 bg-emerald-50 p-3 text-left text-emerald-950 ${col === 0 ? 'w-[16%]' : col === 1 ? 'w-[22%]' : 'w-[31%]'}`}>{header}</th>)}<th className="no-print w-16 border border-slate-300 p-1">操作</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, col) => <td key={col} className="border border-slate-300 p-2 align-top">
          <textarea aria-label={`${index + 1}行目 ${STRATEGY_HEADERS[col]}`} value={cell} rows={5} className={`${input} no-print min-h-28 resize-y border-0 p-1`} onChange={(event) => setRows((current) => current.map((item, i) => i === index ? item.map((value, c) => c === col ? event.target.value : value) as StrategyRow : item))} />
          <span className="hidden whitespace-pre-wrap print:inline">{cell}</span>
        </td>)}<td className="no-print border border-slate-300 p-1 align-top"><button aria-label={`${index + 1}行目を削除`} className="min-h-11 w-full rounded text-sm text-red-700 hover:bg-red-50 dark:text-red-300" onClick={() => setRows((current) => current.filter((_row, i) => i !== index))}>削除</button></td></tr>)}</tbody>
      </table></div>
      {note && <p className="mt-4 whitespace-pre-wrap text-sm">{note}</p>}
    </section>
    <div className="hidden print:block"><StrategyDocument title={title} note={note} rows={rows} /></div>
    {registration && <div className="no-print"><ResourceFormModal resource={null} initialFile={registration.file} initialTitle={registration.title} companies={companies.filter((company): company is CompanyInfo & { id: number } => company.id !== null)} onClose={() => setRegistration(null)} onSaved={() => setMessage('参考資料に登録しました。「参考資料に戻る」から確認できます。')} /></div>}
  </main>;
}
