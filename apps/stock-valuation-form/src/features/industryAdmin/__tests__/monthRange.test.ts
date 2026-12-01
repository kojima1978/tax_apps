import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, extractionPeriodInstruction, inMonthRange, monthRangeError, type MonthRange } from '../monthRange';

describe('月別株価の対象期間', () => {
  const period: MonthRange = { mode: 'range', from: '2025-11', to: '2026-01' };
  it('年をまたぐ期間の両端を含み、範囲外は取り込まない', () => {
    const values = [{ year: 2025, month: 10 }, { year: 2025, month: 11 }, { year: 2025, month: 12 }, { year: 2026, month: 1 }, { year: 2026, month: 2 }];
    expect(values.filter(value => inMonthRange(value, period))).toEqual(values.slice(1, 4));
  });
  it.each([
    { ...period, from: '' },
    { ...period, to: '' },
    { ...period, from: '2026-13' },
    { ...period, from: '0000-01' },
    { ...period, from: '2026-02' },
  ])('不正・未入力の期間は全月取込に戻さず停止する: %j', range => {
    expect(monthRangeError(range)).not.toBeNull();
    expect(inMonthRange({ year: 2026, month: 1 }, range)).toBe(false);
    expect(extractionPeriodInstruction(range)).toBe('');
  });
  it('全月指定なら期間欄の残り値を適用しない', () => {
    expect(inMonthRange({ year: 2026, month: 7 }, { ...ALL_MONTHS, from: '2025-11', to: '2025-12' })).toBe(true);
  });
  it('単月指定とプロンプトの期間が一致する', () => {
    const range: MonthRange = { mode: 'range', from: '2026-08', to: '2026-08' };
    expect(inMonthRange({ year: 2026, month: 8 }, range)).toBe(true);
    expect(inMonthRange({ year: 2026, month: 7 }, range)).toBe(false);
    expect(extractionPeriodInstruction(range)).toContain('2026-08から2026-08まで');
    expect(extractionPeriodInstruction(range)).toContain('前年11・12月も含めmonthlyPricesから除外');
  });
});
