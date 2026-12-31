import { useState, useCallback, useMemo, useRef } from 'react';
import type {
  Asset,
  AssetInput,
  AnyAssetCategory,
  AssetCategory,
  ColumnMapping,
  CategoryMapping,
} from '@/domain/types';
import {
  resolveBaseCategory,
  defaultCategoryOf,
  groupByLabel,
} from '@/domain/types';
import { calculateAsset } from '@/utils/calculation';
import { compareAssetNo } from '@/utils/formatters';
import { normalizeDate } from '@/domain/date';
import { generateId } from '@/domain/id';
import { isSameOrder, restoreOrder, type OrderSnapshot } from '@/domain/order';
import type { CsvData } from '@/utils/csvParser';

/** 並び替えキー */
export type SortKey = 'no' | 'acquisitionDate';
export type SortDirection = 'asc' | 'desc';

/** 「元に戻す」の保持件数 */
const UNDO_LIMIT = 30;

/**
 * 指定カテゴリラベルの行だけを差し替える。
 * 他カテゴリの位置は保ったまま、該当カテゴリの先頭位置に並べ直した行を挿入する。
 */
function replaceGroup(
  assets: Asset[],
  label: string,
  reorder: (group: Asset[]) => Asset[]
): Asset[] {
  const group = assets.filter((a) => a.categoryLabel === label);
  if (group.length === 0) return assets;

  const reordered = reorder(group);
  const result: Asset[] = [];
  let inserted = false;
  for (const a of assets) {
    if (a.categoryLabel === label) {
      if (!inserted) {
        result.push(...reordered);
        inserted = true;
      }
    } else {
      result.push(a);
    }
  }
  return result;
}

