import { useState, useMemo, useEffect, useRef } from 'react';
import {
  MAPPING_FIELDS,
  resolveBaseCategory,
  autoMapColumns,
  suggestAssetClasses,
  defaultCategoryOf,
} from '@/domain/types';
import type {
  ColumnMapping,
  CategoryMapping,
  MappingFieldKey,
  AssetCategory,
  MappingPreset,
} from '@/domain/types';
import { parseYen } from '@/domain/intake';
import { formatYen } from '@/utils/formatters';
import type { CsvData } from '@/utils/csvParser';
import { StepNavigation } from '@/components/StepNavigation';
import { PresetManager } from './PresetManager';
import { CategorySelect } from '@/components/CategorySelect';

/** プレビューで右寄せ・カンマ区切りにする列 */
const MONEY_FIELDS = new Set<MappingFieldKey>(['acquisitionCost', 'bookValue']);
/** 数字として右寄せにする列 */
const isNumeric = (key: MappingFieldKey) => MONEY_FIELDS.has(key) || key === 'usefulLife';

interface Props {
  csvData: CsvData;
  columnMapping: ColumnMapping;
  categoryMapping: CategoryMapping;
  onColumnMappingChange: (mapping: ColumnMapping) => void;
  onCategoryMappingChange: (mapping: CategoryMapping) => void;
  presets: MappingPreset[];
  onSavePreset: (name: string, col: ColumnMapping, cat: CategoryMapping) => void;
  onDeletePreset: (name: string) => void;
  onExportPresets: () => void;
  onImportPresets: (file: File) => Promise<void>;
  onBack: () => void;
  onNext: () => void;
  onGoToStep1: () => void;
}

