import { useState, useRef } from 'react';
import { Upload, FileJson, ChevronRight, Loader2, Download, CircleCheck, Info, FolderOpen, PencilLine } from 'lucide-react';
import { parseCsvFile } from '@/utils/csvParser';
import type { CsvData } from '@/utils/csvParser';
import { normalizeCaseJson } from '@/domain/intake';
import type { IntakeResult } from '@/domain/intake';
import { exportFileName } from '@/domain/exportFileName';

interface Props {
  onCsvLoaded: (data: CsvData) => void;
  onJsonImport: (data: IntakeResult['caseData']) => void;
  onNext: () => void;
  csvData: CsvData | null;
  /** 開いている案件（データ確認・編集まで進んだもの）。あれば戻る導線を出す */
  openCase: { caseName: string; assetCount: number } | null;
  onResumeCase: () => void;
  /** CSV を使わず、1件ずつ入力して始める */
  onStartManual: () => void;
}

export function CsvImportStep({
  onCsvLoaded,
  onJsonImport,
  onNext,
  csvData,
  openCase,
  onResumeCase,
  onStartManual,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const handleCsvFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const data = await parseCsvFile(file);
      setCsvFileName(file.name);
      onCsvLoaded(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'CSV読込エラー');
    } finally {
      setLoading(false);
    }
  };

  const handleJsonFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(`${file.name} は JSON として読めません（壊れているか、別の形式のファイルです）`);
      }
      onJsonImport(normalizeCaseJson(parsed).caseData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON読込エラー');
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) {
      handleJsonFile(file);
    } else {
      handleCsvFile(file);
    }
  };

  const downloadTemplate = () => {
    const header = 'NO,資産名称,資産カテゴリ,取得年月日,耐用年数,取得価額,期末帳簿価額\r\n';
    const sample = '1,本社建物,建物（定額法）,2020-04-01,30,30000000,20000000\r\n';
    const blob = new Blob([`\uFEFF${header}${sample}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportFileName('取込テンプレート', 'csv');
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h2 className="text-xl font-bold text-gray-800">
        データの取り込み
      </h2>

      <p className="text-sm leading-relaxed text-gray-600">
        CSVファイルを取り込むか、保存したJSONファイルから作業を復元してください。CSVが無いときは1件ずつ入力して始められます。
        案件名・課税時期は、取り込み後の「データ確認・編集」で入力します。
      </p>

      {/* 作業中の案件へ戻る（下書きや JSON から開いた案件には CSV が無いので、次へでは進めない） */}
      {openCase && (
        <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2 text-sm text-emerald-900">
            <FolderOpen size={18} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">
                作業中の案件: <span className="break-words">{openCase.caseName.trim() || '案件名未入力'}</span>（{openCase.assetCount}件）
              </p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                新しいCSVを取り込むと、カラムマッピングのあとで資産データが置き換わります。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onResumeCase}
            className="flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 cursor-pointer"
          >
            データ確認・編集へ戻る <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* CSVインポート */}
      <div
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={() => setIsDragOver(true)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragOver(false);
        }}
        className={`bg-white rounded-lg border-2 border-dashed p-5 text-center transition-colors sm:p-8 ${
          isDragOver
            ? 'border-emerald-500 bg-emerald-50'
            : 'border-gray-300 hover:border-emerald-500'
        }`}
      >
        {loading ? (
          <Loader2 size={48} className="mx-auto text-emerald-500 mb-4 animate-spin" />
        ) : (
          <Upload size={48} className="mx-auto text-gray-400 mb-4" />
        )}
        <p className="hidden text-gray-600 mb-2 sm:block">
          {loading ? '読み込み中...' : 'CSV・JSONファイルをドラッグ＆ドロップ'}
        </p>
        <p className="mb-4 text-sm text-gray-600 sm:hidden">取込ファイルを選択してください</p>
        <p className="hidden text-gray-500 text-sm mb-4 sm:block">または</p>
        <div className="flex flex-col gap-3 justify-center sm:flex-row">
          <button
            onClick={() => csvInputRef.current?.click()}
            className="min-h-11 px-4 py-2 bg-emerald-700 text-white rounded-md hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            CSVファイルを選択
          </button>
          <button
            onClick={() => jsonInputRef.current?.click()}
            className="min-h-11 px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <FileJson size={16} />
            JSONファイルから復元
          </button>
          {!openCase && (
            <button
              type="button"
              onClick={onStartManual}
              className="min-h-11 px-4 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <PencilLine size={16} aria-hidden="true" />
              手入力で始める
            </button>
          )}
        </div>
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,.txt"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // 同じファイルを直して選び直したときも change が起きるように空へ戻す
            e.target.value = '';
            if (file) handleCsvFile(file);
          }}
        />
        <input
          ref={jsonInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) handleJsonFile(file);
          }}
        />
      </div>

      {csvFileName && (
        <div role="status" className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-md p-3 text-sm text-emerald-800">
          <CircleCheck size={18} aria-hidden="true" />
          読込済み: {csvFileName}（{csvData?.rows.length ?? 0}件）
        </div>
      )}

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <div className="flex items-start gap-2">
          <Info size={18} className="mt-0.5 shrink-0 text-blue-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">CSVを用意する</p>
            <p className="mt-1 text-xs leading-relaxed text-blue-800">
              1行目を見出しにし、日付はYYYY-MM-DD、金額は半角数字で入力してください。UTF-8とShift_JISに対応しています。
            </p>
            <button
              type="button"
              onClick={downloadTemplate}
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-blue-300 bg-white px-3 py-2 font-medium text-blue-800 transition-colors hover:bg-blue-100 cursor-pointer"
            >
              <Download size={16} aria-hidden="true" />
              CSVテンプレートをダウンロード
            </button>
          </div>
        </div>
      </div>

      {/* 取り込んだ CSV の割り当てへ戻る（読込直後は自動で進むので、戻ってきたときだけ出る） */}
      {csvData && !loading && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onNext}
            className="flex min-h-11 items-center gap-1 rounded-md bg-emerald-700 px-6 py-2 font-medium text-white transition-colors hover:bg-emerald-800 cursor-pointer"
          >
            カラムマッピングへ <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
