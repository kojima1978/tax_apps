import { describe, expect, it } from 'vitest';
import { CASE_SORT_KEYS, CASE_SORT_OPTIONS, compareCases, nextCaseSort, type CaseSortRow } from './case-sort';

const row = (id: number, extra: Partial<CaseSortRow> = {}): CaseSortRow => ({
  id, deceasedName: '架空　太郎', deceasedNameKana: 'カクウ　タロウ', dateOfDeath: new Date('2026-01-01'),
  status: '受託', feeAmount: 0, estimateAmount: 0, assignee: null, ...extra,
});
const ids = (rows: CaseSortRow[], ...args: Parameters<typeof compareCases>) => rows.toSorted(compareCases(...args)).map(r => r.id);

describe('案件一覧の並べ替え', () => {
  it('氏名はフリガナの順。フリガナの無い人はどちらの向きでも後ろ', () => {
    const rows = [
      row(1, { deceasedName: '亜', deceasedNameKana: '' }),
      row(2, { deceasedName: '一ノ瀬', deceasedNameKana: 'イチノセ' }),
      row(3, { deceasedName: '渡辺', deceasedNameKana: 'ワタナベ' }),
      row(4, { deceasedName: '青木', deceasedNameKana: 'アオキ' }),
    ];
    expect(ids(rows, 'deceasedName', 'asc')).toEqual([4, 2, 3, 1]);
    expect(ids(rows, 'deceasedName', 'desc')).toEqual([3, 2, 4, 1]);
  });

  it('進捗は文字の順ではなく段階の順', () => {
    const rows = [row(1, { status: '入金済' }), row(2, { status: '見積前' }), row(3, { status: '手続中' }), row(4, { status: '受託' })];
    expect(ids(rows, 'status', 'asc')).toEqual([2, 4, 3, 1]);
    expect(ids(rows, 'status', 'desc')).toEqual([1, 3, 4, 2]);
  });

  it('担当者未設定はどちらの向きでも末尾', () => {
    const rows = [row(1), row(2, { assignee: { name: '山本', nameKana: 'ヤマモト' } }), row(3, { assignee: { name: '伊藤', nameKana: 'イトウ' } })];
    expect(ids(rows, 'assignee', 'asc')).toEqual([3, 2, 1]);
    expect(ids(rows, 'assignee', 'desc')).toEqual([2, 3, 1]);
  });

  it('売上は確定を優先し、金額未入力はどちらの向きでも末尾', () => {
    const rows = [
      row(1, { feeAmount: null, estimateAmount: null }),
      row(2, { feeAmount: 100, estimateAmount: 900 }),
      row(3, { feeAmount: 0, estimateAmount: 500 }),
    ];
    expect(ids(rows, 'bestAmount', 'desc')).toEqual([3, 2, 1]);
    expect(ids(rows, 'bestAmount', 'asc')).toEqual([2, 3, 1]);
  });

  it('同じ値の中は期限の早い順、それも同じなら id 順で固定する', () => {
    const rows = [row(3), row(2), row(1, { dateOfDeath: new Date('2026-05-01') })];
    expect(ids(rows, 'status', 'desc')).toEqual([2, 3, 1]);
    expect(ids(rows, 'dateOfDeath', 'desc')).toEqual([1, 2, 3]);
  });
});

describe('見出しを押したときの切り替え', () => {
  it('1回目→逆順→標準の並び', () => {
    const first = nextCaseSort({}, 'dateOfDeath');
    expect(first).toEqual({ sortBy: 'dateOfDeath', sortOrder: 'asc' });
    const second = nextCaseSort(first, 'dateOfDeath');
    expect(second).toEqual({ sortBy: 'dateOfDeath', sortOrder: 'desc' });
    expect(nextCaseSort(second, 'dateOfDeath')).toEqual({ sortBy: undefined, sortOrder: undefined });
  });

  it('売上は多い順から始め、別の見出しへ移ると最初の向きになる', () => {
    expect(nextCaseSort({ sortBy: 'status', sortOrder: 'desc' }, 'bestAmount')).toEqual({ sortBy: 'bestAmount', sortOrder: 'desc' });
  });

  it('狭い画面の選択肢は全項目を両方の向きで持つ', () => {
    expect(CASE_SORT_OPTIONS.map(o => `${o.sortBy}:${o.sortOrder}`).sort())
      .toEqual(CASE_SORT_KEYS.flatMap(k => [`${k}:asc`, `${k}:desc`]).sort());
  });
});
