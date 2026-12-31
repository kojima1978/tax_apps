import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CircleAlert, Check, CloudOff, FileJson, Plus, Undo2 } from 'lucide-react';
import { StepNavigation } from '@/components/StepNavigation';
import { CategoryNav } from '@/components/CategoryNav';
import { CategorySelect } from '@/components/CategorySelect';
import type { Asset, AnyAssetCategory, AssetCategory, CategoryOrderPreset } from '@/domain/types';
import type { SortKey, SortDirection } from '@/hooks/useAssetData';
import { validateAllAssets, hasErrors } from '@/utils/validators';
import type { ValidationResult } from '@/utils/validators';
import { formatYen, formatDateTime } from '@/utils/formatters';
import { AssetTable } from './AssetTable';
import { CategoryOrderBar } from './CategoryOrderBar';
import { IntakeReviewPanel } from './IntakeReviewPanel';
import { scrollToAsset } from './anchors';
import { toWareki } from '@/domain/date';

/** ジャンプ先の行を強調しておく時間（ms） */
const FLASH_MS = 2500;

interface Props {
  assets: Asset[];
  groupedAssets: Map<string, Asset[]>;
  caseName: string;
  taxDate: string;
  onCaseNameChange: (name: string) => void;
  /** 課税時期の変更（App側で全行の再計算まで行う） */
  onTaxDateChange: (date: string) => void;
  /** 自動保存の最終時刻（ISO文字列） */
  savedAt: string | null;
  /** 自動保存に失敗しているか */
  saveError: boolean;
  onUpdateAsset: (id: string, updates: Partial<Asset>) => void;
  /** 取込の行を確認済みにする（ids 省略で取込の行すべて） */
  onConfirmAssets: (ids?: readonly string[]) => void;
  onDeleteAsset: (id: string) => void;
  /** 空の行を足し、その行の id を返す */
  onAddEmptyAsset: (category: AnyAssetCategory, categoryLabel: string) => string;
  onToggleFixedAssetTaxBulk: (label: string, checked: boolean) => void;
  onSortAssets: (label: string, sortBy: SortKey, direction: SortDirection) => void;
  onMoveAsset: (label: string, sourceId: string, targetId: string) => void;
  onMoveAssetsTo: (label: string, ids: string[], slot: number) => void;
  onMoveCategory: (label: string, direction: -1 | 1) => void;
  onMoveCategoryTo: (label: string, index: number) => void;
  onApplyCategoryOrder: (order: string[]) => void;
  onResetCategoryOrder: () => void;
  onUndo: () => void;
  /** 「元に戻す」で戻るもの。無ければ null */
  undoTarget: '並べ替え' | '行の削除' | null;
  orderPresets: CategoryOrderPreset[];
  onSaveOrderPreset: (name: string, order: string[]) => void;
  onDeleteOrderPreset: (name: string) => void;
  /** カテゴリ順を入れ替え済みか（標準に戻すボタンの出し分け） */
  isCustomCategoryOrder: boolean;
  onBack: () => void;
  onNext: () => void;
  onExportJson: () => void;
  onGoToStep1: () => void;
}

