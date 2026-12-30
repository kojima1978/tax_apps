import { apiClient } from './client';
import type { CaseListItem, InheritanceCase, PaginatedResponse, AuditLogEntry, DeletedCase } from '@/types/shared';
import type { CreateCaseInput, UpdateCaseInput, ListQueryInput } from '@/types/validation';
import type { SavedSchedule, ScheduleContent } from '@/lib/schedule-plan';
import type { KPIData } from '@/lib/kpi-utils';
import type { CaseDuplicateInput, CaseDuplicateResult } from '@/lib/case-duplicates';

export type CasesQueryParams = Partial<ListQueryInput>;

function buildCaseSearchParams(params?: CasesQueryParams): URLSearchParams {
  const searchParams = new URLSearchParams();

  if (params?.page) searchParams.set('page', String(params.page));
  if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));
  if (params?.status) searchParams.set('status', params.status);
  if (params?.isUndivided !== undefined) searchParams.set('isUndivided', String(params.isUndivided));
  if (params?.hideClosed) searchParams.set('hideClosed', 'true');
  if (params?.fiscalYear) searchParams.set('fiscalYear', String(params.fiscalYear));
  if (params?.fiscalYears) searchParams.set('fiscalYears', params.fiscalYears);
  if (params?.search) searchParams.set('search', params.search);
  if (params?.assigneeId) searchParams.set('assigneeId', String(params.assigneeId));
  if (params?.internalReferrerId) searchParams.set('internalReferrerId', String(params.internalReferrerId));
  if (params?.staffId) searchParams.set('staffId', String(params.staffId));
  if (params?.referrerCompany) searchParams.set('referrerCompany', params.referrerCompany);
  if (params?.unassigned) searchParams.set('unassigned', 'true');
  if (params?.noReferrer) searchParams.set('noReferrer', 'true');
  if (params?.deadlineSoon) searchParams.set('deadlineSoon', 'true');
  if (params?.deadlineOverdue) searchParams.set('deadlineOverdue', 'true');
  if (params?.attention) searchParams.set('attention', params.attention);
  if (params?.department) searchParams.set('department', params.department);
  if (params?.caseAddedFrom) searchParams.set('caseAddedFrom', params.caseAddedFrom);
  if (params?.caseAddedTo) searchParams.set('caseAddedTo', params.caseAddedTo);
  if (params?.caseCompletedFrom) searchParams.set('caseCompletedFrom', params.caseCompletedFrom);
  if (params?.caseCompletedTo) searchParams.set('caseCompletedTo', params.caseCompletedTo);
  if (params?.billedFrom) searchParams.set('billedFrom', params.billedFrom);
  if (params?.billedTo) searchParams.set('billedTo', params.billedTo);
  if (params?.paidFrom) searchParams.set('paidFrom', params.paidFrom);
  if (params?.paidTo) searchParams.set('paidTo', params.paidTo);
  if (params?.sortBy) searchParams.set('sortBy', params.sortBy);
  if (params?.sortOrder) searchParams.set('sortOrder', params.sortOrder);

  return searchParams;
}

export async function getCases(params?: CasesQueryParams): Promise<PaginatedResponse<InheritanceCase>> {
  const searchParams = buildCaseSearchParams(params);

  const queryString = searchParams.toString();
  const url = queryString ? `/cases?${queryString}` : '/cases';

  return apiClient<PaginatedResponse<InheritanceCase>>(url);
}

export async function getCaseList(params?: CasesQueryParams): Promise<PaginatedResponse<CaseListItem>> {
  const searchParams = buildCaseSearchParams(params);
  searchParams.set('view', 'list');
  return apiClient<PaginatedResponse<CaseListItem>>(`/cases?${searchParams.toString()}`);
}

export async function getCaseKpis(params?: CasesQueryParams): Promise<KPIData> {
  const searchParams = buildCaseSearchParams(params);
  const queryString = searchParams.toString();
  return apiClient<KPIData>(queryString ? `/cases/kpi?${queryString}` : '/cases/kpi');
}

// Compact read model for all years; full records remain available for CSV export.
export async function getAnalyticsCases(): Promise<InheritanceCase[]> {
  return apiClient<InheritanceCase[]>('/cases/analytics');
}

