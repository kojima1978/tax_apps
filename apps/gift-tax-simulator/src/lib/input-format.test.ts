import { describe, expect, it } from 'vitest';
import { caretAfterDigits, countDigitsBefore } from './caret';
import { formatInputValue, formatJapaneseAmount } from './utils';

describe('formatJapaneseAmount', () => {
    it.each([
        [0, '0円'],
        [500, '500円'],
        [10_000_000, '1,000万円'],
        [100_000_000, '1億円'],
        [123_456_789, '1億2,345万6,789円'],
        [100_000_500, '1億500円'],
    ])('%d → %s', (amount, text) => {
        expect(formatJapaneseAmount(amount)).toBe(text);
    });
});

describe('カンマ整形後のカーソル位置', () => {
    // | がカーソル。打った直後の文字列 → 整形後に置く位置
    const move = (typed: string) => {
        const caret = typed.indexOf('|');
        const raw = typed.replace('|', '');
        const formatted = formatInputValue(raw);
        const position = caretAfterDigits(formatted, countDigitsBefore(raw, caret));
        return `${formatted.slice(0, position)}|${formatted.slice(position)}`;
    };

    it('途中へ足した数字のすぐ後ろに残る', () => {
        expect(move('12|,000,000')).toBe('12|,000,000');
        expect(move('1,25|00,000')).toBe('12,5|00,000');
    });

    it('途中を消しても末尾へ飛ばない', () => {
        expect(move('1,0|0,000')).toBe('10|0,000');
    });

    it('カンマを消した後はカンマの手前に置く（続けて消せる）', () => {
        expect(move('1|000')).toBe('1|,000');
    });

    it('先頭は先頭のまま', () => {
        expect(move('|1000')).toBe('|1,000');
    });

    it('小数点と全角数字も1文字に数える', () => {
        expect(countDigitsBefore('1,234.5', 7)).toBe(6);
        expect(countDigitsBefore('１２', 2)).toBe(2);
    });
});
