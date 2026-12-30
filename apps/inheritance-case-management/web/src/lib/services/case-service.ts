import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { normalizeNameKanaForStorage, normalizePersonNameForStorage, normalizePersonSearchText } from '@/lib/person-search';
import {
  CASE_INCLUDE,
  toAdministrativeFeeCreateData,
  CASE_LIST_SELECT,
  serializeCase,
  toDate,
  toDateStr,
  toExpenseCreateData,
  toHeirCreateData,
  toProgressCreateData,
  toRelatedPartyCreateData,
  toSpecialAdditionCreateData,
  withNumberAmounts,
} from '@/lib/prisma-includes';
import type { CaseListItem, CaseStatus } from '@/types/shared';
import { resolveNextPlan, isTimingPast } from '@/lib/next-plan';
import type { ScheduleStep } from '@/lib/schedule-plan';
import { CASE_STATUS_OPTIONS, MILESTONE_DATES, isMilestoneTriggered } from '@/types/constants';
import { diffScalar, writeAuditLog } from './audit-service';
import { todayDate } from './case-date-utils';
import { resolveHeirs, resolveRelatedParties } from './case-person-resolvers';
import { buildHeirOnlyMatchCondition, buildCaseWhereClause, type CaseWhereParams } from './case-query';
import { compareCases, type CaseSortKey, type CaseSortOrder } from '@/lib/case-sort';

export { buildCaseWhereClause } from './case-query';

type CaseListRecord = Prisma.InheritanceCaseGetPayload<{ select: typeof CASE_LIST_SELECT }>;

async function getFilteredAmountTotals(where: Prisma.InheritanceCaseWhereInput) {
  const [confirmedResult, estimateResult] = await Promise.all([
    prisma.inheritanceCase.aggregate({ where: { AND: [where, { feeAmount: { gt: 0 } }] }, _sum: { feeAmount: true } }),
    prisma.inheritanceCase.aggregate({ where: { AND: [where, { OR: [{ feeAmount: null }, { feeAmount: { lte: 0 } }] }] }, _sum: { estimateAmount: true } }),
  ]);
  const confirmed = confirmedResult._sum.feeAmount ?? 0;
  const estimate = estimateResult._sum.estimateAmount ?? 0;
  return { confirmed, estimate, total: confirmed + estimate };
}

function getRecordNextPlan(caseItem: Pick<CaseListRecord, "progress" | "schedule">) {
  return resolveNextPlan(
    caseItem.progress.map(({ stepId, name, date }) => ({ id: stepId, name, date: toDateStr(date) })),
    caseItem.schedule && { startMonth: caseItem.schedule.startMonth, steps: caseItem.schedule.steps as unknown as ScheduleStep[] },
  );
}

/** Resolve schedule-based filters before pagination and aggregation. */
export async function resolveCaseWhereClause(params: CaseWhereParams): Promise<Prisma.InheritanceCaseWhereInput> {
  const where = buildCaseWhereClause(params);
  if (params.attention !== 'planMissing' && params.attention !== 'planOverdue') return where;
  const records = await prisma.inheritanceCase.findMany({
    where,
    select: { id: true, progress: CASE_LIST_SELECT.progress, schedule: CASE_LIST_SELECT.schedule },
  });
  const today = todayDate().toISOString().slice(0, 10);
  const ids = records.filter(item => {
    const plan = getRecordNextPlan(item);
    return params.attention === 'planMissing' ? !plan?.timing : Boolean(plan && isTimingPast(plan.timing, today));
  }).map(item => item.id);
  return { AND: [where, { id: { in: ids } }] };
}

function serializeCaseListItem(caseItem: CaseListRecord): CaseListItem {
  return {
    id: caseItem.id,
    deceasedName: caseItem.deceasedName,
    deceasedNameKana: caseItem.deceasedNameKana,
    dateOfDeath: toDateStr(caseItem.dateOfDeath) ?? '',
    status: caseItem.status as CaseStatus,
    isUndivided: caseItem.isUndivided,
    feeAmount: caseItem.feeAmount ?? 0,
    estimateAmount: caseItem.estimateAmount ?? 0,
    fiscalYear: caseItem.fiscalYear,
    summary: caseItem.summary ?? undefined,
    hasMemo: Boolean(caseItem.memo),
    caseAddedDate: toDateStr(caseItem.caseAddedDate),
    caseCompletedDate: toDateStr(caseItem.caseCompletedDate),
    billedDate: toDateStr(caseItem.billedDate),
    paidDate: toDateStr(caseItem.paidDate),
    assignee: caseItem.assignee,
    internalReferrer: caseItem.internalReferrer,
    nextPlan: getRecordNextPlan(caseItem),
  };
}

