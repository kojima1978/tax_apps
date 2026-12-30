import { CLIENT_SORT_DEFAULT, CLIENT_SORT_MODES, type ClientSortMode } from "@/lib/clients";
import { PAGE_SIZE_DEFAULT, PAGE_SIZES } from "@/lib/pagination";

/**
 * 顧客一覧の絞り込み・並び・位置。顧客を開いて戻ったときに、探し直さずに済むよう残す。
 * 検索語は顧客名そのものなので URL（アクセスログに残る）には載せず、このタブの中だけに置く。
 */
export type ClientListState = {
  query: string;
  quality: ClientQualityFilter;
  staffId: number | null;
  sort: ClientSortMode;
  pageSize: number;
  index: number;
};
export const CLIENT_QUALITY_FILTERS = ["all", "attention", "critical"] as const;
export type ClientQualityFilter = typeof CLIENT_QUALITY_FILTERS[number];

export const CLIENT_LIST_STORAGE_KEY = "pb.client-list.v1";
export const CLIENT_LIST_DEFAULT: ClientListState = { query: "", quality: "all", staffId: null, sort: CLIENT_SORT_DEFAULT, pageSize: PAGE_SIZE_DEFAULT, index: 0 };

const isId = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0;

/** 保存値を読む。壊れた値・今は無い選択肢は、その項目だけ既定に戻す。 */
export function parseClientListState(raw: string | null): ClientListState {
  let saved: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (typeof value !== "object" || value === null) return CLIENT_LIST_DEFAULT;
    saved = value as Record<string, unknown>;
  } catch {
    return CLIENT_LIST_DEFAULT;
  }
  return {
    query: typeof saved.query === "string" ? saved.query : "",
    quality: CLIENT_QUALITY_FILTERS.find((value) => value === saved.quality) ?? "all",
    staffId: isId(saved.staffId) ? saved.staffId : null,
    sort: CLIENT_SORT_MODES.find((mode) => mode.value === saved.sort)?.value ?? CLIENT_SORT_DEFAULT,
    pageSize: PAGE_SIZES.find((size) => size === saved.pageSize) ?? PAGE_SIZE_DEFAULT,
    index: isId(saved.index) ? saved.index : 0,
  };
}

/**
 * 開いたときの状態を決める。URL の ?staffId=（社員台帳の担当件数からのリンク）が前回と違う担当者なら、
 * 残っていた検索語などは使わない ── 台帳の件数と一覧の件数が食い違って見えるため。
 */
export function initialClientListState(raw: string | null, urlStaffId: number | null): ClientListState {
  const saved = parseClientListState(raw);
  if (!isId(urlStaffId) || urlStaffId === saved.staffId) return saved;
  return { ...CLIENT_LIST_DEFAULT, staffId: urlStaffId, sort: saved.sort, pageSize: saved.pageSize };
}
