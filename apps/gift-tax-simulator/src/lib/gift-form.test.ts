import { describe, expect, it, vi } from 'vitest';
import { evaluateGiftInput } from './gift-form';

describe('evaluateGiftInput', () => {
    it('未入力はエラーにせず空状態', () => {
        expect(evaluateGiftInput('', 'special', () => [1])).toEqual({ results: null, totalAmount: 0, errorMsg: '' });
    });

    it('カンマ付きの金額で計算する', () => {
        const calculate = vi.fn(() => ['結果']);
        expect(evaluateGiftInput('10,000,000', 'general', calculate))
            .toEqual({ results: ['結果'], totalAmount: 10_000_000, errorMsg: '' });
        expect(calculate).toHaveBeenCalledWith(10_000_000, 'general');
    });

    it('0円と10億円超は計算せずエラーを返す', () => {
        const calculate = vi.fn(() => []);
        expect(evaluateGiftInput('0', 'special', calculate).errorMsg).toContain('正しく入力');
        expect(evaluateGiftInput('1,000,000,001', 'special', calculate).errorMsg).toContain('10億円以下');
        expect(evaluateGiftInput('1,000,000,000', 'special', calculate).errorMsg).toBe('');
        expect(calculate).toHaveBeenCalledTimes(1);
    });
});
