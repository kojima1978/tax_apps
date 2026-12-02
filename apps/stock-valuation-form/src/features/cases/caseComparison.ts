import type { CaseSummary } from './api';
import { taxPeriodOrder } from './caseGroups';

export function comparisonYear(item: Pick<CaseSummary, 'taxPeriod'>): number | null {
  const order = taxPeriodOrder(item.taxPeriod);
  return order === null ? null : Math.floor(order / 10000);
}

/** 暦年に欠けがあっても、古い案件を詰めて表示しない。 */
export function comparisonCandidates(items: readonly CaseSummary[], year: number) {
  return items.filter(item => item.archivedAt === null && comparisonYear(item) === year);
}
