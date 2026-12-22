import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDelta } from './formatters';

describe('formatCurrency', () => {
  it.each([
    [0, '0万円'],
    [500, '500万円'],
    [10_000, '1億円'],
    [12_345, '1億2,345万円'],
    // 贈与税は100円単位なので小数2桁まで出す
    [48.5, '48.5万円'],
    [18_794.05, '1億8,794.05万円'],
    // 足し引きで出る浮動小数の誤差は見せない
    [0.1 + 0.2, '0.3万円'],
    [9_999.999999, '1億円'],
    [10_000.0000001, '1億円'],
    // 負の値も億の桁を落とさない
    [-500, '-500万円'],
    [-12_345, '-1億2,345万円'],
  ])('%s → %s', (value, expected) => {
    expect(formatCurrency(value)).toBe(expected);
  });

  it('差額も小数のまま符号を付ける', () => {
    expect(formatDelta(1_234.5)).toBe('+1,234.5万円');
    expect(formatDelta(-48.5)).toBe('−48.5万円');
  });
});
