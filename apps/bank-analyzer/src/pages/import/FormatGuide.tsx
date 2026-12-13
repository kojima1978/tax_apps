// 取込の手順1:「取込できる形式」（依頼24）。列の表・決まり・ひな形・AI に渡す指示文。
// 中身は server/lib/import の columns.ts（列）と format.ts（決まり・ひな形・指示文）から作り、
// 分類名・キーワード・贈与の閾値は案件のいまの設定をサーバから取る（画面で分類名を持たない）

import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCopy, Download, History, Save } from 'lucide-react';
import { IMPORT_COLUMNS } from '../../../server/lib/import/columns';
import { ERA_CHOICES, type EraChoice } from '../../../server/lib/import/eralessDates';
import { aiInstruction, classificationInstruction, extractGeminiResponse, extractImprovementResponse, IMPORT_RULES, templateCsv, type ImportFormat } from '../../../server/lib/import/format';
import { exportFileName } from '../../../server/lib/exportFileName';
import { Dialog } from '../../components/Dialog';
import { api, errorMessage, saveBlob } from '../../lib/api';

export const FORMAT_GUIDE_ID = 'import-format-guide';

function downloadTemplate() {
  // BOM を付ける（Excel で開いたときに文字化けしない）
  saveBlob(new Blob(['﻿', templateCsv()], { type: 'text/csv;charset=utf-8' }), exportFileName('取込のひな形', 'csv'));
}

type Props = { caseId: string; open: boolean; onToggle: (open: boolean) => void; variant: 'ai' | 'file'; stage: ImproveKind; onStage: (stage: ImproveKind) => void; onPaste: (csv: string) => void };
type ImproveKind = 'ocr' | 'classification';

