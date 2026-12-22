import type { GiftType } from './tax-calculation';
import { validateGiftAmount } from './validate-gift-amount';

export type GiftCalculate<T> = (amount: number, giftType: GiftType) => T[];

export type GiftEvaluation<T> = {
    /** 計算できないとき（未入力・不正な金額）は null */
    results: T[] | null;
    /** 計算の元にした贈与総額。結果が無いときは 0 */
    totalAmount: number;
    errorMsg: string;
};

/**
 * 入力欄の文字列から結果を求める。入力のたびに呼ばれる。
 * まだ何も入れていない状態は誤りではないので、エラーを出さずに空状態へ戻す。
 */
export const evaluateGiftInput = <T>(
    amount: string,
    giftType: GiftType,
    calculate: GiftCalculate<T>,
): GiftEvaluation<T> => {
    if (amount === '') return { results: null, totalAmount: 0, errorMsg: '' };

    const validation = validateGiftAmount(amount);
    if (!validation.ok) return { results: null, totalAmount: 0, errorMsg: validation.error };

    return {
        results: calculate(validation.amount, giftType),
        totalAmount: validation.amount,
        errorMsg: '',
    };
};
