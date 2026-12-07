import { exportFileName } from "@/lib/export-filename";
import { normalizePropertyPlan, propertyPlanLabel, type PropertyPlan } from "@/lib/property-plan";
import { storedPropertyLocation, type PropertyLocation } from "@/lib/property-location";
import { matchesSearchTerms, normalizeSearchText } from "@/lib/clients";
import {
  type Position,
  type PropertyType,
  buildingTypeByValue,
  categoryLabels,
  categoryRank,
  institutionOrPropertyAddress,
  landCategoryByValue,
  ownershipFraction,
  propertyArea,
  propertyTypeLabels,
  propertyTypeOf,
  valuationBreakdown,
} from "@/lib/portfolio-view";

/** 不動産1件に添える顧客・年度の情報（API 側で明細に付ける）。 */
export type PropertyOwner = {
  householdId: number;
  snapshotId: number;
  isCurrent: boolean;
  clientCode: string;
  clientName: string;
  clientNameKana: string;
  assignedStaff: string;
  fiscalYear: number;
  asOfDate: string;
};

/** 不動産一覧の1行。選択した年度条件にある不動産の明細を、表とCSVで同じ形にして扱う。 */
export type PropertyRow = PropertyOwner & {
  /** 所在・地番の原文。表示は address だが、原文の表記（「1-2-3」など）でも探せるよう検索に含める */
  addressSource: string;
  positionId: number;
  category: string;
  categoryLabel: string;
  propertyType: PropertyType;
  propertyTypeLabel: string;
  name: string;
  /** 一覧に出す所在（市区町村と地番があればそこから組み、無ければ原文） */
  address: string;
  /** 所在の構造と原文（CSV と検索に使う） */
  location: PropertyLocation;
  useLabel: string;
  area: number | null;
  ownership: string;
  fixedAssetTaxValue: number | null;
  valueJpy: number;
  valuationMethod: string;
  valuationDetail: string;
  note: string;
  plan: PropertyPlan;
  planLabel: string;
  planNote: string;
  planTiming: string;
};

/**
 * その明細を開くためのURL。現在年度は従来どおり年度指定を省略し、
 * 過年度だけ snapshot を付けて、一覧で見ていた年度の明細を確実に開く。
 */
export const propertyPositionHref = (row: Pick<PropertyRow, "isCurrent" | "snapshotId" | "householdId" | "positionId">) => {
  const snapshot = row.isCurrent ? "" : `snapshot=${row.snapshotId}&`;
  return `/customers/${row.householdId}/positions?${snapshot}position=${row.positionId}`;
};

/**
 * 所在をまとめて分ける画面の1行（GET /api/properties/locations）。構造を持たず原文だけがある明細と、
 * 原文から分けた案。problems が空の行だけをまとめて保存できる（それ以外は人が明細を開いて入力する）。
 */
export type PropertyLocationCandidate = Pick<PropertyRow,
  "householdId" | "snapshotId" | "isCurrent" | "clientCode" | "clientName" | "fiscalYear" | "positionId" | "categoryLabel" | "propertyTypeLabel" | "name"> & {
  location: PropertyLocation;
  problems: string[];
};

/** まとめて保存の結果。原文が変わっていた・すでに分けてあった・分け切れなかった行は保存せずに理由を返す。 */
export type PropertyLocationAdoptResult = {
  updated: number[];
  skipped: Array<{ positionId: number; reason: string }>;
};

/**
 * まとめて保存した結果の知らせ。保存しなかった行は理由ごとに件数をまとめる
 * （画面で見比べている間に原文が直された・ほかの画面で保存された、など）。
 */
export function propertyLocationAdoptMessage(result: PropertyLocationAdoptResult) {
  const reasons = new Map<string, number>();
  for (const { reason } of result.skipped) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  const saved = result.updated.length > 0 ? `所在を${result.updated.length}件分けて保存しました。` : "所在を保存した明細はありません。";
  return {
    headline: result.skipped.length > 0 ? `${saved}${result.skipped.length}件は保存していません。` : saved,
    skipped: [...reasons].map(([reason, count]) => `${count}件：${reason}`),
  };
}

/** 検索対象になる項目。表示側のハイライトもこの項目に対して行う。 */
export const PROPERTY_SEARCH_FIELDS = [
  "clientName", "clientNameKana", "clientCode", "assignedStaff",
  "categoryLabel", "propertyTypeLabel", "name", "address", "addressSource", "useLabel",
] as const satisfies readonly (keyof PropertyRow)[];