export function FormatGuide({ caseId, open, onToggle, variant, stage, onStage, onPaste }: Props) {
  const [format, setFormat] = useState<ImportFormat | null>(null);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState<{ kind: ImproveKind; ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const instructionRef = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  // 指示文に足す、分かっていること（任意。依頼27）
  const [era, setEra] = useState<EraChoice | ''>('');
  const [period, setPeriod] = useState('');
  const [newRules, setNewRules] = useState('');
  const [historyVersion, setHistoryVersion] = useState('');
  const [improveOpen, setImproveOpen] = useState(false);
  const [geminiResponse, setGeminiResponse] = useState('');
  const [classificationResponse, setClassificationResponse] = useState({ raw: '', csv: '' });
  const [improveKind, setImproveKind] = useState<ImproveKind>('ocr');

  const loadFormat = async () => {
    const next = await api.get<ImportFormat>(`/cases/${caseId}/import/format`);
    setFormat(next);
    setLoadError('');
    return next;
  };
  useEffect(() => {
    setFormat(null);
    void loadFormat().catch((e) => setLoadError(errorMessage(e)));
  }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fullInstruction = (f: ImportFormat) =>
    aiInstruction(f, { era: era || null, period }, { output: 'csv', extraRules: f.ocrPrompt?.currentRules, ocrOnly: true, includeImprovement: true });
  const fullClassificationInstruction = (f: ImportFormat) => classificationInstruction(f, f.classificationPrompt?.currentRules);
  const ocrInstruction = useMemo(() => format ? fullInstruction(format) : '', [format, era, period]);
  const categoryInstruction = useMemo(() => format ? fullClassificationInstruction(format) : '', [format]);

  const instruction = stage === 'ocr' ? ocrInstruction : categoryInstruction;
  const instructionId = stage === 'ocr' ? 'ocrInstruction' : 'classificationInstruction';
  const responseId = stage === 'ocr' ? 'ocrResponse' : 'classificationResponse';
  const response = stage === 'ocr' ? geminiResponse : classificationResponse.raw;
  const stageName = stage === 'ocr' ? '文字認識' : '分類';
  const version = (stage === 'ocr' ? format?.ocrPrompt : format?.classificationPrompt)?.currentVersion;
  const ocrCsv = useMemo(() => extractGeminiResponse(geminiResponse).csv, [geminiResponse]);
  const csv = stage === 'ocr' ? ocrCsv : classificationResponse.csv;
  const hasCsv = !!csv;
  useEffect(() => { setPreview(false); setCopyStatus(null); setStatus(null); }, [stage]);

  const copyInstruction = async (kind: ImproveKind) => {
    const text = instruction;
    const field = instructionRef.current;
    if (!text || !field) return;
    setCopyStatus(null);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(text);
      setCopyStatus({ kind, ok: true, text: 'コピーしました。AIの入力欄へ貼り付けてください。' });
    } catch {
      setPreview(true);
      field.hidden = false;
      field.focus();
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* 手動コピーへ案内する */ }
      setCopyStatus(copied
        ? { kind, ok: true, text: 'コピーしました。AIの入力欄へ貼り付けてください。' }
        : { kind, ok: false, text: '自動コピーできませんでした。依頼文を選択したので、Ctrl+Cでコピーしてください。' });
    }
  };

  const saveForExcel = () => {
    if (!csv) return;
    saveBlob(new Blob(['\ufeff', csv, '\r\n'], { type: 'text/csv;charset=utf-8' }), exportFileName('AI文字認識_修正用', 'csv'));
    setStatus({ ok: true, text: 'Excelで列ごとに開けるCSVを保存しました。内容を確認・修正してから分類工程へ進んでください。' });
  };

  const saveRules = async () => {
    setBusy(true); setStatus(null);
    try {
      const improved = extractImprovementResponse(newRules);
      if (!improved.rules) throw new Error('改善後のルール全文を貼り付けてください。');
      const endpoint = improveKind === 'ocr' ? 'ocr-prompt' : 'classification-prompt';
      const note = (improved.changes || 'AIが生成した改善後のルール全文').slice(0, 1000);
      const res = await api.post<{ version: number; message: string }>(`/cases/${caseId}/import/${endpoint}`, { rules: improved.rules, note });
      setStatus({ ok: true, text: res.message });
      await loadFormat();
      setCopyStatus(null);
      setNewRules('');
      setImproveOpen(false);
    } catch (e) { setStatus({ ok: false, text: errorMessage(e) }); }
    finally { setBusy(false); }
  };

  const chooseHistory = (value: string) => {
    setHistoryVersion(value);
    const history = improveKind === 'ocr' ? format?.ocrPrompt : format?.classificationPrompt;
    const row = history?.versions.find((v) => String(v.version) === value);
    if (row) setNewRules(row.rules);
  };

  const openImprovement = (kind: ImproveKind) => {
    const raw = kind === 'ocr' ? geminiResponse : classificationResponse.raw;
    const hasImprovedRules = /^#{1,6}\s*改善後のルール全文\s*$/m.test(raw);
    setImproveKind(kind); setNewRules(hasImprovedRules ? raw : ''); setHistoryVersion(''); setStatus(null); setImproveOpen(true);
  };

  const currentImprovementRules = improveKind === 'ocr' ? format?.ocrPrompt?.currentRules ?? '' : format?.classificationPrompt?.currentRules ?? '';
  const parsedImprovement = extractImprovementResponse(newRules);
  const improvementDiff = ruleLineDiff(currentImprovementRules, parsedImprovement.rules);

  return (
    <div id={FORMAT_GUIDE_ID} tabIndex={-1} className="mt-4 scroll-mt-20 space-y-3 outline-none">
      {variant === 'ai' && <section className="space-y-4" aria-label="PDFをAIで処理">
        <p className="text-sm text-slate-600">Gemini・ChatGPT・Claudeなどの外部AIを使います。通帳の情報を送信してよいか、事前に確認してください。</p>
        <div role="group" aria-label="AIの作業手順" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          {([['ocr', '1. 文字認識'], ['classification', '2. 分類']] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={stage === key} onClick={() => onStage(key)}
              className={`min-h-11 rounded-md text-sm font-semibold ${stage === key ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:bg-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>
        {stage === 'ocr' ? <div>
            <h2 className="font-semibold">通帳PDFと依頼文をAIに送る</h2>
            <p className="mt-1 text-sm text-slate-600">元号が分かる場合はコピー前に選んでください。不明な場合や複数の元号が混在するときは、取込時に確認できます。</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr]">
              <label className="text-sm">元号（任意）
                <select id="ocrEra" className="input mt-1" value={era} onChange={(e) => { setEra(e.target.value as EraChoice | ''); setCopyStatus(null); }}>
                  <option value="">不明・混在</option>
                  {ERA_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <label className="text-sm">通帳の期間（任意）
                <input id="ocrPeriod" className="input mt-1" value={period} placeholder="例：平成30年3月〜31年4月" onChange={(e) => { setPeriod(e.target.value); setCopyStatus(null); }} />
              </label>
            </div>
        </div> : <div>
          <h2 className="font-semibold">確認済みの表と依頼文をAIに送る</h2>
          <p className="mt-1 text-sm text-slate-600">案件の分類項目と判定基準は依頼文に入っています。Excelで修正した場合は、修正後の表をAIに渡してください。</p>
        </div>}

        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className="btn btn-primary min-h-11" onClick={() => void copyInstruction(stage)} disabled={!instruction}>
              <ClipboardCopy size={16} aria-hidden="true" />{stageName}の依頼文をコピー
            </button>
            <button type="button" className="py-2 text-sm text-blue-800 underline" aria-expanded={preview}
              aria-controls={instructionId} onClick={() => setPreview(!preview)}>{preview ? '依頼文を閉じる' : '依頼文を見る'}</button>
          </div>
          {loadError && <p role="alert" className="mt-2 text-sm text-red-800">{loadError} <button type="button" className="underline" onClick={() => void loadFormat().catch((e) => setLoadError(errorMessage(e)))}>依頼文を再読み込み</button></p>}
          {copyStatus?.kind === stage && <p role="status" className={`mt-2 text-sm ${copyStatus.ok ? 'text-emerald-800' : 'text-amber-900'}`}>{copyStatus.text}</p>}
          <textarea id={instructionId} aria-label={stageName + 'の依頼文'} ref={instructionRef} hidden={!preview}
            className="input mt-2 h-60 resize-y font-mono text-xs" readOnly value={instruction} placeholder="依頼文を読み込んでいます…" />
        </div>

        <div className="border-t border-slate-200 pt-4">
          <label htmlFor={responseId} className="font-semibold">{stage === 'ocr' ? '文字認識の結果を確認する' : 'AIの分類結果を貼り付ける'}</label>
          <p className="mt-1 text-sm text-slate-600">{stage === 'ocr'
            ? 'PDFと照合し、日付・摘要・金額・残高を確認します。Excelで修正する場合は、ここにAIの回答を貼り付けてください。'
            : 'AIの回答全体、または見出しを含む表を貼り付けてください。口座の確認後に取引を修正できます。'}</p>
          <textarea id={responseId} className="input mt-2 min-h-28 resize-y font-mono text-sm" value={response}
            onChange={(e) => {
              const raw = e.target.value;
              setStatus(null);
              if (stage === 'ocr') setGeminiResponse(raw);
              else {
                const nextCsv = extractGeminiResponse(raw).csv;
                setClassificationResponse({ raw, csv: nextCsv });
                onPaste(nextCsv);
              }
            }}
            placeholder={stage === 'ocr' ? '文字認識の回答を貼り付け（任意）' : '分類済みCSVを含む回答を貼り付け'} />
          {response.trim() && <p role="status" className={`mt-1 text-sm ${hasCsv ? 'text-emerald-800' : 'text-red-800'}`}>
            {hasCsv ? (stage === 'ocr' ? '取引データを抽出しました。' : '取引データを抽出しました。次に口座を確認してください。')
              : '取引データが見つかりません。日付・摘要・払戻額・お預り額を含む見出し行から貼り付けてください。'}
          </p>}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {stage === 'ocr' && <button type="button" className="btn btn-secondary" disabled={!hasCsv} onClick={saveForExcel}><Download size={16} aria-hidden="true" />Excelで開けるCSVを保存</button>}
            <button type="button" className="inline-flex items-center gap-1 py-2 text-sm text-blue-800 hover:underline" onClick={() => openImprovement(stage)}>
              <History size={15} aria-hidden="true" />{stage === 'ocr' ? '文字認識の精度を改善' : '分類精度を改善'}{version && <span className="text-xs text-slate-500">Ver.{version}</span>}
            </button>
          </div>
        </div>
        {status && !improveOpen && <p role="status" className={`rounded px-3 py-2 text-sm ${status.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{status.text}</p>}
      </section>}

      {variant === 'file' && <div className="flex flex-wrap items-start justify-between gap-2">
      <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}>
        <Download size={16} aria-hidden="true" />CSVひな形をダウンロード
      </button>
      <details className="min-w-0 open:w-full" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
        <summary className="cursor-pointer py-2 text-sm font-medium text-blue-800 hover:underline">取込できるファイル形式・列を確認</summary>
        <div className="space-y-3 border-t border-slate-200 px-4 py-3 text-sm">
          <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
          {IMPORT_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
          </ul>
          <div className="overflow-x-auto">
          <table className="table-base text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="whitespace-nowrap">列の名前</th>
                <th className="whitespace-nowrap">必須</th>
                <th>書き方</th>
              </tr>
            </thead>
            <tbody>
              {IMPORT_COLUMNS.map((c) => (
                <tr key={c.key}>
                  <td className="whitespace-nowrap font-medium">
                    {c.name}
                    {c.aliases.length > 0 && <span className="block text-xs font-normal text-slate-500">（{c.aliases.join('・')} も可）</span>}
                  </td>
                  <td className={`whitespace-nowrap ${c.required ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{c.required ? '必須' : '任意'}</td>
                  <td>{c.format}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="text-xs text-slate-500">元号の無い日付は、取込の手順3でまとめて指定できます。</p>
        </div>
      </details>
      </div>}

      {variant === 'ai' && <Dialog open={improveOpen} onClose={() => setImproveOpen(false)} title={improveKind === 'ocr' ? '文字認識の精度を改善' : '分類の精度を改善'} size="lg" footer={<button type="button" className="btn btn-secondary" onClick={() => setImproveOpen(false)}>閉じる</button>}>
        <div className="space-y-4 text-sm">
          <p className="rounded bg-blue-50 px-3 py-2 text-blue-900">間違いの修正と改善文の作成は、利用中のAIとの同じ会話で行います。正しい結果になった後、AIが返した改善部分だけをここへ登録します。</p>

          <label className="block font-medium text-slate-800">AIが出力した改善結果
            <textarea data-autofocus className="input mt-1 min-h-44 w-full" value={newRules} onChange={(e) => setNewRules(e.target.value)} placeholder={'# 改善後のルール全文\n- 過去の有効なルールを含む全文\n\n# 今回の変更点\n- 追加・整理した内容'} />
          </label>
          <p className="text-xs text-slate-500">修正済みCSVを含むAIの回答全体を貼り付けても、改善ルールと変更点だけを取り出します。</p>

          {parsedImprovement.changes && <div className="rounded bg-slate-50 px-3 py-2 text-slate-700"><strong className="block text-xs">今回の変更点</strong><p className="mt-1 whitespace-pre-wrap text-xs">{parsedImprovement.changes}</p></div>}

          {parsedImprovement.rules && <section className="rounded border border-slate-200 p-3" aria-labelledby="ruleDiffTitle">
            <h3 id="ruleDiffTitle" className="font-semibold text-slate-800">現在のルールとの差</h3>
            {improvementDiff.added.length === 0 && improvementDiff.removed.length === 0
              ? <p className="mt-2 text-sm text-amber-800">現在のルールと同じ内容です。</p>
              : <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <RuleDiffList title={`追加・変更 ${improvementDiff.added.length}件`} lines={improvementDiff.added} tone="add" />
                  <RuleDiffList title={`削除 ${improvementDiff.removed.length}件`} lines={improvementDiff.removed} tone="remove" />
                </div>}
          </section>}

          <div className="flex flex-wrap items-end gap-3">
            <button type="button" className="btn btn-primary" disabled={busy || !parsedImprovement.rules || (improvementDiff.added.length === 0 && improvementDiff.removed.length === 0)} onClick={() => void saveRules()}><Save size={16} />次回用として保存</button>
            {((improveKind === 'ocr' ? format?.ocrPrompt : format?.classificationPrompt)?.versions.length ?? 0) > 1 && <label className="text-xs text-slate-600">過去の版を再利用
              <select className="input mt-1 block w-auto text-sm" value={historyVersion} onChange={(e) => chooseHistory(e.target.value)}><option value="">選択してください</option>{(improveKind === 'ocr' ? format!.ocrPrompt! : format!.classificationPrompt!).versions.map((v) => <option key={v.version} value={v.version}>Ver.{v.version}{v.note ? `・${v.note.slice(0, 24)}` : ''}</option>)}</select>
            </label>}
          </div>
          {status && <p role="status" className={`rounded px-3 py-2 ${status.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{status.text}</p>}
        </div>
      </Dialog>}
    </div>
  );
}

function ruleLineDiff(current: string, next: string) {
  const lines = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const currentLines = lines(current);
  const nextLines = lines(next);
  const currentSet = new Set(currentLines);
  const nextSet = new Set(nextLines);
  return {
    added: nextLines.filter((line) => !currentSet.has(line)),
    removed: currentLines.filter((line) => !nextSet.has(line)),
  };
}

function RuleDiffList({ title, lines, tone }: { title: string; lines: string[]; tone: 'add' | 'remove' }) {
  const colors = tone === 'add' ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900';
  return <div className={`rounded px-3 py-2 ${colors}`}>
    <strong className="text-xs">{title}</strong>
    {lines.length > 0 ? <ul className="mt-1 max-h-32 list-disc space-y-1 overflow-y-auto pl-4 text-xs">{lines.map((line) => <li key={line}>{line}</li>)}</ul> : <p className="mt-1 text-xs">なし</p>}
  </div>;
}
