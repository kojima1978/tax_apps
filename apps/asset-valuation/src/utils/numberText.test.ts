import { describe, expect, it } from 'vitest';
import { caretFromRight, parseNumberText } from './numberText';

describe('parseNumberText', () => {
  it.each([
    ['1234567', '1,234,567', 1234567],
    ['1,234', '1,234', 1234],
    ['１２３４５', '12,345', 12345],
    ['¥1,000円', '1,000', 1000],
    ['￥5,000', '5,000', 5000],
    ['1,234.56', '1,234', 1234],
    ['0012', '12', 12],
    ['0', '0', 0],
    ['', '', 0],
    ['abc', '', 0],
    ['-500', '-500', -500],
    ['△1200', '-1,200', -1200],
    ['-', '-', 0],
  ])('%s → 表示 %s・値 %d', (input, text, value) => {
    expect(parseNumberText(input)).toEqual({ text, value });
  });
});

describe('caretFromRight', () => {
  it('カンマが増えても、カーソルの右にある数字の個数を保つ', () => {
    expect(caretFromRight('1,234', 0)).toBe(5);
    expect(caretFromRight('1,234', 3)).toBe(2);
    expect(caretFromRight('1,234', 4)).toBe(0);
  });
});
