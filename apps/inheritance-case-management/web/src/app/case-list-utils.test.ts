import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CasesQueryParams } from '@/lib/api/cases';
import type { CaseListItem } from '@/types/shared';
import {
  CASE_LIST_PAGE_SIZE,
  COMPLETED_STATUS_CSV,
  ONGOING_STATUS,
  applyKpiCardFilter,
  calculateCaseListAmountTotals,
  getActiveKpiFilter,
  getAllYearsParams,
  getCaseListFilterDescription,
  getCaseListFilters,
  getCaseListKpiFilters,
  getEmptyListNotice,
  getHasCaseFilters,
  getThisMonthRange,
  parseCaseListFilterValue,
  parseCaseListUrlParams,
  toCaseListUrlSearch,
} from './case-list-utils';

const parse = (search: string) => parseCaseListUrlParams(new URLSearchParams(search));

// 「当月の範囲」を含むので時刻を固定する。
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-04T09:00:00+09:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('URL から絞り込み条件を読む', () => {
  it('何も付いていなければ全年度・終了案件は除外・1ページ目', () => {
    expect(parse('')).toEqual({
      page: 1,
      pageSize: CASE_LIST_PAGE_SIZE,
      hideClosed: true,
    });
  });

  it('他の絞り込みがあっても年度を勝手に足さない', () => {
    const params = parse('search=山田');
    expect(params.search).toBe('山田');
    expect(params.fiscalYear).toBeUndefined();
  });

  it('年度は単年指定が複数年指定より優先する', () => {
    expect(parse('fiscalYear=2024&fiscalYears=2024,2025').fiscalYear).toBe(2024);
    expect(parse('fiscalYear=2024&fiscalYears=2024,2025').fiscalYears).toBeUndefined();
    expect(parse('fiscalYears=2024,2025').fiscalYears).toBe('2024,2025');
  });

  it('終了案件の扱いは URL の指定が最優先、次がステータスの有無', () => {
    expect(parse('hideClosed=false').hideClosed).toBe(false);
    expect(parse('hideClosed=true').hideClosed).toBe(true);
    // ステータスを明示したときは、そのステータスの案件を隠さない
    expect(parse('status=入金済').hideClosed).toBeUndefined();
  });

  it('真偽値の絞り込みは "true" のときだけ立てる', () => {
    expect(parse('unassigned=true&noReferrer=1&deadlineSoon=false')).toMatchObject({ unassigned: true });
    expect(parse('unassigned=true&noReferrer=1&deadlineSoon=false').noReferrer).toBeUndefined();
    expect(parse('unassigned=true&noReferrer=1&deadlineSoon=false').deadlineSoon).toBeUndefined();
  });

  it('並び替えは想定した値だけ受け付ける', () => {
    expect(parse('sortBy=bestAmount&sortOrder=asc')).toMatchObject({ sortBy: 'bestAmount', sortOrder: 'asc' });
    for (const key of ['deceasedName', 'dateOfDeath', 'status', 'assignee']) {
      expect(parse(`sortBy=${key}&sortOrder=desc`)).toMatchObject({ sortBy: key, sortOrder: 'desc' });
    }
    expect(parse('sortBy=deceasedName&sortOrder=up').sortOrder).toBe('asc');
    expect(parse('sortBy=memo&sortOrder=desc').sortBy).toBeUndefined();
    expect(parse('sortBy=memo&sortOrder=desc').sortOrder).toBeUndefined();
  });
});

describe('URL へ書き戻す', () => {
  it('経営分析から開く「金額未入力」を保ち、知らない条件は捨てる', () => {
    const params = parse('fiscalYear=2026&status=受託&hideClosed=false&attention=amountMissing');
    expect(params.attention).toBe('amountMissing');
    expect(new URLSearchParams(toCaseListUrlSearch(params)).get('attention')).toBe('amountMissing');
    expect(parse('attention=unknown').attention).toBeUndefined();
  });

  it('標準の表示は何も書かず、読み直しても全年度のまま', () => {
    const search = toCaseListUrlSearch({ page: 1, pageSize: CASE_LIST_PAGE_SIZE, hideClosed: true });
    expect(search).toBe('');
    expect(parse(search).fiscalYear).toBeUndefined();
    // 以前の URL や経営分析のリンクに付いている「全年度」も読める
    expect(parse('fiscalYear=all').fiscalYear).toBeUndefined();
  });

  it('既定から外れたものだけ書く', () => {
    const search = toCaseListUrlSearch({ page: 3, hideClosed: false, unassigned: true, assigneeId: 5 });
    const sp = new URLSearchParams(search);
    expect(sp.get('page')).toBe('3');
    expect(sp.get('hideClosed')).toBe('false');
    expect(sp.get('unassigned')).toBe('true');
    expect(sp.get('assigneeId')).toBe('5');
  });

  it('書いて読み直すと同じ条件に戻る', () => {
    const params: CasesQueryParams = {
      page: 2,
      pageSize: CASE_LIST_PAGE_SIZE,
      fiscalYears: '2024,2025',
      search: '山田',
      department: '資産税部',
      assigneeId: 3,
      internalReferrerId: 4,
      staffId: 5,
      referrerCompany: 'あおぞら銀行',
      unassigned: true,
      noReferrer: true,
      billedFrom: '2026-01-01',
      paidTo: '2026-12-31',
      hideClosed: false,
      sortBy: 'bestAmount',
      sortOrder: 'desc',
    };
    expect(parse(toCaseListUrlSearch(params))).toEqual(params);
  });
});

