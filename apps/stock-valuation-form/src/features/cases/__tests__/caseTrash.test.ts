import { describe, expect, it } from 'vitest';
import { casesInView, sortedTrash } from '../caseTrash';
import { groupCasesByCompany } from '../caseGroups';
import type { CaseSummary } from '../api';

const cases: CaseSummary[] = [
  { id: 1, companyName: '架空株式会社', companyKey: null, taxPeriod: '令和8年1月1日', assignee: null, archivedAt: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
  { id: 2, companyName: '架空株式会社', companyKey: null, taxPeriod: '令和7年1月1日', assignee: null, archivedAt: '2026-11-30T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
  { id: 3, companyName: '削除済みの会社', companyKey: null, taxPeriod: '令和8年1月1日', assignee: null, archivedAt: '2026-12-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z' },
];
describe('会社一覧とゴミ箱の分離', () => {
  it('同じ会社の年分でも、通常と削除済みを混ぜない', () => {
    expect(casesInView(cases, false).map(c => c.id)).toEqual([1]);
    expect(casesInView(cases, true).map(c => c.id)).toEqual([2, 3]);
    expect(groupCasesByCompany(casesInView(cases, false))).toHaveLength(1);
  });
  it('ゴミ箱を削除日時の新しい順に並べ、元のリストは変更しない', () => {
    expect(sortedTrash(cases).map(c => c.id)).toEqual([3, 2]);
    expect(cases.map(c => c.id)).toEqual([1, 2, 3]);
  });
  it('復元するとゴミ箱から消え、通常一覧に戻る', () => {
    const restored = cases.map(c => c.id === 3 ? { ...c, archivedAt: null } : c);
    expect(casesInView(restored, true).map(c => c.id)).toEqual([2]);
    expect(casesInView(restored, false).map(c => c.id)).toEqual([1, 3]);
  });
});
