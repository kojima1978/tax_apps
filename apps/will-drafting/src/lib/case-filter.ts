import { normalizeForSearch } from '@/src/shared/staff-directory/assignee';
import type { CaseBody } from './schema';

/** 案件一覧の検索と絞り込み */

export interface CaseFilter { query: string; status: CaseBody['status'] | ''; staff: string }
export const NO_FILTER: CaseFilter = { query: '', status: '', staff: '' };
/** 担当者の絞り込みで「担当者が未設定の案件」を表す値 */
export const NO_STAFF = '#none';

interface Row { name: string; kana: string; staffName: string; status: CaseBody['status'] }

export function matchesFilter(row: Row, { query, status, staff }: CaseFilter): boolean {
  if (status && row.status !== status) return false;
  if (staff && row.staffName !== (staff === NO_STAFF ? '' : staff)) return false;
  const text = normalizeForSearch(`${row.name}${row.kana}${row.staffName}`);
  return query.split(/[\s　]+/).map(normalizeForSearch).filter(Boolean).every((word) => text.includes(word));
}

/** 絞り込みに出す担当者。案件にある人だけを、件数つきで */
export function staffOptions(rows: Row[]): { value: string; label: string }[] {
  const counts = new Map<string, number>();
  rows.forEach((row) => counts.set(row.staffName, (counts.get(row.staffName) ?? 0) + 1));
  return [...counts].sort(([a], [b]) => Number(a === '') - Number(b === '') || a.localeCompare(b, 'ja'))
    .map(([name, count]) => ({ value: name || NO_STAFF, label: `${name || '未設定'}（${count}）` }));
}