export function DataEditStep({
  assets,
  groupedAssets,
  caseName,
  taxDate,
  onCaseNameChange,
  onTaxDateChange,
  savedAt,
  saveError,
  onUpdateAsset,
  onConfirmAssets,
  onDeleteAsset,
  onAddEmptyAsset,
  onToggleFixedAssetTaxBulk,
  onSortAssets,
  onMoveAsset,
  onMoveAssetsTo,
  onMoveCategory,
  onMoveCategoryTo,
  onApplyCategoryOrder,
  onResetCategoryOrder,
  onUndo,
  undoTarget,
  orderPresets,
  onSaveOrderPreset,
  onDeleteOrderPreset,
  isCustomCategoryOrder,
  onBack,
  onNext,
  onExportJson,
  onGoToStep1,
}: Props) {
  const missingBasicInfo = !caseName.trim() || !taxDate;
  const taxDateWareki = useMemo(() => toWareki(taxDate), [taxDate]);
  const validationResults = useMemo(() => validateAllAssets(assets, Boolean(taxDate)), [assets, taxDate]);
  const errors = useMemo(() => validationResults.filter((r) => r.type === 'error'), [validationResults]);
  const warnings = useMemo(() => validationResults.filter((r) => r.type === 'warning'), [validationResults]);
  const nextHint = missingBasicInfo
    ? `${[!caseName.trim() && '案件名', !taxDate && '課税時期'].filter(Boolean).join('・')}を入力すると次へ進めます`
    : hasErrors(validationResults)
      ? `エラー ${errors.length}件を直すと次へ進めます`
      : assets.length === 0
        ? '資産を1件以上追加すると次へ進めます'
        : null;
  const navGroups = useMemo(() => Array.from(groupedAssets.entries()), [groupedAssets]);
  // 横スクロールを抑えるため、計算結果の列は既定で隠す
  const [showDetail, setShowDetail] = useState(false);
  // 下の「資産を追加」で選んでいるカテゴリ
  const [newCategory, setNewCategory] = useState<AssetCategory | ''>('');
  // エラー一覧からジャンプした直後の行（一時的に強調する）
  const [flashAssetId, setFlashAssetId] = useState<string | null>(null);

  const assetById = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets]
  );

  const totals = useMemo(
    () => ({
      acquisition: assets.reduce((s, a) => s + a.acquisitionCost, 0),
      evaluation: assets.reduce((s, a) => s + (a.evaluationAmount ?? 0), 0),
    }),
    [assets]
  );

  /** カテゴリごとのエラー・警告件数（カテゴリチップのバッジ用） */
  const issueCounts = useMemo(() => {
    const counts = new Map<string, { errors: number; warnings: number }>();
    for (const result of validationResults) {
      const label = assetById.get(result.assetId)?.categoryLabel;
      if (!label) continue;
      const current = counts.get(label) ?? { errors: 0, warnings: 0 };
      if (result.type === 'error') current.errors += 1;
      else current.warnings += 1;
      counts.set(label, current);
    }
    return counts;
  }, [validationResults, assetById]);

  useEffect(() => {
    if (!flashAssetId) return;
    const timer = setTimeout(() => setFlashAssetId(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flashAssetId]);

  /** エラー・警告から該当行へ移動する */
  const jumpToAsset = (assetId: string, field?: string) => {
    setFlashAssetId(assetId);
    // 追加した行やスマホのカードの入力欄は、描き終わってからでないと見つからない。
    // requestAnimationFrame は非表示タブでは発火しないため setTimeout を使う
    setTimeout(() => scrollToAsset(assetId, field), 0);
  };

  /** 行を足して、その行の名称欄へ移る */
  const addAsset = (category: AnyAssetCategory, label: string) => {
    jumpToAsset(onAddEmptyAsset(category, label), 'name');
  };

  /** エラー・警告の一覧（クリックで該当行へジャンプ） */
  const issueList = (results: ValidationResult[], type: 'error' | 'warning') => (
    <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
      {results.map((result, i) => {
        const asset = assetById.get(result.assetId);
        return (
          <li key={`${result.assetId}-${result.field}-${i}`}>
            <button
              type="button"
              onClick={() => jumpToAsset(result.assetId, result.field)}
              className={`flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left transition-colors cursor-pointer ${
                type === 'error' ? 'hover:bg-red-100' : 'hover:bg-yellow-100'
              }`}
              title="該当行へ移動"
            >
              <span className="shrink-0 tabular-nums opacity-70">
                NO {asset?.no || '—'}
              </span>
              <span className="min-w-0 shrink truncate">
                {asset?.name || '（名称未入力）'}
              </span>
              <span className="shrink-0 text-xs opacity-70">
                {asset?.categoryLabel}
              </span>
              <span className="min-w-0">{result.message}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-bold text-gray-800">
          データ確認・編集
        </h2>
        <button
          type="button"
          onClick={onExportJson}
          disabled={assets.length === 0}
          className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm transition-colors hover:bg-gray-50 cursor-pointer disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-white"
          title="いまの入力内容をファイルに保存します（Step 1 の「JSONファイルから復元」で開けます）"
        >
          <FileJson size={16} aria-hidden="true" /> JSONバックアップ
        </button>
      </div>

      {/* 合計と保存状態。スクロールしても金額を見失わないよう画面上部に固定する（高さ2.25rem固定） */}
      <div className="sticky top-14 z-30 -mx-4 hidden h-9 items-center gap-x-4 overflow-hidden border-b border-gray-200 bg-white/95 px-4 text-xs backdrop-blur md:flex">
        <span className="shrink-0 text-gray-600">
          全 <strong className="text-sm text-gray-800">{assets.length}</strong> 件
        </span>
        <span className="shrink-0 text-gray-600">
          取得価額合計{' '}
          <strong className="tabular-nums text-sm text-gray-800">
            ¥{formatYen(totals.acquisition)}
          </strong>
        </span>
        <span className="shrink-0 text-emerald-700">
          相続税評価額合計{' '}
          {taxDate ? (
            <strong className="tabular-nums text-sm text-emerald-800">¥{formatYen(totals.evaluation)}</strong>
          ) : (
            <span className="text-gray-600">（課税時期を入れると計算します）</span>
          )}
        </span>
        {errors.length > 0 && (
          <span className="flex shrink-0 items-center gap-1 text-red-700">
            <CircleAlert size={13} aria-hidden="true" /> エラー {errors.length}件
          </span>
        )}
        <button
          type="button"
          onClick={onUndo}
          disabled={!undoTarget}
          className="ml-auto flex shrink-0 items-center gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-gray-700 transition-colors hover:border-emerald-400 hover:text-emerald-700 cursor-pointer disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-400"
          title="直前の並べ替え・行の削除を取り消す（ほかの修正はそのまま残ります）"
        >
          <Undo2 size={12} aria-hidden="true" /> {undoTarget ? `${undoTarget}を元に戻す` : '元に戻す'}
        </button>
        <span className="flex shrink-0 items-center gap-1 text-gray-500">
          {saveError ? (
            <>
              <CloudOff size={13} className="text-red-600" aria-hidden="true" />
              <span className="text-red-600">自動保存できません</span>
            </>
          ) : savedAt ? (
            <>
              <Check size={13} className="text-emerald-600" aria-hidden="true" />
              自動保存 {formatDateTime(savedAt)}
            </>
          ) : null}
        </span>
      </div>

      {/* スマホでは合計の帯が無いので、戻せるものがあるときだけ出す */}
      {undoTarget && (
        <div className="sticky top-14 z-30 -mx-4 flex items-center justify-between gap-3 border-b border-gray-200 bg-white/95 px-4 py-1 text-sm text-gray-700 backdrop-blur md:hidden">
          <span>直前の操作: {undoTarget}</span>
          <button
            type="button"
            onClick={onUndo}
            className="flex min-h-11 items-center gap-1 rounded-md border border-gray-300 bg-white px-3 cursor-pointer"
          >
            <Undo2 size={16} aria-hidden="true" /> 元に戻す
          </button>
        </div>
      )}

      {/* 基本情報（計算結果へ進むのに必須） */}
      <section
        aria-label="基本情報"
        className={`rounded-md border bg-white px-4 py-3 ${missingBasicInfo ? 'border-blue-300' : 'border-gray-200'}`}
      >
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-gray-700">
            <span>
              案件名 <span className="text-red-500">*</span>
            </span>
            <input
              type="text"
              required
              value={caseName}
              onChange={(e) => onCaseNameChange(e.target.value)}
              placeholder="株式会社〇〇〇 様"
              className={`min-h-11 w-72 max-w-full rounded border px-2 py-1 text-sm font-normal ${
                caseName.trim() ? 'border-gray-300' : 'border-red-300 bg-red-50'
              }`}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-gray-700">
            <span>
              課税時期 <span className="text-red-500">*</span>
              <span className="ml-2 text-xs font-normal text-gray-500">変更すると全行を再計算します</span>
            </span>
            <span className="flex items-center gap-2">
              <input
                type="date"
                required
                value={taxDate}
                onChange={(e) => onTaxDateChange(e.target.value)}
                className={`min-h-11 rounded border px-2 py-1 text-sm font-normal ${
                  taxDate ? 'border-gray-300' : 'border-red-300 bg-red-50'
                }`}
              />
              {taxDateWareki && (
                <span className="text-sm font-normal text-gray-700">{taxDateWareki}</span>
              )}
            </span>
          </label>
        </div>
        {missingBasicInfo && (
          <p className="mt-2 text-xs text-blue-900">
            案件名と課税時期を入力すると計算結果へ進めます。評価額は課税時期を入れると計算されます。
          </p>
        )}
      </section>

      {assets.length > 0 && (
      <>
      {/* カテゴリの一覧（クリックで移動）・並び順の保存・表の表示と操作の案内 */}
      <section aria-label="カテゴリ" className="rounded-md border border-gray-200 bg-white px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 className="text-sm font-bold text-gray-700">カテゴリ</h3>
          <label className="flex min-h-11 w-full items-center gap-2 text-sm text-gray-700 cursor-pointer md:ml-auto md:min-h-8 md:w-auto md:text-xs">
            <input
              type="checkbox"
              checked={showDetail}
              onChange={(e) => setShowDetail(e.target.checked)}
              className="h-5 w-5 rounded cursor-pointer md:h-4 md:w-4"
            />
            詳細列（経過年数・償却額・評価根拠）
          </label>
          <div className="hidden md:block">
            <CategoryOrderBar
              currentOrder={navGroups.map(([label]) => label)}
              orderPresets={orderPresets}
              onApplyOrder={onApplyCategoryOrder}
              onSavePreset={onSaveOrderPreset}
              onDeletePreset={onDeleteOrderPreset}
              onResetCategoryOrder={onResetCategoryOrder}
              isCustomCategoryOrder={isCustomCategoryOrder}
            />
          </div>
        </div>

        <CategoryNav groups={navGroups} issueCounts={issueCounts} />

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs leading-relaxed text-gray-600">
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-yellow-300 bg-yellow-100" />
            3年以内取得
          </span>
          <span className="hidden md:inline">行の移動: 行頭をチェック（Shift+クリックで範囲）→「ここに挿入」</span>
          <span className="hidden md:inline">カテゴリの順序: 見出しの ↑↓・「◯番目」（計算結果・Excelにも反映）</span>
          <span className="hidden md:inline">Enterで次の行へ</span>
          <span className="md:hidden">
            各資産の「編集」で入力項目が開きます。カテゴリ順や一括設定は、カテゴリ見出しの中で変更できます。
          </span>
        </div>
      </section>

      {/* 台帳などから自動で入った行の確認（取込の行があるときだけ） */}
      <IntakeReviewPanel assets={assets} onJump={jumpToAsset} onConfirm={onConfirmAssets} />

      {/* バリデーション結果（クリックで該当行へ移動） */}
      {errors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-800">
          <strong className="flex items-center gap-1.5">
            <CircleAlert size={15} aria-hidden="true" />
            エラー（{errors.length}件）
            <span className="text-xs font-normal opacity-80">
              クリックすると該当行へ移動します
            </span>
          </strong>
          {issueList(errors, 'error')}
        </div>
      )}
      {warnings.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-md p-3 text-sm text-yellow-800">
          <strong className="flex items-center gap-1.5">
            <AlertTriangle size={15} aria-hidden="true" />
            警告（{warnings.length}件）
            <span className="text-xs font-normal opacity-80">
              クリックすると該当行へ移動します
            </span>
          </strong>
          {issueList(warnings, 'warning')}
        </div>
      )}

      {/* テーブル */}
      <AssetTable
        groupedAssets={groupedAssets}
        hasTaxDate={Boolean(taxDate)}
        showDetail={showDetail}
        flashAssetId={flashAssetId}
        onUpdateAsset={onUpdateAsset}
        onDeleteAsset={onDeleteAsset}
        onAddEmptyAsset={addAsset}
        onToggleFixedAssetTaxBulk={onToggleFixedAssetTaxBulk}
        onSortAssets={onSortAssets}
        onMoveAsset={onMoveAsset}
        onMoveAssetsTo={onMoveAssetsTo}
        onMoveCategory={onMoveCategory}
        onMoveCategoryTo={onMoveCategoryTo}
      />

      </>
      )}

      {/* まだ無いカテゴリの資産を足す（あるカテゴリへは見出しの「行追加」でも足せる） */}
      <section
        aria-label="資産を追加"
        className="flex flex-col gap-3 rounded-md border border-dashed border-gray-300 bg-white px-4 py-3 md:flex-row md:items-center"
      >
        <span className="shrink-0 text-sm font-medium text-gray-700">
          {assets.length === 0 ? '最初の資産のカテゴリを選んで追加してください' : 'カテゴリを選んで資産を追加'}
        </span>
        <div className="flex min-w-0 md:w-[26rem]">
          <CategorySelect value={newCategory} onChange={setNewCategory} />
        </div>
        <button
          type="button"
          onClick={() => newCategory && addAsset(newCategory, newCategory)}
          disabled={!newCategory}
          className="flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 cursor-pointer disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
        >
          <Plus size={16} aria-hidden="true" /> 資産を追加
        </button>
      </section>

      <StepNavigation
        onBack={onBack}
        onNext={onNext}
        onGoToStep1={onGoToStep1}
        nextDisabled={nextHint !== null}
        hint={nextHint}
      />
    </div>
  );
}