type CreateCaseData = {
  deceasedName: string;
  deceasedNameKana?: string;
  dateOfDeath: string;
  fiscalYear: number;
  status?: string;
  isUndivided?: boolean;
  taxAmount?: number;
  feeAmount?: number;
  estimateAmount?: number;
  propertyValue?: number;
  referralFeeRate?: number | null;
  referralFeeAmount?: number | null;
  estimateReferralFeeAmount?: number | null;
  isReferralFeeManual?: boolean;
  isEstimateReferralFeeManual?: boolean;
  landRosenkaCount?: number;
  landBairitsuCount?: number;
  unlistedStockCount?: number;
  feeCalculationHeirCount?: number;
  discountAmount?: number;
  administrativeDiscountEnabled?: boolean;
  administrativeDiscountAmount?: number | null;
  feeCalcSnapshot?: Prisma.InputJsonValue | null;
  summary?: string | null;
  memo?: string | null;
  caseAddedDate?: string | null;
  caseCompletedDate?: string | null;
  billedDate?: string | null;
  paidDate?: string | null;
  assigneeId?: number | null;
  internalReferrerId?: number | null;
  referrerId?: number | null;
  heirs?: unknown[];
  relatedParties?: unknown[];
  progress?: { id: string; name: string; date: string | null; memo?: string; isDynamic?: boolean }[];
  expenses?: { date: string; description: string; amount: number; memo?: string | null; payerCompany?: string | null }[];
  specialAdditions?: { description: string; amount: number }[];
  administrativeFees?: { feeItemId?: number | null; category?: string; name: string; quantity: number; unitPrice: number; memo?: string | null }[];
};

const CASE_SCALAR_FIELDS = [
  'deceasedName',
  'deceasedNameKana',
  'dateOfDeath',
  'fiscalYear',
  'status',
  'isUndivided',
  'taxAmount',
  'feeAmount',
  'estimateAmount',
  'propertyValue',
  'referralFeeRate',
  'referralFeeAmount',
  'estimateReferralFeeAmount',
  'isReferralFeeManual',
  'isEstimateReferralFeeManual',
  'summary',
  'memo',
  'landRosenkaCount',
  'landBairitsuCount',
  'unlistedStockCount',
  'feeCalculationHeirCount',
  'discountAmount',
  'administrativeDiscountEnabled',
  'administrativeDiscountAmount',
  'feeCalcSnapshot',
  'caseAddedDate',
  'caseCompletedDate',
  'billedDate',
  'paidDate',
] as const;

const CASE_DATE_FIELDS = new Set<string>(['dateOfDeath', 'caseAddedDate', 'caseCompletedDate', 'billedDate', 'paidDate']);

function applyScalarUpdates(updateData: Record<string, unknown>, data: Record<string, unknown>) {
  for (const field of CASE_SCALAR_FIELDS) {
    if (!(field in data)) continue;
    if (CASE_DATE_FIELDS.has(field)) {
      const value = data[field];
      updateData[field] = value ? toDate(value as string) : null;
    } else {
      updateData[field] = data[field];
    }
  }
}

function normalizeDeceasedNameKana(updateData: Record<string, unknown>, value: unknown) {
  const normalized = normalizeNameKanaForStorage((value as string) ?? '');
  updateData.deceasedNameKana = normalized;
  updateData.deceasedNameKanaNormalized = normalizePersonSearchText(normalized);
}

function calculateReferralFeeAmount(baseAmount: number | null | undefined, rate: number | null | undefined): number {
  return Math.floor((baseAmount ?? 0) * ((rate ?? 0) / 100));
}

