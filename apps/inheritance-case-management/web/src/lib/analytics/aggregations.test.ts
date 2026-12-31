import { describe, expect, it } from 'vitest';
import type { InheritanceCase } from '@/types/shared';
import { computeRollingAnnual, computeUnpaid } from './aggregations';

const mkCase = (over: Record<string, unknown>) => ({
  id: 1, status: '請求済', feeAmount: 1000, referralFeeAmount: 0, internalReferrerId: null, paidDate: null, ...over,
}) as unknown as InheritanceCase;

const departments = new Map([['担当1', '部門A'], ['担当2', '部門B']]);
const cases = [
  mkCase({ assignee: { name: '担当1' } }),
  // 社外紹介は会社の売上から引く
  mkCase({ assignee: { name: '担当1' }, referralFeeAmount: 200 }),
  // 社内紹介は会社の売上から引かず、部門では紹介した側に付ける
  mkCase({ assignee: { name: '担当1' }, referralFeeAmount: 300, internalReferrerId: 2, internalReferrer: { name: '担当2' } }),
  mkCase({ assignee: { name: '担当1' }, status: '入金済', paidDate: '2026-10-05' }),
  mkCase({ assignee: { name: '担当1' }, status: '申告済' }),
];

describe('請求済・未入金', () => {
  it('請求済だけを、社外紹介手数料を引いて数える', () => {
    expect(computeUnpaid(cases)).toEqual({ fee: 2800, count: 3 });
    expect(computeUnpaid([])).toEqual({ fee: 0, count: 0 });
  });
  it('部門を選ぶと担当分と社内紹介分に分ける', () => {
    expect(computeUnpaid(cases, '部門A', departments)).toEqual({ fee: 2500, count: 3 });
    expect(computeUnpaid(cases, '部門B', departments)).toEqual({ fee: 300, count: 1 });
    expect(computeUnpaid(cases, '未設定', departments)).toEqual({ fee: 0, count: 0 });
  });
  it('年計表の入金分とは重ならない', () => {
    expect(computeRollingAnnual(cases, '2026-10').at(-1)).toMatchObject({ monthlyFee: 1000, monthlyCount: 1, feeTotal: 1000, count: 1 });
  });
});
