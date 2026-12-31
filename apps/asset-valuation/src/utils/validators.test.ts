import { describe, expect, it } from 'vitest';
import type { Asset } from '@/domain/types';
import { defaultCategoryOf } from '@/domain/types';
import { validateAsset } from './validators';

const asset = {
  id: 'a',
  no: '1',
  name: '応接セット',
  category: defaultCategoryOf('工具器具備品'),
  categoryLabel: defaultCategoryOf('工具器具備品'),
  acquisitionDate: '2020-04-01',
  usefulLife: 5,
  acquisitionCost: 1_000_000,
  bookValue: 500_000,
  elapsedYears: 20,
} as unknown as Asset;

describe('経過年数を使う警告', () => {
  it('課税時期が入っていれば出す', () => {
    expect(validateAsset(asset, true).map((r) => r.field)).toEqual(['bookValue']);
    expect(validateAsset({ ...asset, elapsedYears: -1 }, true).map((r) => r.field)).toEqual(['acquisitionDate']);
  });

  it('課税時期が空の間は出さない', () => {
    expect(validateAsset(asset, false)).toEqual([]);
    expect(validateAsset({ ...asset, elapsedYears: -1 }, false)).toEqual([]);
  });
});
