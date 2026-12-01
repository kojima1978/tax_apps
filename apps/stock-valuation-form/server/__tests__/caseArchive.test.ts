import { describe, expect, it } from 'vitest';
import { parseArchiveTargets } from '../caseArchive.js';

describe('会社一覧からの削除対象', () => {
  const row = { id: 1, expectedUpdatedAt: '2026-12-01T10:00:00.000Z' };
  it('選択した案件IDと確認時点の更新日時を保持する', () => {
    expect(parseArchiveTargets({ cases: [row, { ...row, id: 3 }] })).toEqual([
      { id: 1, expectedUpdatedAt: new Date(row.expectedUpdatedAt) },
      { id: 3, expectedUpdatedAt: new Date(row.expectedUpdatedAt) },
    ]);
  });
  it.each([[], [row, row], [{ id: 0, expectedUpdatedAt: row.expectedUpdatedAt }], [{ id: 1 }], [{ ...row, expectedUpdatedAt: '不明' }]].map(cases => ({ cases })))('未選択・重複・不正な対象は拒否する: %j', ({ cases }) => {
    expect(() => parseArchiveTargets({ cases })).toThrow();
  });
});