export function useAssetData(taxDate: string) {
  const [assets, setAssets] = useState<Asset[]>([]);
  // カテゴリ（小計グループ）の表示順。空配列＝標準順（CATEGORY_ORDER準拠）
  const [labelOrder, setLabelOrder] = useState<string[]>([]);
  // 並べ替えと行の削除の「元に戻す」履歴（古い順）
  const [undoHistory, setUndoHistory] = useState<OrderSnapshot[]>([]);

  // 履歴に積む値は「操作前」の状態。setState更新関数の外から参照するのでrefで最新を持つ
  const currentRef = useRef({ assets, labelOrder });
  currentRef.current = { assets, labelOrder };

  const pushUndo = useCallback((removed?: Asset) => {
    const { assets: rows, labelOrder: order } = currentRef.current;
    const snapshot: OrderSnapshot = { ids: rows.map((a) => a.id), labelOrder: order, removed };
    setUndoHistory((prev) => [...prev, snapshot].slice(-UNDO_LIMIT));
  }, []);

  /** 直前の並べ替え・行の削除を取り消す（あとから直した金額や追加した行はそのまま残る） */
  const undo = useCallback(() => {
    const last = undoHistory[undoHistory.length - 1];
    if (!last) return;
    const { removed } = last;
    setAssets((prev) =>
      restoreOrder(
        removed ? [...prev, { ...removed, ...calculateAsset(removed, taxDate) }] : prev,
        last.ids
      )
    );
    setLabelOrder(last.labelOrder);
    setUndoHistory((prev) => prev.slice(0, -1));
  }, [undoHistory, taxDate]);

  /** 行を並べ替える（並びが変わらなければ履歴にも積まない） */
  const reorderGroup = useCallback(
    (label: string, reorder: (group: Asset[]) => Asset[]) => {
      const before = currentRef.current.assets;
      const after = replaceGroup(before, label, reorder);
      if (isSameOrder(before.map((a) => a.id), after.map((a) => a.id))) return;
      pushUndo();
      setAssets(after);
    },
    [pushUndo]
  );

  /** カテゴリの並びを替える（並びが変わらなければ履歴にも積まない） */
  const changeLabelOrder = useCallback(
    (next: string[]) => {
      const { assets: rows, labelOrder: order } = currentRef.current;
      const shown = (o: string[]) => groupByLabel(rows, o).map(([l]) => l);
      if (!isSameOrder(shown(order), shown(next))) pushUndo();
      setLabelOrder(next);
    },
    [pushUndo]
  );

  /** CSVデータからアセットを生成 */
  const importFromCsv = useCallback(
    (
      csvData: CsvData,
      columnMapping: ColumnMapping,
      categoryMapping: CategoryMapping
    ) => {
      const newAssets: Asset[] = csvData.rows.map((row) => {
        const getValue = (field: string): string => {
          const colName = columnMapping[field as keyof ColumnMapping];
          if (!colName) return '';
          const idx = csvData.headers.indexOf(colName);
          return idx >= 0 ? (row[idx] ?? '') : '';
        };

        const rawCategory = getValue('category');
        const category: AssetCategory =
          categoryMapping[rawCategory] ??
          resolveBaseCategory(rawCategory) ??
          defaultCategoryOf('工具器具備品');

        const acquisitionDate = normalizeDate(getValue('acquisitionDate'));
        const acquisitionCost =
          Math.floor(Number(getValue('acquisitionCost').replace(/,/g, ''))) || 0;
        const bookValue =
          Math.floor(Number(getValue('bookValue').replace(/,/g, ''))) || 0;
        const usefulLife = Number(getValue('usefulLife')) || 0;
        const no = getValue('no');
        const name = getValue('name');

        const base = {
          id: generateId(),
          no,
          category,
          // 取込元の名称ではなく、Step2で選択したカテゴリ名で小計を作る
          categoryLabel: category,
          name,
          acquisitionDate,
          usefulLife,
          acquisitionCost,
          bookValue,
          hasFixedAssetTaxRecord: false,
          isRental: false,
        };

        const calc = calculateAsset(base, taxDate);
        return { ...base, ...calc };
      });

      setAssets(newAssets);
      // 別データに差し替わるので「元に戻す」の履歴は捨てる
      setUndoHistory([]);
    },
    [taxDate]
  );

  /** 全アセットを再計算 */
  const recalculateAll = useCallback(
    (currentTaxDate: string) => {
      setAssets((prev) =>
        prev.map((asset) => {
          const calc = calculateAsset(asset, currentTaxDate);
          return { ...asset, ...calc };
        })
      );
    },
    []
  );

  /** アセットを更新 */
  const updateAsset = useCallback(
    (id: string, updates: Partial<Asset>) => {
      setAssets((prev) =>
        prev.map((asset) => {
          if (asset.id !== id) return asset;
          const updated = { ...asset, ...updates };
          // 取込の行は、人が1行ずつ直した時点で確認済みとする（review を明示で渡したときはそれに従う）
          if (updated.source && !('review' in updates)) {
            updated.review = { ...updated.review, confirmed: true };
          }
          const calc = calculateAsset(updated, taxDate);
          return { ...updated, ...calc };
        })
      );
    },
    [taxDate]
  );

  /** 取込の行を確認済みにする（ids 省略で取込の行すべて） */
  const confirmAssets = useCallback((ids?: readonly string[]) => {
    const target = ids ? new Set(ids) : null;
    setAssets((prev) =>
      prev.map((asset) =>
        asset.source && !asset.review?.confirmed && (!target || target.has(asset.id))
          ? { ...asset, review: { ...asset.review, confirmed: true } }
          : asset
      )
    );
  }, []);

  /** アセットを削除（「元に戻す」で元の位置に戻せる） */
  const deleteAsset = useCallback(
    (id: string) => {
      const target = currentRef.current.assets.find((a) => a.id === id);
      if (!target) return;
      pushUndo(target);
      setAssets((prev) => prev.filter((a) => a.id !== id));
    },
    [pushUndo]
  );

  /** 空行を追加し、その行の id を返す（追加した行へ画面を移すため） */
  const addEmptyAsset = useCallback(
    (category: AnyAssetCategory, categoryLabel: string): string => {
      const base = {
        id: generateId(),
        no: '',
        category,
        categoryLabel: categoryLabel,
        name: '',
        acquisitionDate: '',
        usefulLife: 0,
        acquisitionCost: 0,
        bookValue: 0,
        hasFixedAssetTaxRecord: false,
        isRental: false,
      };
      const calc = calculateAsset(base, taxDate);
      setAssets((prev) => [...prev, { ...base, ...calc }]);
      return base.id;
    },
    [taxDate]
  );

  /** カテゴリ内の一括固定資産税評価明細チェック */
  const toggleFixedAssetTaxBulk = useCallback(
    (label: string, checked: boolean) => {
      setAssets((prev) =>
        prev.map((asset) => {
          if (asset.categoryLabel !== label) return asset;
          const updated = { ...asset, hasFixedAssetTaxRecord: checked };
          const calc = calculateAsset(updated, taxDate);
          return { ...updated, ...calc };
        })
      );
    },
    [taxDate]
  );

  /** カテゴリラベル別にグループ化（labelOrder優先、残りはCATEGORY_ORDER準拠） */
  const groupedAssets = useMemo(
    () => new Map(groupByLabel(assets, labelOrder)),
    [assets, labelOrder]
  );

  /** カテゴリを指定位置（0始まり）へ移動する共通処理 */
  const relocateCategory = useCallback(
    (label: string, resolveTo: (from: number, length: number) => number) => {
      // 表示中の並びを丸ごと確定させてから入れ替える（未指定カテゴリの位置ズレを防ぐ）
      const { assets: rows, labelOrder: order } = currentRef.current;
      const next = groupByLabel(rows, order).map(([l]) => l);
      const from = next.indexOf(label);
      if (from < 0) return;
      const to = resolveTo(from, next.length);
      if (to === from || to < 0 || to >= next.length) return;
      next.splice(to, 0, next.splice(from, 1)[0]!);
      changeLabelOrder(next);
    },
    [changeLabelOrder]
  );

  /** カテゴリ（小計グループ）を1つ上/下へ移動 */
  const moveCategory = useCallback(
    (label: string, direction: -1 | 1) =>
      relocateCategory(label, (from) => from + direction),
    [relocateCategory]
  );

  /** カテゴリを◯番目（0始まり）へ移動 */
  const moveCategoryTo = useCallback(
    (label: string, index: number) => relocateCategory(label, () => index),
    [relocateCategory]
  );

  /** 保存済みプリセットなどの並び順をそのまま適用 */
  const applyCategoryOrder = changeLabelOrder;

  /** カテゴリの表示順を標準（資産区分順 × 償却方法順）に戻す */
  const resetCategoryOrder = useCallback(() => changeLabelOrder([]), [changeLabelOrder]);

  /** 並び替え（昇順/降順） */
  const sortAssets = useCallback(
    (label: string, sortBy: SortKey, direction: SortDirection) => {
      const sign = direction === 'asc' ? 1 : -1;
      reorderGroup(label, (group) =>
        [...group].sort((a, b) => {
          const diff =
            sortBy === 'no'
              ? compareAssetNo(a.no, b.no)
              : a.acquisitionDate.localeCompare(b.acquisitionDate);
          // 同値のときはNOで安定させる
          return (diff !== 0 ? diff : compareAssetNo(a.no, b.no)) * sign;
        })
      );
    },
    [reorderGroup]
  );

  /** カテゴリ内で行を移動（ドラッグ＆ドロップ / ↑↓ボタン） */
  const moveAsset = useCallback(
    (label: string, sourceId: string, targetId: string) =>
      reorderGroup(label, (group) => {
        const from = group.findIndex((a) => a.id === sourceId);
        const to = group.findIndex((a) => a.id === targetId);
        if (from < 0 || to < 0) return group;
        const next = [...group];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved!);
        return next;
      }),
    [reorderGroup]
  );

  /**
   * 選択した複数行をカテゴリ内の指定位置へまとめて挿入（切り取り→挿入）。
   * slot は「移動前のグループ内で、どの行の手前に入れるか」（0＝先頭、group.length＝末尾）。
   * 選択行は元の相対順序を保ったまま、飛び飛びに選ばれていても1か所へ詰めて入る。
   */
  const moveAssetsTo = useCallback(
    (label: string, ids: string[], slot: number) =>
      reorderGroup(label, (group) => {
        const idSet = new Set(ids);
        const moving = group.filter((a) => idSet.has(a.id));
        const rest = group.filter((a) => !idSet.has(a.id));
        // slot はグループ全体の位置なので、選択行を除いた列での位置に読み替える
        const at = group
          .slice(0, Math.max(0, Math.min(slot, group.length)))
          .filter((a) => !idSet.has(a.id)).length;
        return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
      }),
    [reorderGroup]
  );

  /**
   * 正規化済みの資産（normalizeCaseJson / normalizeAssets を通したもの）を読み込む。
   * 区分の移行・NO の文字列化などはそちらで済んでいるので、ここでは課税時期で計算するだけ。
   */
  const loadFromJson = useCallback(
    (loadedAssets: AssetInput[], categoryOrder: string[] | undefined, loadedTaxDate: string) => {
      setLabelOrder(categoryOrder ?? []);
      // 別データに差し替わるので「元に戻す」の履歴は捨てる
      setUndoHistory([]);
      setAssets(loadedAssets.map((asset) => ({ ...asset, ...calculateAsset(asset, loadedTaxDate) })));
    },
    []
  );

  return {
    assets,
    groupedAssets,
    labelOrder,
    moveCategory,
    moveCategoryTo,
    applyCategoryOrder,
    resetCategoryOrder,
    undo,
    /** 次の「元に戻す」で何が戻るか。戻すものが無ければ null */
    undoTarget: undoHistory.length === 0
      ? null
      : (undoHistory[undoHistory.length - 1]!.removed ? '行の削除' as const : '並べ替え' as const),
    importFromCsv,
    recalculateAll,
    updateAsset,
    deleteAsset,
    addEmptyAsset,
    toggleFixedAssetTaxBulk,
    sortAssets,
    moveAsset,
    moveAssetsTo,
    loadFromJson,
    confirmAssets,
  };
}