function resolveReferralFeeState(
  data: CreateCaseData | Record<string, unknown>,
  before?: Record<string, unknown>,
) {
  const rate = (
    'referralFeeRate' in data ? data.referralFeeRate : before?.referralFeeRate ?? null
  ) as number | null;
  const feeAmount = (data.feeAmount ?? before?.feeAmount ?? 0) as number;
  const estimateAmount = (data.estimateAmount ?? before?.estimateAmount ?? 0) as number;
  const calculatedFee = calculateReferralFeeAmount(feeAmount, rate);
  const calculatedEstimate = calculateReferralFeeAmount(estimateAmount, rate);
  const suppliedFee = (data.referralFeeAmount ?? before?.referralFeeAmount ?? 0) as number;
  const suppliedEstimate = (data.estimateReferralFeeAmount ?? before?.estimateReferralFeeAmount ?? 0) as number;
  const feeAmountWasSupplied = 'referralFeeAmount' in data;
  const estimateAmountWasSupplied = 'estimateReferralFeeAmount' in data;
  const isReferralFeeManual = data.isReferralFeeManual !== undefined
    ? Boolean(data.isReferralFeeManual)
    : before?.isReferralFeeManual !== undefined
      ? Boolean(before.isReferralFeeManual)
      : feeAmountWasSupplied && suppliedFee !== calculatedFee;
  const isEstimateReferralFeeManual = data.isEstimateReferralFeeManual !== undefined
    ? Boolean(data.isEstimateReferralFeeManual)
    : before?.isEstimateReferralFeeManual !== undefined
      ? Boolean(before.isEstimateReferralFeeManual)
      : estimateAmountWasSupplied && suppliedEstimate !== calculatedEstimate;

  return {
    referralFeeAmount: isReferralFeeManual ? suppliedFee : calculatedFee,
    estimateReferralFeeAmount: isEstimateReferralFeeManual ? suppliedEstimate : calculatedEstimate,
    isReferralFeeManual,
    isEstimateReferralFeeManual,
  };
}

function normalizeMilestoneDateUpdates(
  updateData: Record<string, unknown>,
  status: string,
  before?: Record<string, unknown>,
) {
  for (const { field } of MILESTONE_DATES) {
    if (!isMilestoneTriggered(field, status)) {
      updateData[field] = null;
      continue;
    }
    if (!updateData[field]) {
      updateData[field] = before?.[field] || todayDate();
    }
  }
}

/** 見出しで選んだ並びで、そのページに出す案件の id。並べる項目だけ全件読み、中身はページ分だけ読む */
async function getSortedPageIds(
  where: Prisma.InheritanceCaseWhereInput,
  sortBy: CaseSortKey,
  sortOrder: CaseSortOrder,
  skip: number,
  take: number,
): Promise<number[]> {
  const rows = await prisma.inheritanceCase.findMany({
    where,
    select: {
      id: true,
      deceasedName: true,
      deceasedNameKana: true,
      dateOfDeath: true,
      status: true,
      feeAmount: true,
      estimateAmount: true,
      assignee: { select: { name: true, nameKana: true } },
    },
  });
  return rows.toSorted(compareCases(sortBy, sortOrder)).slice(skip, skip + take).map((row) => row.id);
}

