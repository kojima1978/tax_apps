import { CASE_STATUS_OPTIONS } from '@/types/constants';

/** 一覧の見出しで並べ替えられる項目。URL の sortBy と API の受け付ける値もここから決まる。 */
export const CASE_SORT_KEYS = ['deceasedName', 'dateOfDeath', 'status', 'assignee', 'bestAmount'] as const;
export type CaseSortKey = (typeof CASE_SORT_KEYS)[number];
export type CaseSortOrder = 'asc' | 'desc';
export interface CaseSort { sortBy?: CaseSortKey; sortOrder?: CaseSortOrder }

/** 売上だけは大きい方から見たい。ほかは小さい方（早い・五十音・手前の段階）から */
const FIRST_ORDER: Record<CaseSortKey, CaseSortOrder> = {
  deceasedName: 'asc',
  dateOfDeath: 'asc',
  status: 'asc',
  assignee: 'asc',
  bestAmount: 'desc',
};

/** 狭い画面の「並び順」の選択肢。見出しで作れる並びをすべて載せる */
export const CASE_SORT_OPTIONS: readonly { sortBy: CaseSortKey; sortOrder: CaseSortOrder; label: string }[] = [
  { sortBy: 'dateOfDeath', sortOrder: 'asc', label: '申告期限の早い順' },
  { sortBy: 'dateOfDeath', sortOrder: 'desc', label: '申告期限の遅い順' },
  { sortBy: 'deceasedName', sortOrder: 'asc', label: '被相続人の五十音順' },
  { sortBy: 'deceasedName', sortOrder: 'desc', label: '被相続人の五十音の逆順' },
  { sortBy: 'status', sortOrder: 'asc', label: '進捗の手前から' },
  { sortBy: 'status', sortOrder: 'desc', label: '進捗の先から' },
  { sortBy: 'assignee', sortOrder: 'asc', label: '担当者の五十音順' },
  { sortBy: 'assignee', sortOrder: 'desc', label: '担当者の五十音の逆順' },
  { sortBy: 'bestAmount', sortOrder: 'desc', label: '売上の多い順' },
  { sortBy: 'bestAmount', sortOrder: 'asc', label: '売上の少ない順' },
];

export function isCaseSortKey(value: string | null | undefined): value is CaseSortKey {
  return (CASE_SORT_KEYS as readonly string[]).includes(value ?? '');
}

/** 見出しを押したときの次の並び。1回目→逆順→標準の並びへ戻る */
export function nextCaseSort(current: CaseSort, key: CaseSortKey): CaseSort {
  const first = FIRST_ORDER[key];
  if (current.sortBy !== key) return { sortBy: key, sortOrder: first };
  if ((current.sortOrder ?? 'asc') === first) return { sortBy: key, sortOrder: first === 'asc' ? 'desc' : 'asc' };
  return { sortBy: undefined, sortOrder: undefined };
}

export interface CaseSortRow {
  id: number;
  deceasedName: string;
  deceasedNameKana: string;
  dateOfDeath: Date;
  status: string;
  feeAmount: number | null;
  estimateAmount: number | null;
  assignee: { name: string; nameKana: string } | null;
}

/** 氏名はフリガナで比べる。フリガナの無い人は読みが分からないので、ある人の後ろへ氏名順で並べる */
type NameKey = { hasKana: boolean; text: string };
const collator = new Intl.Collator('ja');

function nameKey(name: string, kana: string): NameKey {
  return { hasKana: Boolean(kana.trim()), text: kana.trim() || name.trim() };
}

function sortValue(row: CaseSortRow, key: CaseSortKey): number | NameKey | null {
  switch (key) {
    case 'deceasedName': return nameKey(row.deceasedName, row.deceasedNameKana);
    case 'dateOfDeath': return row.dateOfDeath.getTime();
    case 'status': return (CASE_STATUS_OPTIONS as readonly string[]).indexOf(row.status);
    case 'assignee': return row.assignee ? nameKey(row.assignee.name, row.assignee.nameKana) : null;
    // 確定が無ければ見込。どちらも無い案件は未入力として扱う
    case 'bestAmount': return (row.feeAmount || 0) > 0 ? row.feeAmount : row.estimateAmount || null;
  }
}

/**
 * 年度をまたいで比べる（見出しを押した人は、その項目で全体を並べたい）。
 * 担当者未設定・金額未入力は、昇順でも降順でも末尾へ置く。
 */
export function compareCases(key: CaseSortKey, order: CaseSortOrder) {
  const sign = order === 'asc' ? 1 : -1;
  return (a: CaseSortRow, b: CaseSortRow): number => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    let result = 0;
    if (x === null || y === null) {
      result = Number(x === null) - Number(y === null);
    } else if (typeof x === 'number' || typeof y === 'number') {
      result = (Number(x) - Number(y)) * sign;
    } else if (x.hasKana !== y.hasKana) {
      result = x.hasKana ? -1 : 1;
    } else {
      result = collator.compare(x.text, y.text) * sign;
    }
    // 同じ値の中は期限の早い順。最後は id で固定し、ページをまたいで重複・抜けを出さない
    return result || a.dateOfDeath.getTime() - b.dateOfDeath.getTime() || a.id - b.id;
  };
}
