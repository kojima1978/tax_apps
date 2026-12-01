import type { CaseSummary } from './api';

export function casesInView(items: readonly CaseSummary[], trash: boolean) {
  return items.filter(item => trash ? item.archivedAt !== null : item.archivedAt === null);
}

export function sortedTrash(items: readonly CaseSummary[]) {
  return casesInView(items, true).sort((a, b) => Date.parse(b.archivedAt!) - Date.parse(a.archivedAt!) || b.id - a.id);
}
