import { describe, expect, it } from 'vitest';
import { emptyProcedure } from '@/constants/financialProcedures';
import { filledProcedureTypes, isProcedureFilled } from './procedureStatus';

describe('isProcedureFilled', () => {
  it('手続きが無い・空白だけなら未登録', () => {
    expect(isProcedureFilled(undefined)).toBe(false);
    expect(isProcedureFilled({ ...emptyProcedure(), notes: '  ' })).toBe(false);
  });

  it('欄が1つでも埋まっていれば登録あり', () => {
    expect(isProcedureFilled({ ...emptyProcedure(), checkedOn: '2026-12-01' })).toBe(true);
  });
});

describe('filledProcedureTypes', () => {
  it('タブの並びの順で中身のある種類だけ返す', () => {
    expect(filledProcedureTypes({
      closure: { ...emptyProcedure(), documents: '戸籍謄本' },
      transfer: emptyProcedure(),
      balance: { ...emptyProcedure(), fees: '880円' },
    })).toEqual(['balance', 'closure']);
  });
});
