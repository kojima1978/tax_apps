// 取込の手順1:「取込できる形式」（依頼24）。列の表・決まり・ひな形・AI に渡す指示文。
// 中身は server/lib/import の columns.ts（列）と format.ts（決まり・ひな形・指示文）から作り、
// 分類名・キーワード・贈与の閾値は案件のいまの設定をサーバから取る（画面で分類名を持たない）

import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCopy, Download, History, Save } from 'lucide-react';
import { IMPORT_COLUMNS } from '../../../server/lib/import/columns';
import { ERA_CHOICES, type EraChoice } from '../../../server/lib/import/eralessDates';
import { aiInstruction, classificationInstruction, extractGeminiResponse, IMPORT_RULES, templateCsv, type ImportFormat } from '../../../server/lib/import/format';
import { exportFileName } from '../../../server/lib/exportFileName';
import { reviewRules } from './ruleReview';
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
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [historyVersion, setHistoryVersion] = useState('');
  const [improveOpen, setImproveOpen] = useState(false);
  const [geminiResponse, setGeminiResponse] = useState('');
  const [classificationResponse, setClassificationResponse] = useState({ raw: '', csv: '' });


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
  const prompt = stage === 'ocr' ? format?.ocrPrompt : format?.classificationPrompt;
  const version = prompt?.currentVersion;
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

  const previous = prompt?.versions.filter((v) => v.version !== version && v.rules.trim()) ?? [];
  const draft = drafts[historyVersion] ?? previous.find((v) => String(v.version) === historyVersion)?.rules ?? '';
  const review = useMemo(() => reviewRules(prompt?.currentRules ?? '', draft), [prompt, draft]);

  const openImprovement = () => {
    const hasRules = /^#{1,6}\s*改善後のルール全文\s*$/m.test(response);
    setDrafts({ '': hasRules ? response : '' });
    setHistoryVersion('');
    setStatus(null);
    setImproveOpen(true);
  };

  const closeImprovement = () => {
    setImproveOpen(false);
    setDrafts({});
    setHistoryVersion('');
  };

  const saveRules = async () => {
    if (!review.canSave || busy || !prompt) return;
    setBusy(true);
    setStatus(null);
    try {
      const endpoint = stage === 'ocr' ? 'ocr-prompt' : 'classification-prompt';
      const note = (review.changes || (historyVersion ? `Ver.${historyVersion}をもとに更新` : '改善ルールを更新')).slice(0, 1000);
      const res = await api.post<{ version: number; message: string }>(`/cases/${caseId}/import/${endpoint}`, { rules: review.rules, note });
      setStatus({ ok: true, text: res.message });
      setCopyStatus(null);
      closeImprovement();
      await loadFormat().catch(() => {
        setFormat(null);
        setLoadError('保存済みの依頼文を取得できませんでした。');
      });
    } catch (e) { setStatus({ ok: false, text: errorMessage(e) }); }
    finally { setBusy(false); }
  };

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
            <button type="button" className="inline-flex items-center gap-1 py-2 text-sm text-blue-800 hover:underline" disabled={busy || !prompt} onClick={openImprovement}>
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

      {variant === 'ai' && <Dialog open={improveOpen} onClose={closeImprovement}
        title={stage === 'ocr' ? '文字認識の精度を改善' : '分類精度を改善'} size="lg"
        footer={<>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={closeImprovement}>キャンセル</button>
          <button type="button" className="btn btn-primary min-h-11" disabled={busy || !prompt || !review.canSave} onClick={() => void saveRules()}>
            <Save size={16} aria-hidden="true" />{busy ? '保存中…' : '次回用に保存'}
          </button>
        </>}>
        <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
          <p className="rounded-md bg-blue-50 px-3 py-2 text-blue-950">
            <strong>全案件共通</strong>の{stageName}ルールです。次回の依頼文から適用され、今回の取引は変わりません。
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="improvedRules" className="font-semibold">{historyVersion ? '過去のルールを編集' : 'AIの改善結果を貼り付け'}</label>
            {previous.length > 0 && <select aria-label="入力元" className="input min-w-0 max-w-full sm:w-60" disabled={busy}
              value={historyVersion} onChange={(e) => { setHistoryVersion(e.target.value); setStatus(null); }}>
              <option value="">AIの回答・直接入力</option>
              <optgroup label="過去の版を再利用">
                {previous.map((v) => <option key={v.version} value={v.version}>Ver.{v.version}　{v.note.slice(0, 24)}</option>)}
              </optgroup>
            </select>}
          </div>
          <div className="space-y-2">
            <p id="ruleHint" className="text-slate-600">{historyVersion
              ? '保存すると新しい版が作成されます。「AIの回答・直接入力」に戻ると入力中の内容を確認できます。'
              : '同じAIの会話で誤りを指摘し、「# 改善後のルール全文」を含む回答か、ルール本文だけを貼り付けてください。'}</p>
            <textarea id="improvedRules" data-autofocus disabled={busy} aria-describedby="ruleHint" aria-invalid={!!review.error}
              className="input min-h-32 resize-y leading-relaxed" value={draft}
              onChange={(e) => { setDrafts({ ...drafts, [historyVersion]: e.target.value }); setStatus(null); }}
              placeholder={'# 改善後のルール全文\n- 引き続き使うルール\n- 新しいルール\n\n# 今回の変更点\n- 修正した内容'} />
            {review.error && <p role="alert" className="text-red-800">{review.error}</p>}
          </div>

          <section className="space-y-2 border-t border-slate-200 pt-3" aria-label="保存前の確認">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">変更内容</h3>
              <span className="text-xs text-slate-600">現在の依頼文 Ver.{prompt?.currentVersion}</span>
            </div>
            <p role="status" className="text-slate-700">
              {review.error || !review.rules ? '入力すると、追加・削除されるルールが表示されます。'
                : review.canSave ? `追加 ${review.added.length}行　削除 ${review.removed.length}行` : '現在のルールと同じです。'}
            </p>
            {review.canSave && <>
              {review.changes && <p className="whitespace-pre-wrap text-slate-700">{review.changes}</p>}
              <div className={review.added.length && review.removed.length ? 'grid gap-2 sm:grid-cols-2' : ''}>
                {review.added.length > 0 && <RuleDiffList title="追加" lines={review.added} tone="add" />}
                {review.removed.length > 0 && <RuleDiffList title="削除" lines={review.removed} tone="remove" />}
              </div>
              <details>
                <summary className="cursor-pointer py-1 text-blue-800">保存するルール全文</summary>
                <p className="whitespace-pre-wrap rounded bg-slate-50 p-3">{review.rules}</p>
              </details>
            </>}
            {prompt?.currentRules && <details>
              <summary className="cursor-pointer py-1 text-blue-800">現在のルール全文</summary>
              <p className="whitespace-pre-wrap rounded bg-slate-50 p-3">{prompt.currentRules}</p>
            </details>}
          </section>
          {status && !status.ok && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-red-800">{status.text}</p>}
        </div>
      </Dialog>}
    </div>
  );
}

function RuleDiffList({ title, lines, tone }: { title: string; lines: string[]; tone: 'add' | 'remove' }) {
  const colors = tone === 'add' ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900';
  return <div className={`rounded px-3 py-2 ${colors}`}>
    <strong className="text-xs">{title}</strong>
    <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
  </div>;
}