export async function getCaseDuplicates(input: CaseDuplicateInput, signal?: AbortSignal): Promise<CaseDuplicateResult> {
  const params = new URLSearchParams({ deceasedName: input.deceasedName });
  if (input.deceasedNameKana) params.set('deceasedNameKana', input.deceasedNameKana);
  if (input.dateOfDeath) params.set('dateOfDeath', input.dateOfDeath);
  return apiClient<CaseDuplicateResult>(`/cases/duplicates?${params}`, { signal, cache: 'no-store' });
}

export async function getCase(id: number): Promise<InheritanceCase | null> {
  try {
    return await apiClient<InheritanceCase>(`/cases/${id}/`);
  } catch (error) {
    if (error instanceof Error && 'status' in error && (error as { status: number }).status === 404) {
      return null;
    }
    throw error;
  }
}

export async function createCase(data: CreateCaseInput): Promise<InheritanceCase> {
  return apiClient<InheritanceCase>('/cases/', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCase(id: number, data: UpdateCaseInput, updatedAt?: string): Promise<InheritanceCase> {
  return apiClient<InheritanceCase>(`/cases/${id}/`, {
    method: 'PUT',
    body: JSON.stringify({ ...data, ...(updatedAt && { updatedAt }) }),
  });
}

export async function deleteCase(id: number): Promise<void> {
  await apiClient<void>(`/cases/${id}/`, { method: 'DELETE' });
}

export async function bulkDeleteCases(ids: number[]): Promise<{ deleted: number }> {
  return apiClient<{ deleted: number }>('/cases/bulk-delete', {
    method: 'DELETE',
    body: JSON.stringify({ ids }),
  });
}

export interface BulkUpsertPayload {
  mode: 'create' | 'update';
  id?: number;
  data: CreateCaseInput;
}

export interface BulkUpsertResponse {
  created: number;
  updated: number;
  failed: number;
  results: { index: number; success: boolean; error?: string }[];
}

export async function bulkUpsertCases(items: BulkUpsertPayload[]): Promise<BulkUpsertResponse> {
  return apiClient<BulkUpsertResponse>('/cases/bulk-upsert', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

// Fetch all cases (for analytics and export)
// Optional filters allow exporting only filtered results
export async function getAllCases(
  filters?: Omit<CasesQueryParams, 'page' | 'pageSize'>
): Promise<InheritanceCase[]> {
  const allCases: InheritanceCase[] = [];
  let page = 1;
  const pageSize = 100;

  while (true) {
    const response = await getCases({ ...filters, page, pageSize });
    allCases.push(...response.data);

    if (page >= response.pagination.totalPages) {
      break;
    }
    page++;
  }

  return allCases;
}

/** 案件に保存した工程表。まだ保存していなければ null */
export async function getCaseSchedule(caseId: number): Promise<SavedSchedule | null> {
  return apiClient<SavedSchedule | null>(`/cases/${caseId}/schedule`, { cache: 'no-store' });
}

export async function saveCaseSchedule(caseId: number, content: ScheduleContent, updatedAt: string | null): Promise<SavedSchedule> {
  return apiClient<SavedSchedule>(`/cases/${caseId}/schedule`, {
    method: 'PUT',
    body: JSON.stringify({ ...content, updatedAt }),
  });
}

export async function getCaseAuditLogs(caseId: number): Promise<AuditLogEntry[]> {
  return apiClient<AuditLogEntry[]>(`/audit-logs/${caseId}/`);
}

export async function getDeletedCases(): Promise<DeletedCase[]> {
  return apiClient<DeletedCase[]>('/audit-logs/deleted', { cache: 'no-store' });
}

export async function getDeletedCaseLogs(logId: number): Promise<AuditLogEntry[]> {
  return apiClient<AuditLogEntry[]>(`/audit-logs/deleted/${logId}`);
}

/** 削除した案件を元に戻す。戻した案件の番号を返す */
export async function restoreDeletedCase(logId: number): Promise<{ id: number }> {
  return apiClient<{ id: number }>(`/audit-logs/deleted/${logId}/restore`, { method: 'POST' });
}

/** 削除した案件の控えと変更履歴を完全に消す（元に戻せない） */
export async function purgeDeletedCase(logId: number): Promise<void> {
  await apiClient<{ success: boolean }>(`/audit-logs/deleted/${logId}`, { method: 'DELETE' });
}
