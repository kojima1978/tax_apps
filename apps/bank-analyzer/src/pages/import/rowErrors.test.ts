import { describe, expect, it } from 'vitest';
import { amountError, balanceError, dakutenFix, dateError, duplicateReason } from './rowErrors';

describe('取込の行のエラー文', () => {
  it('金額は読めない理由を言い分ける', () => {
    expect(amountError('出金額', '1,2x')).toBe('出金額「1,2x」に数字以外の文字「x」があります。数字だけにしてください');
    expect(amountError('出金額', '1O00')).toContain('数字以外の文字「O」');
    expect(amountError('入金額', '12.5')).toBe('入金額「12.5」に小数があります。円単位の整数にしてください');
    expect(amountError('残高', '生活費')).toBe('残高「生活費」は金額ではありません（列ずれ・読み違いの疑い）。通帳の金額を入力してください');
    expect(amountError('残高', '99,999,999,999')).toBe('残高「99,999,999,999」が大きすぎます（21億円まで）');
    expect(amountError('残高', '1,000')).toBe('');
  });

  it('日付は実在しない日・元号なし・それ以外を言い分ける', () => {
    expect(dateError('R7.2.30')).toBe('日付「R7.2.30」は実在しない日です（2月は29日まで）。通帳で日付を確かめて入力してください');
    expect(dateError('R7.13.1')).toContain('月が13です');
    expect(dateError('R7.4.31')).toContain('4月は30日まで');
    expect(dateError('7-02-29')).toContain('2月29日の無い年');
    expect(dateError('7.4.1')).toContain('元号がありません');
    expect(dateError('ﾚ7.4.1')).toBe('日付「ﾚ7.4.1」を日付として読めません。「2025/04/01」や「R7.4.1」の形で入力してください');
  });

  it('半角カナの濁点が「"」に崩れた摘要を直す', () => {
    expect(dakutenFix('ｶ"ｽ ﾀ"ｲ')).toBe('ｶﾞｽ ﾀﾞｲ');
    expect(dakutenFix('ﾌﾄ"ﾞｻﾝ')).toBe('ﾌﾄﾞｻﾝ');
    expect(dakutenFix('"株"')).toBeNull();
  });

  it('残高の差と、重複の理由', () => {
    expect(balanceError('10,500', 10_000)).toBe('残高が合いません：記載 10,500円・計算 10,000円（記載が500円多い）');
    expect(balanceError('', 10_000)).toBe('残高が合いません：記載 空欄・計算 10,000円');
    expect(duplicateReason('high', true)).toContain('すべて同じです。取込設定が「重複を除く」なので取り込みません');
    expect(duplicateReason('low', false)).toContain('同じ日の別の取引かもしれません）。取込設定が「重複も取り込む」なので取り込みます');
  });
});
