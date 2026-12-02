import { expect, it } from 'vitest';
import type { CaseSummary } from '../api';
import { comparisonCandidates, comparisonYear } from '../caseComparison';

function item(id: number, taxPeriod: string, archivedAt: string | null = null): CaseSummary {
  return { id, taxPeriod, archivedAt, companyName: '架空会社', companyKey: null, assignee: null, createdAt: '', updatedAt: '' };
}

it('欠けている前期を詰めず、ゴミ箱を除き、同一年の候補を保持する', () => {
  const cases = [
    item(1, '令和8年3月31日'),
    item(2, '令和7年3月31日', '2026-05-01T00:00:00Z'),
    item(3, '令和6年3月31日'),
    item(4, '令和6年9月30日'),
    item(5, ''),
  ];
  const year = comparisonYear(cases[0]!);
  expect(year).toBe(2026);
  expect(comparisonCandidates(cases, year! - 1)).toEqual([]);
  expect(comparisonCandidates(cases, year! - 2).map(c => c.id)).toEqual([3, 4]);
  expect(comparisonYear(cases[4]!)).toBeNull();
});