/** 土地は地目、建物は建物用途を「地目・用途」欄に出す。 */
const propertyUseLabel = (position: Position, propertyType: PropertyType) => propertyType === "LAND"
  ? landCategoryByValue.get(position.assetDetails?.landCategory ?? "")?.label ?? ""
  : buildingTypeByValue.get(position.assetDetails?.buildingType ?? "")?.label ?? "";

export function toPropertyRow(position: Position, owner: PropertyOwner): PropertyRow {
  const propertyType = propertyTypeOf(position) ?? "LAND";
  const location = storedPropertyLocation(position.assetDetails);
  return {
    ...owner,
    positionId: position.id,
    category: position.category,
    categoryLabel: categoryLabels[position.category] ?? position.category,
    propertyType,
    propertyTypeLabel: propertyTypeLabels[propertyType],
    name: position.name,
    address: institutionOrPropertyAddress(position),
    addressSource: location.source,
    location,
    useLabel: propertyUseLabel(position, propertyType),
    area: propertyArea(position, propertyType),
    ownership: ownershipFraction(position),
    fixedAssetTaxValue: position.fixedAssetTaxValue,
    valueJpy: position.valueJpy,
    valuationMethod: position.valuationMethod,
    valuationDetail: valuationBreakdown(position),
    note: position.note,
    plan: normalizePropertyPlan(position.assetDetails?.propertyPlan),
    planLabel: propertyPlanLabel(position.assetDetails?.propertyPlan),
    planNote: position.assetDetails?.propertyPlanNote ?? "",
    planTiming: position.assetDetails?.propertyPlanTiming ?? "",
  };
}

/**
 * 顧客ごとにまとめ、顧客の中では科目→土地・建物→名称の順に並べる。
 * 顧客の並びは渡された順（DB 側で顧客名の昇順にしている）をそのまま保つ。
 */
export function propertyRows(items: Array<{ position: Position; owner: PropertyOwner }>): PropertyRow[] {
  const ownerOrder = new Map<number, number>();
  for (const { owner } of items) if (!ownerOrder.has(owner.householdId)) ownerOrder.set(owner.householdId, ownerOrder.size);
  const rank = (row: PropertyRow) => [
    ownerOrder.get(row.householdId) ?? 0,
    categoryRank.get(row.category) ?? 99,
    row.propertyType === "LAND" ? 0 : 1,
  ];
  return items
    .map(({ position, owner }) => toPropertyRow(position, owner))
    .sort((left, right) => {
      const [leftRank, rightRank] = [rank(left), rank(right)];
      for (let index = 0; index < leftRank.length; index += 1) {
        if (leftRank[index] !== rightRank[index]) return leftRank[index] - rightRank[index];
      }
      return left.name.localeCompare(right.name, "ja-JP");
    });
}

export type PropertyFilters = { category: string; propertyType: string; plan?: string };
export const PROPERTY_FILTER_ALL = "ALL";

export function matchesProperty(row: PropertyRow, terms: string[]) {
  return matchesSearchTerms(PROPERTY_SEARCH_FIELDS.map((field) => String(row[field])), terms);
}

export function filterProperties(rows: PropertyRow[], terms: string[], filters: PropertyFilters) {
  return rows.filter((row) =>
    (filters.category === PROPERTY_FILTER_ALL || row.category === filters.category)
    && (filters.propertyType === PROPERTY_FILTER_ALL || row.propertyType === filters.propertyType)
    && (!filters.plan || filters.plan === PROPERTY_FILTER_ALL || (filters.plan === "DISPOSAL" ? ["SELL", "DISPOSE"].includes(row.plan) : row.plan === filters.plan))
    && matchesProperty(row, terms));
}

/** 不動産一覧の並び替え。選択肢と並べ方をここだけに置く（表示側は value を渡すだけ）。 */
export const PROPERTY_SORT_MODES = [
  { value: "client", label: "顧客順（カナ）" },
  { value: "value-desc", label: "評価額の大きい順" },
  { value: "value-asc", label: "評価額の小さい順" },
] as const;

export type PropertySortMode = typeof PROPERTY_SORT_MODES[number]["value"];

/**
 * 既定は顧客順。APIの `orderBy` は顧客名の昇順＝漢字のコードポイント順で、
 * 顧客一覧と同じく人間には無意味な並びなので、画面側でカナ順へ並べ直す。
 */
