import { describe, expect, it } from 'vitest';
import { SORTS, caseMatches, caseProgress, columnSort, pageNumbers, paginate, parseProgressFilter, parseSort, progressCounts } from './caseList';
import type { CaseSummary } from '../types';

// 名前はすべて架空
const c = (over: Partial<CaseSummary> & { id: number }): CaseSummary => ({
  name: '架空案件',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  referenceDate: null,
  assignee: null,
  transactionCount: 0,
  unclassifiedCount: 0,
  accountCount: 0,
  ...over,
});

describe('caseProgress / progressCounts', () => {
  it('未分類があれば未分類あり、取引があれば分類完了、無ければ未取込', () => {
    const list = [c({ id: 1, transactionCount: 5, unclassifiedCount: 2 }), c({ id: 2, transactionCount: 5 }), c({ id: 3 }), c({ id: 4, transactionCount: 1 })];
    expect(list.map(caseProgress)).toEqual(['unclassified', 'done', 'empty', 'done']);
    expect(progressCounts(list)).toEqual({ all: 4, unclassified: 1, done: 2, empty: 1 });
  });

  it('URL の値は知らないものを既定へ戻す', () => {
    expect(parseProgressFilter('done')).toBe('done');
    expect(parseProgressFilter('xxx')).toBe('all');
    expect(parseSort('updated')).toBe('updated');
    expect(parseSort(null)).toBe('newest');
  });
});

describe('columnSort', () => {
  it('最初は名前なら昇順、件数・日付なら降順。同じ見出しをもう一度押すと逆になる', () => {
    expect(columnSort('name', 'newest')).toEqual({ dir: null, next: 'name' });
    expect(columnSort('name', 'name')).toEqual({ dir: 'asc', next: 'nameDesc' });
    expect(columnSort('count', 'newest')).toEqual({ dir: null, next: 'countDesc' });
    expect(columnSort('created', 'newest')).toEqual({ dir: 'desc', next: 'oldest' });
    expect(columnSort('updated', 'updatedOldest')).toEqual({ dir: 'asc', next: 'updated' });
  });

  it('向きどおりに並ぶ', () => {
    const list = [c({ id: 1, transactionCount: 5, updatedAt: '2026-02-01T00:00:00Z' }), c({ id: 2, transactionCount: 9, updatedAt: '2026-03-01T00:00:00Z' })];
    const ids = (value: string) => [...list].sort(SORTS.find((s) => s.value === value)!.compare).map((x) => x.id);
    expect(ids('countDesc')).toEqual([2, 1]);
    expect(ids('countAsc')).toEqual([1, 2]);
    expect(ids('updatedOldest')).toEqual([1, 2]);
  });
});

describe('caseMatches', () => {
  it('案件名と担当者名のどちらでも当たり、語は全部含まれていること', () => {
    const x = c({ id: 1, name: '架空 太郎（相続）' });
    expect(caseMatches(x, '太郎', '')).toBe(true);
    expect(caseMatches(x, '山田', '山田')).toBe(true);
    expect(caseMatches(x, '太郎 山田', '山田')).toBe(true);
    expect(caseMatches(x, '太郎 鈴木', '山田')).toBe(false);
    expect(caseMatches(x, '（相続）', '')).toBe(true);
    expect(caseMatches(x, '  ', '')).toBe(true);
  });
});

describe('paginate / pageNumbers', () => {
  const rows = Array.from({ length: 120 }, (_, i) => i + 1);

  it('50件ずつ。範囲外のページは端へ寄せる', () => {
    expect(paginate(rows, 1)).toMatchObject({ page: 1, pages: 3, from: 1, to: 50 });
    expect(paginate(rows, 3)).toMatchObject({ page: 3, from: 101, to: 120 });
    expect(paginate(rows, 9).page).toBe(3);
    expect(paginate(rows, 0).page).toBe(1);
    expect(paginate([], 2)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0 });
  });

  it('ページが多いときは先頭・末尾・前後だけを出し、間を省く', () => {
    expect(pageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(1, 10)).toEqual([1, 2, null, 10]);
    expect(pageNumbers(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageNumbers(10, 10)).toEqual([1, null, 9, 10]);
  });
});