/** 被相続人の氏名には当たらず、相続人の氏名で当たった案件の、その相続人の名前 */
async function getMatchedHeirNames(caseIds: number[], search: string | undefined): Promise<Map<number, string[]>> {
  const names = new Map<number, string[]>();
  const condition = search ? buildHeirOnlyMatchCondition(search) : null;
  if (!condition || caseIds.length === 0) return names;
  const heirs = await prisma.caseHeir.findMany({
    where: { AND: [{ caseId: { in: caseIds } }, condition] },
    select: { caseId: true, person: { select: { name: true } } },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
  for (const heir of heirs) names.set(heir.caseId, [...(names.get(heir.caseId) ?? []), heir.person.name]);
  return names;
}

export async function listCases(params: {
  where: Prisma.InheritanceCaseWhereInput;
  page: number;
  pageSize: number;
  sortBy?: CaseSortKey;
  sortOrder: CaseSortOrder;
  view?: 'list';
  search?: string;
}) {
  const { where, page, pageSize, sortBy, sortOrder, view, search } = params;
  const skip = (page - 1) * pageSize;

  const sortedIds = sortBy ? await getSortedPageIds(where, sortBy, sortOrder, skip, pageSize) : null;
  const pageQuery: Pick<Prisma.InheritanceCaseFindManyArgs, 'where' | 'orderBy' | 'skip' | 'take'> = sortedIds
    ? { where: { id: { in: sortedIds } } }
    : {
        where,
        orderBy: [{ fiscalYear: 'desc' }, { dateOfDeath: 'asc' }, { id: 'asc' }],
        skip,
        take: pageSize,
      };
  const inPageOrder = <T extends { id: number }>(rows: T[]): T[] => {
    if (!sortedIds) return rows;
    const byId = new Map(rows.map((row) => [row.id, row]));
    return sortedIds.flatMap((id) => byId.get(id) ?? []);
  };

  const total = await prisma.inheritanceCase.count({ where });
  const pagination = { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };

  if (view === 'list') {
    const [records, amountTotals] = await Promise.all([
      prisma.inheritanceCase.findMany({ ...pageQuery, select: CASE_LIST_SELECT }),
      getFilteredAmountTotals(where),
    ]);
    const cases = inPageOrder(records);
    const matchedHeirNames = await getMatchedHeirNames(cases.map((item) => item.id), search);
    return {
      amountTotals,
      data: cases.map((item) => ({ ...serializeCaseListItem(item), matchedHeirNames: matchedHeirNames.get(item.id) })),
      pagination,
    };
  }

  const cases = await prisma.inheritanceCase.findMany({ ...pageQuery, include: CASE_INCLUDE });
  return { data: inPageOrder(cases).map(serializeCase), pagination };
}

export async function getCase(id: number) {
  const caseItem = await prisma.inheritanceCase.findUnique({
    where: { id },
    include: CASE_INCLUDE,
  });
  return caseItem ? serializeCase(caseItem) : null;
}

export async function createCase(data: CreateCaseData, changedBy: string | null) {
  const newCase = await prisma.$transaction(async (tx) => {
    const resolvedHeirs = await resolveHeirs(tx, data.heirs ?? []);
    const resolvedRelatedParties = resolveRelatedParties(data.relatedParties ?? []);
    const deceasedNameKana = normalizeNameKanaForStorage(data.deceasedNameKana ?? '');
    const deceasedNameKanaNormalized = normalizePersonSearchText(deceasedNameKana);
    const status = data.status ?? CASE_STATUS_OPTIONS[0];
    const referralFeeState = resolveReferralFeeState(data);
    const milestoneDates: Record<string, unknown> = {
      caseAddedDate: data.caseAddedDate ? toDate(data.caseAddedDate) : null,
      caseCompletedDate: data.caseCompletedDate ? toDate(data.caseCompletedDate) : null,
      billedDate: data.billedDate ? toDate(data.billedDate) : null,
      paidDate: data.paidDate ? toDate(data.paidDate) : null,
    };
    normalizeMilestoneDateUpdates(milestoneDates, status);

    const created = await tx.inheritanceCase.create({
      data: {
        deceasedName: normalizePersonNameForStorage(data.deceasedName ?? ''),
        deceasedNameKana,
        deceasedNameKanaNormalized,
        dateOfDeath: toDate(data.dateOfDeath),
        fiscalYear: data.fiscalYear,
        status,
        isUndivided: data.isUndivided ?? false,
        taxAmount: data.taxAmount ?? 0,
        feeAmount: data.feeAmount ?? 0,
        estimateAmount: data.estimateAmount ?? 0,
        propertyValue: data.propertyValue ?? 0,
        referralFeeRate: data.referralFeeRate,
        ...referralFeeState,
        landRosenkaCount: data.landRosenkaCount ?? 0,
        landBairitsuCount: data.landBairitsuCount ?? 0,
        unlistedStockCount: data.unlistedStockCount ?? 0,
        feeCalculationHeirCount: data.feeCalculationHeirCount ?? 0,
        discountAmount: data.discountAmount ?? 0,
        administrativeDiscountEnabled: data.administrativeDiscountEnabled ?? false,
        administrativeDiscountAmount: data.administrativeDiscountAmount ?? null,
        feeCalcSnapshot: data.feeCalcSnapshot ?? undefined,
        summary: data.summary || null,
        memo: data.memo || null,
        ...milestoneDates,
        assigneeId: data.assigneeId || null,
        internalReferrerId: data.internalReferrerId || null,
        referrerId: data.referrerId || null,
        heirs: { create: toHeirCreateData(resolvedHeirs) },
        relatedParties: { create: toRelatedPartyCreateData(resolvedRelatedParties) },
        progress: { create: toProgressCreateData(data.progress ?? []) },
        expenses: { create: toExpenseCreateData(data.expenses ?? []) },
        specialAdditions: { create: toSpecialAdditionCreateData(data.specialAdditions ?? []) },
        administrativeFees: { create: toAdministrativeFeeCreateData(data.administrativeFees ?? []) },
      },
      include: CASE_INCLUDE,
    });
    await writeAuditLog(tx, 'InheritanceCase', created.id, 'CREATE', changedBy);
    return created;
  });

  return serializeCase(newCase);
}

export type OptimisticLockError = { code: 'NOT_FOUND' | 'CONFLICT' };

export async function updateCase(id: number, data: Record<string, unknown>, changedBy: string | null): Promise<ReturnType<typeof serializeCase>> {
  const updated = await prisma.$transaction(async (tx) => {
    // 案件の行を押さえてから版を比べる。押さえないと、同時に来た保存が両方とも
    // 古い版を読んで比較を通り、後の保存が先の保存を黙って消す
    await tx.$queryRaw`SELECT "id" FROM "InheritanceCase" WHERE "id" = ${id} FOR UPDATE`;
    // 変更履歴で子レコードの件数差分を取るため、関連も込みで取得する
    const row = await tx.inheritanceCase.findUnique({ where: { id }, include: CASE_INCLUDE });
    const before = row && withNumberAmounts(row);
    if (!before) {
      throw { _optimisticLock: true, code: 'NOT_FOUND' } as { _optimisticLock: true } & OptimisticLockError;
    }

    if (data.updatedAt && before.updatedAt.toISOString() !== data.updatedAt) {
      throw { _optimisticLock: true, code: 'CONFLICT' } as { _optimisticLock: true } & OptimisticLockError;
    }

    const updateData: Record<string, unknown> = {};
    applyScalarUpdates(updateData, data);

    if ('deceasedName' in data) updateData.deceasedName = normalizePersonNameForStorage(String(data.deceasedName ?? ''));

    if ('deceasedNameKana' in data) {
      normalizeDeceasedNameKana(updateData, data.deceasedNameKana);
    }

    const newStatus = ('status' in data ? data.status : before.status) as string;
    const beforeRec = before as unknown as Record<string, unknown>;

    Object.assign(updateData, resolveReferralFeeState(data, beforeRec));
    normalizeMilestoneDateUpdates(updateData, newStatus, beforeRec);

    if ('assigneeId' in data) updateData.assigneeId = data.assigneeId || null;
    if ('internalReferrerId' in data) updateData.internalReferrerId = data.internalReferrerId || null;
    if ('referrerId' in data) updateData.referrerId = data.referrerId || null;

    if (data.heirs !== undefined) {
      const resolvedHeirs = await resolveHeirs(tx, data.heirs as unknown[]);
      updateData.heirs = {
        deleteMany: {},
        create: toHeirCreateData(resolvedHeirs),
      };
    }
    if (data.relatedParties !== undefined) {
      const resolvedRelatedParties = resolveRelatedParties(data.relatedParties as unknown[]);
      updateData.relatedParties = {
        deleteMany: {},
        create: toRelatedPartyCreateData(resolvedRelatedParties),
      };
    }
    if (data.progress !== undefined) {
      updateData.progress = {
        deleteMany: {},
        create: toProgressCreateData(data.progress as Parameters<typeof toProgressCreateData>[0]),
      };
    }
    if (data.expenses !== undefined) {
      updateData.expenses = {
        deleteMany: {},
        create: toExpenseCreateData(data.expenses as Parameters<typeof toExpenseCreateData>[0]),
      };
    }
    if (data.specialAdditions !== undefined) {
      updateData.specialAdditions = {
        deleteMany: {},
        create: toSpecialAdditionCreateData(data.specialAdditions as Parameters<typeof toSpecialAdditionCreateData>[0]),
      };
    }

    if (data.administrativeFees !== undefined) {
      updateData.administrativeFees = {
        deleteMany: {},
        create: toAdministrativeFeeCreateData(data.administrativeFees as Parameters<typeof toAdministrativeFeeCreateData>[0]),
      };
    }

    const result = withNumberAmounts(await tx.inheritanceCase.update({
      where: { id },
      data: updateData,
      include: CASE_INCLUDE,
    }));

    const changes = diffScalar(before as unknown as Record<string, unknown>, result as unknown as Record<string, unknown>);
    if (changes.length > 0) {
      await writeAuditLog(tx, 'InheritanceCase', id, 'UPDATE', changedBy, changes);
    }

    return result;
  });

  return serializeCase(updated);
}

export interface BulkUpsertItem {
  mode: 'create' | 'update';
  id?: number;
  data: Parameters<typeof createCase>[0];
}

export interface BulkUpsertResult {
  created: number;
  updated: number;
  failed: number;
  results: { index: number; success: boolean; error?: string }[];
}

export async function bulkUpsertCases(items: BulkUpsertItem[], changedBy: string | null): Promise<BulkUpsertResult> {
  let created = 0;
  let updated = 0;
  let failed = 0;
  const results: BulkUpsertResult['results'] = [];

  const BATCH_SIZE = 20;
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    const batch = items.slice(start, start + BATCH_SIZE);
    await Promise.all(
      batch.map(async (item, batchIdx) => {
        const index = start + batchIdx;
        try {
          if (item.mode === 'update' && item.id) {
            await updateCase(item.id, item.data as Record<string, unknown>, changedBy);
            updated++;
          } else {
            await createCase(item.data, changedBy);
            created++;
          }
          results.push({ index, success: true });
        } catch (e) {
          failed++;
          results.push({ index, success: false, error: e instanceof Error ? e.message : '不明なエラー' });
        }
      })
    );
  }

  return { created, updated, failed, results };
}

/** 削除の履歴。案件が消えたあとも、誰の案件だったかを氏名で追えるようにする */
const deletedCaseChanges = (deceasedName: string) => [{ field: 'deceasedName', old: deceasedName, new: null }];

export async function deleteCase(id: number, changedBy: string | null) {
  await prisma.$transaction(async (tx) => {
    const before = await tx.inheritanceCase.findUnique({ where: { id }, select: { deceasedName: true } });
    await tx.inheritanceCase.delete({ where: { id } });
    await writeAuditLog(
      tx,
      'InheritanceCase',
      id,
      'DELETE',
      changedBy,
      before ? deletedCaseChanges(before.deceasedName) : undefined
    );
  });
}

/** まとめて削除する。1件ずつの削除と同じ履歴を案件ごとに残す。子の行は外部キーの Cascade で消える */
export async function bulkDeleteCases(ids: number[], changedBy: string | null): Promise<number> {
  if (ids.length === 0) return 0;
  return prisma.$transaction(async (tx) => {
    // 行を押さえて、同時に消された案件の履歴が二重に残らないようにする
    const targets = await tx.$queryRaw<{ id: number; deceasedName: string }[]>`
      SELECT "id", "deceasedName" FROM "InheritanceCase" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
    if (targets.length === 0) return 0;

    await tx.inheritanceCase.deleteMany({ where: { id: { in: targets.map(({ id }) => id) } } });
    await tx.auditLog.createMany({
      data: targets.map(({ id, deceasedName }) => ({
        entity: 'InheritanceCase', entityId: id, action: 'DELETE', changedBy, changes: deletedCaseChanges(deceasedName),
      })),
    });
    return targets.length;
  });
}

export function isOptimisticLockError(e: unknown): e is { _optimisticLock: true } & OptimisticLockError {
  return e != null && typeof e === 'object' && '_optimisticLock' in e;
}