export function ColumnMappingStep({
  csvData,
  columnMapping,
  categoryMapping,
  onColumnMappingChange,
  onCategoryMappingChange,
  presets,
  onSavePreset,
  onDeletePreset,
  onExportPresets,
  onImportPresets,
  onBack,
  onNext,
  onGoToStep1,
}: Props) {
  // 自動割り当てしたフィールド（「自動」バッジの表示用）
  const [autoFilled, setAutoFilled] = useState<Set<MappingFieldKey>>(new Set());
  const appliedHeadersRef = useRef<string | null>(null);

  const previewRows = csvData.rows.slice(0, 5);

  // CSVヘッダーから列を自動割り当て（未割り当てのときだけ）
  useEffect(() => {
    const signature = csvData.headers.join('\0');
    if (appliedHeadersRef.current === signature) return;
    appliedHeadersRef.current = signature;
    if (MAPPING_FIELDS.some((f) => columnMapping[f.key])) return;

    const guessed = autoMapColumns(csvData.headers);
    const filled = MAPPING_FIELDS.filter((f) => guessed[f.key]).map((f) => f.key);
    if (filled.length === 0) return;
    setAutoFilled(new Set(filled));
    onColumnMappingChange({ ...columnMapping, ...guessed });
  }, [csvData.headers, columnMapping, onColumnMappingChange]);

  // CSVのカテゴリカラムから一意の値を取得
  const uniqueCategories = useMemo(() => {
    const catCol = columnMapping.category;
    if (!catCol) return [];
    const idx = csvData.headers.indexOf(catCol);
    if (idx < 0) return [];
    const vals = new Set<string>();
    csvData.rows.forEach((row) => {
      const v = row[idx]?.trim();
      if (v) vals.add(v);
    });
    return Array.from(vals);
  }, [csvData, columnMapping.category]);

  const handleFieldChange = (field: MappingFieldKey, value: string) => {
    setAutoFilled((prev) => {
      if (!prev.has(field)) return prev;
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
    onColumnMappingChange({ ...columnMapping, [field]: value });
  };

  const handleCategoryMap = (csvValue: string, category: AssetCategory) => {
    onCategoryMappingChange({ ...categoryMapping, [csvValue]: category });
  };

  const handleLoadPreset = (preset: MappingPreset) => {
    setAutoFilled(new Set());
    onColumnMappingChange(preset.columnMapping);
    onCategoryMappingChange(preset.categoryMapping);
  };

  // 次へ進めない理由（押す前から下の操作列に出す）
  const missingFields = useMemo(
    () => MAPPING_FIELDS.filter((f) => f.required && !columnMapping[f.key]),
    [columnMapping]
  );
  const unmappedCategories = useMemo(
    () => uniqueCategories.filter((c) => !categoryMapping[c] && !resolveBaseCategory(c)),
    [uniqueCategories, categoryMapping]
  );
  const nextHint =
    missingFields.length > 0
      ? `未割り当ての項目: ${missingFields.map((f) => f.label).join('、')}`
      : unmappedCategories.length > 0
        ? `資産区分が未選択のカテゴリが ${unmappedCategories.length}件あります`
        : null;

  const handleNext = () => {
    if (nextHint === null) onNext();
  };

  // マッピング後のプレビューデータを取得
  const getPreviewValue = (
    row: string[],
    field: MappingFieldKey
  ): string => {
    const colName = columnMapping[field];
    if (!colName) return '—';
    const idx = csvData.headers.indexOf(colName);
    const raw = idx >= 0 ? (row[idx] ?? '') : '';
    if (!MONEY_FIELDS.has(field)) return raw;
    const { value, warning } = parseYen(raw, '');
    return warning ? raw : formatYen(value);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-bold text-gray-800">カラムマッピング</h2>
        <span className="text-sm text-gray-600">
          CSV {csvData.rows.length}件・見出し {csvData.headers.length}列を読み込みました
        </span>
      </div>

      {/* プリセット管理 */}
      <PresetManager
        presets={presets}
        onLoadPreset={handleLoadPreset}
        onSavePreset={onSavePreset}
        onDeletePreset={onDeletePreset}
        onExportPresets={onExportPresets}
        onImportPresets={onImportPresets}
        currentColumnMapping={columnMapping}
        currentCategoryMapping={categoryMapping}
      />

      {/* カラムマッピング */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6">
        <h3 className="text-sm font-bold text-gray-700 mb-1">
          カラム割り当て
        </h3>
        <p className="text-xs text-gray-500 mb-4">
          CSVのヘッダー名から自動で割り当てます。違っていればプルダウンで直してください。
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {MAPPING_FIELDS.map((field) => (
            <div key={field.key}>
              <label htmlFor={`map-${field.key}`} className="text-sm text-gray-600">
                {field.label}
                {field.required && (
                  <span className="text-red-500 ml-1">*</span>
                )}
                {autoFilled.has(field.key) && columnMapping[field.key] && (
                  <span className="ml-2 text-xs text-emerald-600">自動</span>
                )}
              </label>
              <select
                id={`map-${field.key}`}
                value={columnMapping[field.key] || ''}
                onChange={(e) =>
                  handleFieldChange(field.key, e.target.value)
                }
                className={`w-full mt-1 min-h-11 px-2 py-1.5 text-base sm:text-sm border rounded-md cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                  field.required && !columnMapping[field.key]
                    ? 'border-red-300 bg-red-50'
                    : 'border-gray-300'
                }`}
              >
                <option value="">— 選択してください —</option>
                {csvData.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* カテゴリマッピング */}
      {uniqueCategories.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6">
          <h3 className="text-sm font-bold text-gray-700 mb-4">
            カテゴリ名の割り当て
          </h3>
          <div className="space-y-2">
            {uniqueCategories.map((csvCat) => {
              const autoMatch = resolveBaseCategory(csvCat);
              const mapped =
                categoryMapping[csvCat] ?? autoMatch ?? '';
              const suggestions = mapped ? [] : suggestAssetClasses(csvCat);
              return (
                <div key={csvCat}>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:flex-nowrap">
                    <span className="w-full break-words text-sm text-gray-600 sm:w-48 sm:shrink-0">
                      {csvCat}
                    </span>
                    <span className="hidden text-gray-500 sm:inline">→</span>
                    <CategorySelect
                      value={mapped}
                      onChange={(cat) => handleCategoryMap(csvCat, cat)}
                      tone={
                        !mapped
                          ? 'error'
                          : categoryMapping[csvCat]
                            ? 'normal'
                            : 'auto'
                      }
                    />
                    <span
                      className={`w-8 shrink-0 text-xs text-emerald-600 ${
                        autoMatch && !categoryMapping[csvCat] ? '' : 'invisible'
                      }`}
                    >
                      自動
                    </span>
                  </div>
                  {/* 自動判定できなかった名称に近い区分を提案する */}
                  {!mapped && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs sm:ml-52">
                      <span className="text-red-600">
                        {suggestions.length > 0
                          ? 'この名称は自動判定できません。もしかして:'
                          : 'この名称は自動判定できません。資産区分を選んでください。'}
                      </span>
                      {suggestions.map((cls) => (
                        <button
                          key={cls}
                          onClick={() =>
                            handleCategoryMap(csvCat, defaultCategoryOf(cls))
                          }
                          className="px-1.5 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer transition-colors"
                        >
                          {cls}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* プレビュー */}
      <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6">
        <h3 className="text-sm font-bold text-gray-700 mb-4">
          プレビュー（先頭5行）
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-100">
                {MAPPING_FIELDS.map((f) => (
                  <th
                    key={f.key}
                    className={`px-2 py-1 font-medium text-gray-600 whitespace-nowrap ${isNumeric(f.key) ? 'text-right' : 'text-left'}`}
                  >
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row, i) => (
                <tr key={i} className="border-t">
                  {MAPPING_FIELDS.map((f) => (
                    <td
                      key={f.key}
                      className={`px-2 py-1 text-gray-700 truncate max-w-[150px] ${isNumeric(f.key) ? 'text-right tabular-nums' : ''}`}
                    >
                      {getPreviewValue(row, f.key)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <StepNavigation
        onBack={onBack}
        onNext={handleNext}
        onGoToStep1={onGoToStep1}
        nextDisabled={nextHint !== null}
        hint={nextHint}
      />
    </div>
  );
}
