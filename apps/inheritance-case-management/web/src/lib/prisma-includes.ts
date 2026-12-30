import type { Prisma } from '@prisma/client';
import { relationshipSortFor } from '@/lib/constants/heir-relationships';

export const CASE_INCLUDE = {
  heirs: {
    include: { person: true },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
  relatedParties: { include: { person: true }, orderBy: { sortOrder: 'asc' } },
  progress: { orderBy: { sortOrder: 'asc' } },
  expenses: { orderBy: { sortOrder: 'asc' } },
  specialAdditions: { orderBy: { sortOrder: 'asc' } },
  administrativeFees: { orderBy: { sortOrder: 'asc' } },
  assignee: { include: { department: true } },
  internalReferrer: { include: { department: true } },
  referrer: { include: { company: true, branch: true } },
} satisfies Prisma.InheritanceCaseInclude;

export const CASE_LIST_SELECT = {
  id: true,
  deceasedName: true,
  deceasedNameKana: true,
  dateOfDeath: true,
  status: true,
  isUndivided: true,
  feeAmount: true,
  estimateAmount: true,
  fiscalYear: true,
  summary: true,
  memo: true,
  caseAddedDate: true,
  caseCompletedDate: true,
  billedDate: true,
  paidDate: true,
  assignee: { select: { id: true, name: true } },
  internalReferrer: { select: { id: true, name: true } },
  // 「次の予定」を出すのに使う
  progress: { select: { stepId: true, name: true, date: true }, orderBy: { sortOrder: 'asc' } },
  schedule: { select: { startMonth: true, steps: true } },
} satisfies Prisma.InheritanceCaseSelect;

export const ASSIGNEE_INCLUDE = {
  department: true,
} as const;

export const REFERRER_INCLUDE = {
  company: true,
  branch: true,
} as const;

/** POST/PUT 用: heirs 配列を Prisma create 入力に変換 */
export function toHeirCreateData(heirs: { personId: number; relationship?: string; memo?: string }[]) {
  return heirs.map((h, i) => {
    const relationship = h.relationship ?? '';
    return {
      personId: h.personId,
      relationship,
      memo: h.memo ?? '',
      sortOrder: i,
    };
  });
}

/** POST/PUT 用: relatedParties 配列を Prisma create 入力に変換 */
export function toRelatedPartyCreateData(parties: { personId: number; memo?: string }[]) {
  return parties.map((p, i) => ({
    personId: p.personId,
    memo: p.memo ?? '',
    sortOrder: i,
  }));
}

/** POST/PUT 用: progress 配列を Prisma create 入力に変換 */
export function toProgressCreateData(progress: { id: string; name: string; date: string | null; memo?: string; isDynamic?: boolean }[]) {
  return progress.map((p, i) => ({
    stepId: p.id,
    name: p.name,
    date: p.date ? toDate(p.date) : null,
    memo: p.memo ?? '',
    isDynamic: p.isDynamic ?? false,
    sortOrder: i,
  }));
}

/** POST/PUT 用: expenses 配列を Prisma create 入力に変換 */
export function toExpenseCreateData(expenses: { date: string; description: string; amount: number; memo?: string | null; payerCompany?: string | null }[]) {
  return expenses.map((e, i) => ({
    date: toDate(e.date),
    description: e.description,
    amount: e.amount,
    memo: e.memo ?? null,
    payerCompany: e.payerCompany?.trim() || null,
    sortOrder: i,
  }));
}

/** POST/PUT 用: administrativeFees 配列を Prisma create 入力に変換。
 *  分類・手続き内容・単価は料金表から**写した値**をそのまま保存する
 *  （料金表を後で変えても、過去案件の明細は動かさない） */
export function toAdministrativeFeeCreateData(
  fees: { feeItemId?: number | null; category?: string; name: string; quantity: number; unitPrice: number; memo?: string | null }[],
) {
  return fees.map((f, i) => ({
    feeItemId: f.feeItemId ?? null,
    category: (f.category ?? '').trim(),
    name: f.name.trim(),
    quantity: f.quantity,
    unitPrice: f.unitPrice,
    memo: f.memo?.trim() ? f.memo.trim() : null,
    sortOrder: i,
  }));
}

export function toSpecialAdditionCreateData(additions: { description: string; amount: number }[]) {
  return additions.slice(0, 2).map((a, i) => ({
    description: a.description.trim(),
    amount: a.amount,
    sortOrder: i,
  }));
}

// ── Date ↔ String 変換ヘルパー ──────────────────────────────

/** YYYY-MM-DD 文字列 → Date（Prisma書込用） */
export function toDate(dateStr: string): Date {
  return new Date(dateStr + 'T00:00:00.000Z');
}

/** Date → YYYY-MM-DD 文字列（APIレスポンス用） */
export function toDateStr(date: Date | string | null): string | null {
  if (!date) return null;
  if (typeof date === 'string') return date.substring(0, 10);
  return date.toISOString().split('T')[0];
}

type NumberAmounts<T> = { [K in keyof T]: bigint extends T[K] ? Exclude<T[K], bigint> | number : T[K] };

/** BIGINT の列（遺産総額・申告納税額）を number に直す。bigint のままだと JSON にできない。
 *  入力の上限（MAX_ESTATE_AMOUNT）は number で正確に表せる範囲に収まっている */
export function withNumberAmounts<T extends object>(row: T): NumberAmounts<T> {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, typeof value === 'bigint' ? Number(value) : value]),
  ) as NumberAmounts<T>;
}

/** Prisma の案件データを API レスポンス形式に変換（Date→文字列、BIGINT→number） */
export function serializeCase<T extends {
  dateOfDeath: Date | string;
  caseAddedDate?: Date | string | null;
  caseCompletedDate?: Date | string | null;
  billedDate?: Date | string | null;
  paidDate?: Date | string | null;
  progress?: { date: Date | string | null }[];
  expenses?: { date: Date | string }[];
  heirs?: { sortOrder: number; relationship: string; person?: { dateOfBirth?: Date | string | null } | null }[];
}>(c: T): NumberAmounts<T> {
  return {
    ...withNumberAmounts(c),
    dateOfDeath: toDateStr(c.dateOfDeath as Date) ?? '',
    caseAddedDate: toDateStr(c.caseAddedDate as Date | null) ?? null,
    caseCompletedDate: toDateStr(c.caseCompletedDate as Date | null) ?? null,
    billedDate: toDateStr(c.billedDate as Date | null) ?? null,
    paidDate: toDateStr(c.paidDate as Date | null) ?? null,
    progress: c.progress?.map(p => ({
      ...p,
      date: toDateStr(p.date as Date | null),
    })),
    expenses: c.expenses?.map(e => ({
      ...e,
      date: toDateStr(e.date as Date) ?? '',
    })),
    heirs: c.heirs?.slice().sort((a, b) =>
      a.sortOrder - b.sortOrder || relationshipSortFor(a.relationship) - relationshipSortFor(b.relationship),
    ).map(h => ({
      ...h,
      relationshipSortOrder: relationshipSortFor(h.relationship),
      ...(h.person ? { person: { ...h.person, dateOfBirth: toDateStr(h.person.dateOfBirth ?? null) } } : {}),
    })),
  };
}
