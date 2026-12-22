import { useCallback, useMemo } from 'react';
import { evaluateGiftInput, type GiftCalculate } from '@/lib/gift-form';
import { formatInputValue, normalizeNumberString } from '@/lib/utils';
import { useGiftInput } from '@/contexts/GiftInputContext';

/**
 * 贈与税・年数比較の入力。結果は入力から毎回求め、state には持たない
 * （入力と結果が食い違う瞬間を作らないため。ページを移っても同じ結果が出る）。
 *
 * calculate にはモジュール直下の関数を渡すこと。
 */
export const useGiftForm = <T>(calculate: GiftCalculate<T>) => {
    const { amount, giftType, setAmount: setSharedAmount, setGiftType, resetInput } = useGiftInput();

    const evaluation = useMemo(
        () => evaluateGiftInput(amount, giftType, calculate),
        [amount, giftType, calculate],
    );

    const setAmount = useCallback((value: string) => {
        // 先頭の 0 を落としてからカンマを付ける
        setSharedAmount(formatInputValue(normalizeNumberString(value).replace(/^0+(?=\d)/, '')));
    }, [setSharedAmount]);

    return { input: { amount, setAmount, giftType, setGiftType, reset: resetInput }, ...evaluation };
};

export type GiftFormInput = ReturnType<typeof useGiftForm>['input'];
