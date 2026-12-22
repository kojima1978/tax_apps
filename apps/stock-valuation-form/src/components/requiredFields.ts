import { selectDisplayValue, type GridCell } from '@/components/ui/GridForm';
import { DATA_BUCKET, TABS } from '@/data/constants';
import type { IndustryDataset } from '@/data/industryDataset';
import type { TableId, TableProps } from '@/types/form';
import { table1_1Cells } from './tables/Table1_1Grid';
import { table1_2Cells } from './tables/table1-2/Table1_2Grid';
import { table4_1Cells } from './tables/table4/Table4_1Grid';
import { table4_2Cells } from './tables/table4/Table4_2Grid';

type GetField = TableProps['getField'];

/** 必須入力欄（薄い水色）を持つ表と、そのセルの組み立て。必須かどうかの定義はセル側だけが持つ */
export const REQUIRED_CELLS: Partial<Record<TableId, (getField: GetField, industryData: IndustryDataset) => GridCell[]>> = {
  table1_1: table1_1Cells,
  table1_2: table1_2Cells,
  table4_1: table4_1Cells,
  table4_2: table4_2Cells,
};

export interface RequiredField {
  tab: TableId;
  /** 画面の欄の name（クリックで選ぶセルは data-field）と同じ「バケット.項目」 */
  name: string;
  empty: boolean;
}

/** 1つの表の必須入力欄を、様式の並び順で返す */
export function requiredFieldsOf(tab: TableId, getField: GetField, industryData: IndustryDataset): RequiredField[] {
  const bucket = DATA_BUCKET[tab] ?? tab;
  const fields = new Map<string, RequiredField>();
  for (const cell of REQUIRED_CELLS[tab]?.(getField, industryData) ?? []) {
    const field = cell.selectValue?.field ?? cell.field;
    // 同じ項目が複数のセルに出ることがある（業種区分など）ので1件にまとめる
    if (!cell.calculationRequired || cell.readOnly || field === undefined || fields.has(field)) continue;
    const stored = getField(bucket, field);
    // プルダウンは画面に出ている値で見る（元号は未選択でも「令和」が出るので空欄ではない）
    const shown = cell.options ? selectDisplayValue(cell.options, stored) : stored;
    fields.set(field, { tab, name: `${bucket}.${field}`, empty: shown.trim() === '' });
  }
  return [...fields.values()];
}

/** 記載対象の表の必須入力欄を、表の並び順で返す（使わない表の空欄は残りに数えない） */
export function requiredFields(
  isTarget: (tab: TableId) => boolean,
  getField: GetField,
  industryData: IndustryDataset,
): RequiredField[] {
  return TABS.filter((tab) => isTarget(tab.id)).flatMap((tab) => requiredFieldsOf(tab.id, getField, industryData));
}

/**
 * 次に移る未入力欄。表示中の表でいまの欄より後ろ → 後ろの表 → 先頭へ戻る、の順に探す。
 * isAfterCurrent は表示中の表の欄が、いまの欄より後ろにあるか。
 */
export function nextMissingField(
  missing: readonly RequiredField[],
  activeTab: TableId,
  isAfterCurrent: (name: string) => boolean,
): RequiredField | undefined {
  const order = (tab: TableId) => TABS.findIndex((item) => item.id === tab);
  return missing.find((field) => field.tab === activeTab && isAfterCurrent(field.name))
    ?? missing.find((field) => order(field.tab) > order(activeTab))
    ?? missing[0];
}