export const PROPERTY_SORT_DEFAULT: PropertySortMode = "client";

/** 比較器は1つだけ作る（行数×比較回数で呼ばれるため、比較のたびに new しない）。 */
const collator = new Intl.Collator("ja", { numeric: true });

/** カナは任意入力なので、空のときは漢字名で代替する（顧客一覧の kanaSortKey と同じ規則）。 */
const ownerSortKey = (row: PropertyRow) => normalizeSearchText(row.clientNameKana || row.clientName);

/**
 * 同じ顧客・同じ金額の行は 0 を返して元の順（APIの `sortOrder`＝明細画面の並び）のまま残す。
 * 配列の並び替えは安定なので、これで並びがぶれることはない。
 */
export function sortProperties(rows: PropertyRow[], mode: PropertySortMode) {
  const sorted = [...rows];
  if (mode === "value-desc") sorted.sort((left, right) => right.valueJpy - left.valueJpy);
  else if (mode === "value-asc") sorted.sort((left, right) => left.valueJpy - right.valueJpy);
  else sorted.sort((left, right) => collator.compare(ownerSortKey(left), ownerSortKey(right)));
  return sorted;
}

/** CSVの列。見出しと値をここだけで決め、列を足すときに片方を直し忘れないようにする。 */
export const PROPERTY_CSV_COLUMNS: ReadonlyArray<{ header: string; value: (row: PropertyRow) => string }> = [
  { header: "顧客コード", value: (row) => row.clientCode },
  { header: "顧客名", value: (row) => row.clientName },
  { header: "顧客名カナ", value: (row) => row.clientNameKana },
  { header: "担当者", value: (row) => row.assignedStaff },
  { header: "年度", value: (row) => String(row.fiscalYear) },
  { header: "B/S基準日", value: (row) => row.asOfDate },
  { header: "科目", value: (row) => row.categoryLabel },
  { header: "区分", value: (row) => row.propertyTypeLabel },
  { header: "名称", value: (row) => row.name },
  // 所在は構造のまま列に分ける（照合に使えるように）。構造の無い古い明細は原文の列だけが埋まる
  { header: "市区町村コード", value: (row) => row.location.municipalityCode },
  { header: "県", value: (row) => row.location.prefectureName },
  { header: "市区町村", value: (row) => row.location.municipalityName },
  { header: "大字", value: (row) => row.location.townName },
  { header: "小字・丁目", value: (row) => row.location.aza },
  { header: "番地", value: (row) => row.location.lotNumber },
  { header: "家屋番号", value: (row) => row.propertyType === "BUILDING" ? row.location.houseNumber : "" },
  { header: "地目・用途", value: (row) => row.useLabel },
  { header: "面積（㎡）", value: (row) => row.area === null ? "" : String(row.area) },
  { header: "持分", value: (row) => row.ownership },
  { header: "固定資産税評価額（円）", value: (row) => row.fixedAssetTaxValue === null ? "" : String(row.fixedAssetTaxValue) },
  { header: "評価額（円）", value: (row) => String(row.valueJpy) },
  { header: "評価方法", value: (row) => row.valuationMethod },
  { header: "算式", value: (row) => row.valuationDetail },
  { header: "備考", value: (row) => row.note },
];

/**
 * Excel で開く前提のCSV。先頭にBOMを付け（付けないと日本語が文字化けする）、
 * 改行はCRLF、値はすべて引用符で囲む（所在地や備考にカンマ・改行が入っても列がずれない）。
 */
export function propertiesCsv(rows: PropertyRow[], includePlan = false) {
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const columns = includePlan ? [...PROPERTY_CSV_COLUMNS,
    { header: "今後の方針", value: (row: PropertyRow) => row.planLabel },
    { header: "希望時期", value: (row: PropertyRow) => row.planTiming },
    { header: "方針メモ", value: (row: PropertyRow) => row.planNote },
  ] : PROPERTY_CSV_COLUMNS;
  const lines = [
    columns.map((column) => quote(column.header)),
    ...rows.map((row) => columns.map((column) => quote(column.value(row)))),
  ];
  return `﻿${lines.map((cells) => cells.join(",")).join("\r\n")}\r\n`;
}

/** 書き出したCSVのファイル名。バックアップのJSONと同じ付け方に揃える。 */
export const propertiesCsvFileName = (now?: Date) => exportFileName("不動産一覧", "csv", now);
