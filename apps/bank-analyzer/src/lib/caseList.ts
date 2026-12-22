// 案件一覧の絞り込み・並べ替え・ページ分けの決まり（画面 CaseListPage とは分けてテストする）

import type { CaseSummary } from '../types';

/** 分類の進み具合。一覧の「分類状況」のバッジと絞り込みのチップで同じ判定を使う */
export type CaseProgress = 'unclassified' | 'done' | 'empty';

export function caseProgress(c: Pick<CaseSummary, 'unclassifiedCount' | 'transactionCount'>): CaseProgress {
  if (c.unclassifiedCount > 0) return 'unclassified';
  return c.transactionCount > 0 ? 'done' : 'empty';
}

export const PROGRESS_FILTERS = [
  { value: 'all', label: 'すべて' },
  { value: 'unclassified', label: '未分類あり' },
  { value: 'done', label: '分類完了' },
  { value: 'empty', label: '未取込' },
] as const;
export type ProgressFilter = (typeof PROGRESS_FILTERS)[number]['value'];

export function parseProgressFilter(value: string | null): ProgressFilter {
  return PROGRESS_FILTERS.some((f) => f.value === value) ? (value as ProgressFilter) : 'all';
}

/** 絞り込みのチップに添える件数（ほかの絞り込みを当てた後の件数） */
export function progressCounts(cases: readonly CaseSummary[]): Record<ProgressFilter, number> {
  const counts: Record<ProgressFilter, number> = { all: cases.length, unclassified: 0, done: 0, empty: 0 };
  for (const c of cases) counts[caseProgress(c)] += 1;
  return counts;
}

export const SORTS = [
  { value: 'newest', label: '作成が新しい順', compare: (a: CaseSummary, b: CaseSummary) => b.createdAt.localeCompare(a.createdAt) },
  { value: 'updated', label: '更新が新しい順', compare: (a: CaseSummary, b: CaseSummary) => b.updatedAt.localeCompare(a.updatedAt) },
  { value: 'oldest', label: '作成が古い順', compare: (a: CaseSummary, b: CaseSummary) => a.createdAt.localeCompare(b.createdAt) },
  { value: 'updatedOldest', label: '更新が古い順', compare: (a: CaseSummary, b: CaseSummary) => a.updatedAt.localeCompare(b.updatedAt) },
  { value: 'name', label: '名前順', compare: (a: CaseSummary, b: CaseSummary) => a.name.localeCompare(b.name, 'ja') },
  { value: 'nameDesc', label: '名前の逆順', compare: (a: CaseSummary, b: CaseSummary) => b.name.localeCompare(a.name, 'ja') },
  { value: 'countDesc', label: '取引が多い順', compare: (a: CaseSummary, b: CaseSummary) => b.transactionCount - a.transactionCount },
  { value: 'countAsc', label: '取引が少ない順', compare: (a: CaseSummary, b: CaseSummary) => a.transactionCount - b.transactionCount },
  { value: 'unclassified', label: '未分類が多い順', compare: (a: CaseSummary, b: CaseSummary) => b.unclassifiedCount - a.unclassifiedCount },
] as const;
export type SortValue = (typeof SORTS)[number]['value'];

export function parseSort(value: string | null): SortValue {
  return SORTS.some((s) => s.value === value) ? (value as SortValue) : 'newest';
}

/** 見出しで並べ替える列。first は最初に押したときの並び（名前は昇順、件数と日付は大きい・新しい方から） */
const SORT_COLUMNS = {
  name: { asc: 'name', desc: 'nameDesc', first: 'asc' },
  count: { asc: 'countAsc', desc: 'countDesc', first: 'desc' },
  created: { asc: 'oldest', desc: 'newest', first: 'desc' },
  updated: { asc: 'updatedOldest', desc: 'updated', first: 'desc' },
} as const satisfies Record<string, { asc: SortValue; desc: SortValue; first: 'asc' | 'desc' }>;
export type SortColumn = keyof typeof SORT_COLUMNS;

/** その列の今の向き（ほかの列で並んでいれば null）と、見出しを押したときの並び */
export function columnSort(column: SortColumn, current: SortValue): { dir: 'asc' | 'desc' | null; next: SortValue } {
  const { asc, desc, first } = SORT_COLUMNS[column];
  const dir = current === asc ? 'asc' : current === desc ? 'desc' : null;
  const nextDir = dir === null ? first : dir === 'asc' ? 'desc' : 'asc';
  return { dir, next: nextDir === 'asc' ? asc : desc };
}

/** 案件名か担当者名に、空白で区切った語が全部含まれていれば当たり（大文字小文字・全角半角は寄せる） */
export function caseMatches(c: CaseSummary, query: string, assigneeName: string): boolean {
  const norm = (s: string) => s.normalize('NFKC').toLocaleLowerCase('ja');
  const terms = norm(query).split(/\s+/).filter((t) => t !== '');
  const text = norm(`${c.name} ${assigneeName}`);
  return terms.every((t) => text.includes(t));
}

/** 1ページの件数。多すぎると「⋮」や担当者の列を探すのにスクロールが長くなる */
export const PAGE_SIZE = 50;

/**
 * 指定のページの行と、実際に出すページ番号（範囲外は端へ寄せる）。
 * 絞り込みで件数が減って今のページが無くなっても、空の画面にしない
 */
export function paginate<T>(rows: readonly T[], page: number, size = PAGE_SIZE): { rows: T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const slice = rows.slice(start, start + size);
  return { rows: slice, page: current, pages, from: slice.length ? start + 1 : 0, to: start + slice.length };
}

/** ページ送りに並べる番号。多いときは先頭・末尾・今の前後だけ出し、間は null（…）にする */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}
