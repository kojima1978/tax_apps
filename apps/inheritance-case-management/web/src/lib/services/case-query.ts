import type { Prisma } from '@prisma/client';
import { toDate } from '@/lib/prisma-includes';
import { normalizePersonSearchText } from '@/lib/person-search';
import { buildDeadlineCondition } from './case-deadline-query';
import { ACCEPTED_STATUSES, ANALYTICS_CONFIRMED_STATUSES, ANALYTICS_ESTIMATE_STATUSES, CLOSED_STATUSES, DEADLINE_TRACKED_STATUSES, type AttentionFilter } from '@/types/constants';

export interface CaseWhereParams {
  status?: string;
  isUndivided?: boolean;
  hideClosed?: boolean;
  fiscalYear?: number;
  fiscalYears?: string;
  search?: string;
  assigneeId?: number;
  internalReferrerId?: number;
  staffId?: number;
  referrerCompany?: string;
  unassigned?: boolean;
  noReferrer?: boolean;
  deadlineSoon?: boolean;
  deadlineOverdue?: boolean;
  attention?: AttentionFilter;
  department?: string;
  caseAddedFrom?: string;
  caseAddedTo?: string;
  caseCompletedFrom?: string;
  caseCompletedTo?: string;
  billedFrom?: string;
  billedTo?: string;
  paidFrom?: string;
  paidTo?: string;
}

function csvOrSingle(value: string): string | { in: string[] } {
  return value.includes(',') ? { in: value.split(',') } : value;
}

function appendAnd(where: Prisma.InheritanceCaseWhereInput, clause: Prisma.InheritanceCaseWhereInput) {
  const existingAnd = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
  where.AND = [...existingAnd, clause];
}

const SPACES = /[\s\u3000]+/g;
/** 空白の入る位置を1か所ずつ試すのはこの長さまで（法人名などの長い語では条件が増えすぎるため） */
const MAX_SPACED_LENGTH = 12;

/**
 * 氏名の検索語を、保存されている形の候補へ広げる。
 * 姓と名の間は全角空白で保存する決まりだが、古い行は半角や空白なしのこともあり、
 * 検索する側は空白を省くことも多い。空白を除いた語と、1か所に全角・半角の空白を入れた形で探す。
 */
export function buildNameSearchVariants(search: string): string[] {
  const trimmed = search.trim();
  const compact = trimmed.replace(SPACES, '');
  if (!compact) return [];
  const chars = Array.from(compact);
  const spaced = chars.length <= MAX_SPACED_LENGTH
    ? chars.slice(1).flatMap((_, index) => ['\u3000', ' '].map((space) =>
        chars.slice(0, index + 1).join('') + space + chars.slice(index + 1).join('')))
    : [];
  return [...new Set([
    trimmed, compact, trimmed.replace(SPACES, '\u3000'), trimmed.replace(SPACES, ' '), ...spaced,
  ])];
}

function deceasedNameConditions(search: string): Prisma.InheritanceCaseWhereInput[] {
  const kana = normalizePersonSearchText(search);
  return [
    ...buildNameSearchVariants(search).map((text) => ({ deceasedName: { contains: text, mode: 'insensitive' as const } })),
    { deceasedNameKana: { contains: search.trim(), mode: 'insensitive' } },
    ...(kana ? [{ deceasedNameKanaNormalized: { contains: kana } }] : []),
  ];
}

function heirPersonConditions(search: string): Prisma.HeirPersonWhereInput[] {
  const kana = normalizePersonSearchText(search);
  return [
    ...buildNameSearchVariants(search).map((text) => ({ name: { contains: text, mode: 'insensitive' as const } })),
    { nameKana: { contains: search.trim(), mode: 'insensitive' } },
    ...(kana ? [{ nameKanaNormalized: { contains: kana } }] : []),
  ];
}

function applySearch(where: Prisma.InheritanceCaseWhereInput, search: string) {
  if (!search.trim()) return;
  appendAnd(where, {
    OR: [
      ...deceasedNameConditions(search),
      { heirs: { some: { person: { OR: heirPersonConditions(search) } } } },
    ],
  });
}

/** 被相続人の氏名には当たらない案件で、検索語に当たる相続人。一覧で「なぜ出たか」を示すために使う */
export function buildHeirOnlyMatchCondition(search: string): Prisma.CaseHeirWhereInput | null {
  if (!search.trim()) return null;
  return {
    person: { OR: heirPersonConditions(search) },
    case: { NOT: { OR: deceasedNameConditions(search) } },
  };
}

