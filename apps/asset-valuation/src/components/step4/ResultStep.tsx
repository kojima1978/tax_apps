import { useMemo, useState, useCallback } from 'react';
import { Download, FileJson, FilePlus2, Loader2, Info, ChevronRight } from 'lucide-react';
import { StepNavigation } from '@/components/StepNavigation';
import { scrollToCategory } from '@/components/CategoryNav';
import type { Asset } from '@/domain/types';
import { groupByLabel } from '@/domain/types';
import { ExcelPreview } from '@/components/step3/ExcelPreview';
import { getCalculationTooltip } from '@/utils/calculation';
import { formatYen, compareAssetNo } from '@/utils/formatters';

interface Props {
  caseName: string;
  taxDate: string;
  assets: Asset[];
  /** Step3で入れ替えたカテゴリの表示順 */
  labelOrder: string[];
  onExportExcel: () => Promise<void>;
  onExportJson: () => void;
  onBack: () => void;
  onGoToStep1: () => void;
  /** いまの案件を閉じて Step 1 から新しく始める */
  onStartNewCase: () => void;
}

export function ResultStep({
  caseName,
  taxDate,
  assets,
  labelOrder,
  onExportExcel,
  onExportJson,
  onBack,
  onGoToStep1,
  onStartNewCase,
}: Props) {
  const [excelLoading, setExcelLoading] = useState(false);

  const [excelError, setExcelError] = useState(false);

  const handleExcelExport = useCallback(async () => {
    setExcelError(false);
    setExcelLoading(true);
    // スピナーを描画してから重い生成処理に入る。
    // requestAnimationFrame は非表示タブでは発火しないので、タイマーで必ず先へ進める
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 50);
      requestAnimationFrame(() => {
        clearTimeout(timer);
        resolve();
      });
    });
    try {
      await onExportExcel();
    } catch (err) {
      console.error('Excel出力に失敗しました', err);
      setExcelError(true);
    } finally {
      setExcelLoading(false);
    }
  }, [onExportExcel]);
  const grandTotalAcquisition = assets.reduce(
    (s, a) => s + a.acquisitionCost,
    0
  );
  const grandTotalEvaluation = assets.reduce(
    (s, a) => s + (a.evaluationAmount ?? 0),
    0
  );

  const labelGroups = useMemo(
    () => groupByLabel(assets, labelOrder),
    [assets, labelOrder]
  );
  const basisGroups = useMemo(
    () =>
      groupByLabel(
        assets.filter((a) => a.evaluationAmount !== null),
        labelOrder
      ).map(([label, items]) => [label, items.sort((a, b) => compareAssetNo(a.no, b.no))] as [string, Asset[]]),
    [assets, labelOrder]
  );

  return (
    <div className="space-y-6 print:space-y-3">
      <div className="sticky top-14 z-40 -mx-4 flex flex-col justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center print:static print:py-0 print:border-0 print:shadow-none">
        <h2 className="text-xl font-bold text-gray-800">
          計算結果
        </h2>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            onClick={handleExcelExport}
            disabled={excelLoading}
            className="flex min-h-11 items-center gap-2 px-4 py-2 bg-emerald-700 text-sm font-medium text-white rounded-md hover:bg-emerald-800 cursor-pointer transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {excelLoading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {excelLoading ? '出力中...' : 'Excel出力'}
          </button>
          <button
            onClick={onExportJson}
            className="flex min-h-11 items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm transition-colors hover:bg-gray-50 cursor-pointer"
          >
            <FileJson size={16} aria-hidden="true" /> JSONバックアップ
          </button>
        </div>
      </div>

      {excelError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 print:hidden">
          Excelファイルを作れませんでした。もう一度お試しください。続く場合は「JSONバックアップ」で入力内容を保存してから、画面を開き直してください。
        </p>
      )}

      {/* 印刷設定はライブラリ側で出力できないため、手順を案内する */}
      <details className="group -mt-2 text-xs text-gray-600 print:hidden">
        <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 hover:text-emerald-700">
          <Info size={15} className="shrink-0" aria-hidden="true" /> Excelを印刷するときの設定
          <ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <p className="pl-5 leading-relaxed">
          Excelで開いた後に［ページレイアウト］→［印刷の向き: 横］、［拡大縮小: すべての列を1ページに印刷］を指定してください。
        </p>
      </details>

      {/* サマリー */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm print:p-3 print:shadow-none">
          <div className="text-sm text-gray-500">取得価額合計（{assets.length}件）</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-gray-800">
            ¥{formatYen(grandTotalAcquisition)}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 border-l-4 border-l-emerald-600 bg-emerald-50 p-4 shadow-sm print:p-3 print:shadow-none">
          <div className="text-sm font-medium text-emerald-700">相続税評価額合計</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-900">
            ¥{formatYen(grandTotalEvaluation)}
          </div>
        </div>
      </div>

      {/* カテゴリ別サマリー（クリックで下の表へジャンプ） */}
      <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm print:p-3 print:shadow-none">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="text-sm font-bold text-gray-700">
            カテゴリ別内訳（評価額）
          </h3>
          <p className="text-xs text-gray-500 print:hidden">
            行をクリックすると下の表の該当カテゴリへ移動します。
          </p>
        </div>
        <div className="gap-x-8 lg:columns-2 print:columns-2">
          {labelGroups.map(([label, catAssets]) => {
            const total = catAssets.reduce(
              (s, a) => s + (a.evaluationAmount ?? 0),
              0
            );
            const within3 = catAssets.filter((a) => a.isWithin3Years).length;
            return (
              <button
                key={label}
                onClick={() => scrollToCategory(label)}
                className="flex min-h-11 w-full break-inside-avoid print:min-h-0 print:py-0.5 items-center justify-between gap-3 border-b border-gray-100 px-2 py-1.5 text-sm transition-colors hover:bg-emerald-50 cursor-pointer"
                title={`${label} へ移動`}
              >
                <span className="min-w-0 text-gray-600 flex items-center gap-2 text-left">
                  <ChevronRight size={15} className="shrink-0 text-emerald-600 print:hidden" aria-hidden="true" />
                  <span className="break-words">{label}（{catAssets.length}件）</span>
                  {within3 > 0 && (
                    <span className="shrink-0 whitespace-nowrap px-1 rounded bg-yellow-100 border border-yellow-300 text-yellow-800 text-xs">
                      3年以内 {within3}件
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-gray-800">{formatYen(total)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Excelプレビュー */}
      <ExcelPreview
        caseName={caseName}
        taxDate={taxDate}
        assets={assets}
        labelOrder={labelOrder}
      />

      {/* 計算根拠一覧（カテゴリ別・NO昇順） */}
      <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm print:p-3 print:shadow-none">
        <h3 className="text-sm font-bold text-gray-700 mb-3">
          計算根拠一覧
        </h3>
        <div className="space-y-4 text-xs print:space-y-2">
          {basisGroups.map(([label, catAssets]) => {
            return (
              <div key={label}>
                <div className="text-xs font-bold text-emerald-700 mb-1 print:break-after-avoid">
                  {label}
                </div>
                <div className="space-y-1 pl-2">
                  {catAssets.map((asset) => (
                    <div key={asset.id} className="flex flex-wrap gap-x-2 break-inside-avoid sm:flex-nowrap">
                      <span className="w-14 shrink-0 tabular-nums text-gray-500">
                        {asset.no}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-gray-600 sm:w-48 sm:flex-none">
                        {asset.name}
                      </span>
                      <span className="w-full min-w-0 pl-16 text-gray-700 whitespace-pre-line sm:w-auto sm:flex-1 sm:pl-0">
                        {getCalculationTooltip(asset)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <StepNavigation
        onBack={onBack}
        onNext={onStartNewCase}
        onGoToStep1={onGoToStep1}
        nextLabel="新規案件を開始"
        nextSecondary
        nextIcon={<FilePlus2 size={16} />}
      />
    </div>
  );
}