describe('絞り込み値の読み取り', () => {
  it('種類ごとに型を揃える', () => {
    expect(parseCaseListFilterValue('hideClosed', 'false')).toBe(false);
    expect(parseCaseListFilterValue('unassigned', 'true')).toBe(true);
    expect(parseCaseListFilterValue('unassigned', 'false')).toBeUndefined();
    expect(parseCaseListFilterValue('assigneeId', '7')).toBe(7);
    expect(parseCaseListFilterValue('assigneeId', '')).toBeUndefined();
    expect(parseCaseListFilterValue('search', '山田')).toBe('山田');
    expect(parseCaseListFilterValue('search', '')).toBeUndefined();
  });
});

describe('いま効いている絞り込み', () => {
  const params: CasesQueryParams = {
    page: 2,
    pageSize: CASE_LIST_PAGE_SIZE,
    sortBy: 'bestAmount',
    search: '山田',
    assigneeId: 3,
    hideClosed: true,
  };

  it('ページ番号や並び順は絞り込みに数えない', () => {
    expect(getCaseListFilters(params)).toEqual({ search: '山田', assigneeId: 3 });
    expect(getHasCaseFilters({ page: 1, pageSize: CASE_LIST_PAGE_SIZE })).toBe(false);
    expect(getHasCaseFilters(params)).toBe(true);
  });

  it('KPIの集計にはカード由来の条件を渡さない（カード同士の数値を独立させる）', () => {
    const { from, to } = getThisMonthRange();
    const withCard: CasesQueryParams = {
      ...params,
      status: ONGOING_STATUS,
      deadlineSoon: true,
      caseAddedFrom: from,
      caseAddedTo: to,
    };
    expect(getCaseListKpiFilters(withCard)).toEqual({ search: '山田', assigneeId: 3 });
  });

  it('手で選んだステータスは KPI にも効かせる', () => {
    expect(getCaseListKpiFilters({ ...params, status: '手続中' })).toEqual({
      search: '山田',
      assigneeId: 3,
      status: '手続中',
    });
  });
});

describe('KPIカードの切り替え', () => {
  const manual: CasesQueryParams = { page: 3, pageSize: CASE_LIST_PAGE_SIZE, search: '山田', assigneeId: 3, hideClosed: true };

  it('カードを選ぶと1ページ目に戻り、手で入れた絞り込みは残る', () => {
    const next = applyKpiCardFilter(manual, 'ongoing');
    expect(next.page).toBe(1);
    expect(next.search).toBe('山田');
    expect(next.assigneeId).toBe(3);
    expect(next.status).toBe(ONGOING_STATUS);
    expect(getActiveKpiFilter(next)).toBe('ongoing');
  });

  it('別のカードへ移ると前のカードの条件だけ消える（積み重ならない）', () => {
    const ongoing = applyKpiCardFilter(manual, 'ongoing');
    const added = applyKpiCardFilter(ongoing, 'addedThisMonth');
    const { from, to } = getThisMonthRange();
    expect(added.status).toBeUndefined();
    expect(added.caseAddedFrom).toBe(from);
    expect(added.caseAddedTo).toBe(to);
    expect(added.hideClosed).toBe(false);
    expect(added.search).toBe('山田');
    expect(getActiveKpiFilter(added)).toBe('addedThisMonth');

    const completed = applyKpiCardFilter(added, 'completed');
    expect(completed.caseAddedFrom).toBeUndefined();
    expect(completed.caseAddedTo).toBeUndefined();
    expect(completed.status).toBe(COMPLETED_STATUS_CSV);
    expect(getActiveKpiFilter(completed)).toBe('completed');
  });

  it('同じカードをもう一度押すと選択が解除され、既定へ戻る', () => {
    const ongoing = applyKpiCardFilter(manual, 'ongoing');
    const off = applyKpiCardFilter(ongoing, 'ongoing');
    expect(off.status).toBeUndefined();
    expect(off.hideClosed).toBe(true);
    expect(off.search).toBe('山田');
    expect(getActiveKpiFilter(off)).toBeNull();
  });

  it('総案件数カードは終了案件も含める', () => {
    const total = applyKpiCardFilter(manual, 'total');
    expect(total.hideClosed).toBe(false);
    expect(getActiveKpiFilter(total)).toBe('total');
  });
});