function applyStaffFilters(where: Prisma.InheritanceCaseWhereInput, params: CaseWhereParams) {
  if (params.unassigned) {
    where.assigneeId = null;
    return;
  }
  if (params.staffId) {
    where.OR = [
      { assigneeId: params.staffId },
      { internalReferrerId: params.staffId },
    ];
    return;
  }
  if (params.assigneeId) {
    where.assigneeId = params.assigneeId;
  }
  if (params.internalReferrerId) {
    where.internalReferrerId = params.internalReferrerId;
  }
}

export function buildCaseWhereClause(params: CaseWhereParams): Prisma.InheritanceCaseWhereInput {
  const where: Prisma.InheritanceCaseWhereInput = {};

  if (params.status) {
    where.status = csvOrSingle(params.status);
  }
  if (params.isUndivided !== undefined) {
    where.isUndivided = params.isUndivided;
  }
  // 名前検索と明示的なステータス指定では、完了案件を含む指定条件を優先する。
  if (params.hideClosed && !params.search && !params.status) {
    appendAnd(where, { status: { notIn: [...CLOSED_STATUSES] } });
  }
  if (params.fiscalYear) {
    where.fiscalYear = params.fiscalYear;
  } else if (params.fiscalYears) {
    where.fiscalYear = { in: params.fiscalYears.split(',').map(Number) };
  }
  if (params.search) {
    applySearch(where, params.search);
  }

  applyStaffFilters(where, params);

  switch (params.attention) {
    case 'unbilled': appendAnd(where, { status: '申告済' }); break;
    case 'unpaid': appendAnd(where, { status: '請求済' }); break;
    case 'unassigned': appendAnd(where, { assigneeId: null, status: { notIn: [...CLOSED_STATUSES] } }); break;
    case 'planMissing':
    case 'planOverdue': appendAnd(where, { status: { in: [...DEADLINE_TRACKED_STATUSES] }, isUndivided: false }); break;
    case 'deadline30': appendAnd(where, buildDeadlineCondition('soon', undefined, 30)); break;
    case 'feeMissing': appendAnd(where, { status: { in: ACCEPTED_STATUSES.filter(status => status !== '入金済') }, OR: [{ feeAmount: null }, { feeAmount: { lte: 0 } }], AND: [{ OR: [{ estimateAmount: null }, { estimateAmount: { lte: 0 } }] }] }); break;
    // 経営分析が0円で数えている案件。見込は見積額、確定は確定報酬額を見る（isAmountMissing と同じ条件）
    case 'amountMissing': appendAnd(where, { OR: [
      { status: { in: [...ANALYTICS_ESTIMATE_STATUSES] }, OR: [{ estimateAmount: null }, { estimateAmount: { lte: 0 } }] },
      { status: { in: [...ANALYTICS_CONFIRMED_STATUSES] }, OR: [{ feeAmount: null }, { feeAmount: { lte: 0 } }] },
    ] }); break;
  }

  if (params.noReferrer) {
    where.referrerId = null;
    where.internalReferrerId = where.internalReferrerId ?? null;
  } else if (params.referrerCompany) {
    where.referrer = { company: { name: params.referrerCompany } };
  }
  if (params.department) {
    where.assignee = { department: { name: params.department } };
  }
  if (params.deadlineSoon) {
    appendAnd(where, buildDeadlineCondition('soon'));
  }
  if (params.deadlineOverdue) {
    appendAnd(where, buildDeadlineCondition('overdue'));
  }
  if (params.caseAddedFrom || params.caseAddedTo) {
    where.caseAddedDate = {
      ...(params.caseAddedFrom ? { gte: toDate(params.caseAddedFrom) } : {}),
      ...(params.caseAddedTo ? { lt: toDate(params.caseAddedTo) } : {}),
    };
  }
  if (params.caseCompletedFrom || params.caseCompletedTo) {
    where.caseCompletedDate = {
      ...(params.caseCompletedFrom ? { gte: toDate(params.caseCompletedFrom) } : {}),
      ...(params.caseCompletedTo ? { lt: toDate(params.caseCompletedTo) } : {}),
    };
  }
  if (params.billedFrom || params.billedTo) {
    where.billedDate = {
      ...(params.billedFrom ? { gte: toDate(params.billedFrom) } : {}),
      ...(params.billedTo ? { lt: toDate(params.billedTo) } : {}),
    };
  }
  if (params.paidFrom || params.paidTo) {
    where.paidDate = {
      ...(params.paidFrom ? { gte: toDate(params.paidFrom) } : {}),
      ...(params.paidTo ? { lt: toDate(params.paidTo) } : {}),
    };
  }

  return where;
}
