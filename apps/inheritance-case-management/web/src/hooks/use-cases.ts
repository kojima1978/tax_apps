"use client";

import { keepPreviousData, useQuery, useQueries } from "@tanstack/react-query";
import { getCaseKpis, getCaseList, type CasesQueryParams } from "@/lib/api/cases";

export const CASES_QUERY_KEY = ["cases"];
export const CASE_KPI_QUERY_KEY = ["case-kpis"];

export function useCases(params?: CasesQueryParams) {
  return useQuery({
    queryKey: [...CASES_QUERY_KEY, params],
    queryFn: () => getCaseList(params),
    // 並べ替え・絞り込みのたびに表を消さない（見出しのフォーカスと画面の位置が飛ぶため）
    placeholderData: keepPreviousData,
  });
}

/** 条件に合う件数だけ。params が null の間は問い合わせない */
export function useCaseCount(params: CasesQueryParams | null) {
  return useQuery({
    queryKey: [...CASES_QUERY_KEY, "count", params],
    queryFn: async () => (await getCaseList(params ?? undefined)).pagination.total,
    enabled: params !== null,
  });
}

export function useCaseCounts(params: CasesQueryParams[]) {
  return useQueries({
    queries: params.map(query => ({
      queryKey: [...CASES_QUERY_KEY, "count", query],
      queryFn: async () => (await getCaseList(query)).pagination.total,
    })),
  });
}

export function useCaseKpis(params?: CasesQueryParams) {
  return useQuery({
    queryKey: [...CASE_KPI_QUERY_KEY, params],
    queryFn: () => getCaseKpis(params),
  });
}