describe('一覧の金額合計', () => {
  const mk = (over: Partial<CaseListItem>): CaseListItem => ({
    id: 1,
    deceasedName: '案件',
    dateOfDeath: '2026-01-01',
    status: '手続中',
    isUndivided: false,
    feeAmount: 0,
    estimateAmount: 0,
    fiscalYear: 2026,
    hasMemo: false,
    ...over,
  });

  it('報酬額が入っていれば確定、未入力なら見積として足す', () => {
    const totals = calculateCaseListAmountTotals([
      mk({ id: 1, feeAmount: 1_000_000, estimateAmount: 900_000 }),
      mk({ id: 2, feeAmount: 0, estimateAmount: 500_000 }),
      mk({ id: 3, feeAmount: 0, estimateAmount: 0 }),
    ]);
    expect(totals).toEqual({ confirmed: 1_000_000, estimate: 500_000, total: 1_500_000 });
  });

  it('0件なら全部0（合計欄に NaN を出さない）', () => {
    expect(calculateCaseListAmountTotals([])).toEqual({ confirmed: 0, estimate: 0, total: 0 });
  });
});

describe('絞り込みの説明文（印刷の見出しに出る）', () => {
  const assignees = [{ id: 3, name: '佐藤 一郎' }, { id: 4, name: '鈴木 二郎' }];

  it('効いている条件を並べる', () => {
    const text = getCaseListFilterDescription(
      { fiscalYear: 2026, status: '手続中', assigneeId: 3, unassigned: true, search: '山田' },
      assignees
    );
    expect(text).toBe('2026年度 / ステータス: 手続中 / 担当者: 佐藤 一郎 / 担当者: 未設定 / 検索: 山田');
  });

  it('対応待ち・金額未入力の条件も入れる', () => {
    expect(getCaseListFilterDescription({ fiscalYear: 2026, attention: 'amountMissing' }, assignees)).toBe('2026年度 / 売上の金額が未入力');
  });

  it('条件が無ければ「全案件」', () => {
    expect(getCaseListFilterDescription({}, assignees)).toBe('全案件');
  });

  it('名簿に無いIDは名前を出さない（"undefined" と書かない）', () => {
    expect(getCaseListFilterDescription({ assigneeId: 99 }, assignees)).toBe('全案件');
  });
});

describe('年度の外の該当を調べる条件', () => {
  it('ほかの絞り込みがあるときだけ、年度を外して1件分だけ問い合わせる', () => {
    expect(getAllYearsParams({ fiscalYear: 2026, search: '架空', page: 3, hideClosed: true, sortBy: 'status', sortOrder: 'asc' }))
      .toEqual({ search: '架空', hideClosed: true, page: 1, pageSize: 1 });
    expect(getAllYearsParams({ fiscalYears: '2025,2026', status: '請求済' })).toMatchObject({ status: '請求済' });
  });

  it('年度だけ、または年度なしなら調べない', () => {
    expect(getAllYearsParams({ fiscalYear: 2026, hideClosed: true })).toBeNull();
    expect(getAllYearsParams({ search: '架空' })).toBeNull();
  });
});

describe('一覧が0件のときの案内', () => {
  it('その年度に1件も無ければ、全年度を見る操作を勧める', () => {
    const notice = getEmptyListNotice({ fiscalYear: 2027, hideClosed: true }, 0);
    expect(notice?.title).toBe('2027年度の案件はまだありません');
    expect(notice?.actions).toEqual(['allYears']);
  });

  it('終了案件だけが残っていれば、件数と終了案件を出す操作を勧める', () => {
    const inYear = getEmptyListNotice({ fiscalYear: 2024, hideClosed: true }, 3);
    expect(inYear).toEqual({
      title: '2024年度の案件は終了したものだけです',
      description: '見送り・入金済の案件が3件あります',
      actions: ['showClosed', 'allYears'],
    });
    expect(getEmptyListNotice({ hideClosed: true }, 3)).toMatchObject({ title: '進行中の案件はありません', actions: ['showClosed'] });
  });

  it('件数がまだ読めないうちは、無いと言い切らない', () => {
    expect(getEmptyListNotice({ fiscalYears: '2026,2027', hideClosed: true }, undefined)?.title).toBe('2026・2027年度に表示する案件はありません');
  });

  it('ほかの条件があるとき・登録が1件も無いときは出さない', () => {
    expect(getEmptyListNotice({ fiscalYear: 2027, search: '架空', hideClosed: true }, 0)).toBeNull();
    expect(getEmptyListNotice({ hideClosed: true }, 0)).toBeNull();
  });
});
