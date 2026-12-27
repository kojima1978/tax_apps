import { describe, expect, it } from 'vitest';
import { emptyDebt, emptyGift, hasDebtInput, hasGiftInput, mergeRelatedEntries, pasteDebtEntries, pasteGiftEntries } from './related-entry';
import { exampleCase } from './sample';

describe('債務・贈与のまとめて入力', () => {
  it('債務の複数行を貼り付け、金額の未入力と0円を区別する', () => {
    const rows = [emptyDebt('a')];
    const result = pasteDebtEntries(rows, 0, 0, '住宅ローン\t銀行\t1,000,000\n借入金\t会社\t0\n未払金\t病院\t', (() => { let i = 0; return () => emptyDebt(`d${i++}`); })());
    expect(result.rows?.map((row) => row.balance)).toEqual([1000000, 0, null]);
    expect(rows).toEqual([emptyDebt('a')]);
    expect(pasteDebtEntries(rows, 0, 0, '住宅ローン\t銀行\t-10', () => emptyDebt('b')).error).toBeTruthy();
  });
  it('贈与の名前・日付・特別受益を取り込み、既存の手動判定を保持する', () => {
    const body = exampleCase();
    const gift = { ...emptyGift('a'), includeInBase: 'no' as const };
    const result = pasteGiftEntries([gift], 0, 0, '甲野 花子\t2026/1/2\t住宅\t500,000\tあり', () => emptyGift('b'), body.persons, false);
    expect(result.rows?.[0]).toEqual({ ...gift, personId: 'hanako', date: '2026-01-02', description: '住宅', amount: 500000, specialBenefit: true });
    expect(pasteGiftEntries([gift], 0, 0, '存在しない人\t2026/1/2', () => emptyGift('b'), body.persons, false).error).toBeTruthy();
  });
  it('登録済みのIDを保ち、空欄の新規行を追加しない', () => {
    const debt = { ...emptyDebt('a'), name: '住宅ローン' };
    expect(mergeRelatedEntries([debt], [{ ...debt, balance: 0 }, emptyDebt('b')], hasDebtInput)).toEqual([{ ...debt, balance: 0 }]);
    expect(mergeRelatedEntries([], [emptyGift('a'), { ...emptyGift('b'), amount: 0 }], hasGiftInput)).toEqual([{ ...emptyGift('b'), amount: 0 }]);
  });
});
