import { describe, expect, it } from 'vitest';
import type { HeirComposition } from '../types';
import { getDivisionMethodLabel } from './heirUtils';

const withSpouse: HeirComposition = {
  hasSpouse: true,
  selectedRank: 'rank1',
  rank1Children: [
    { id: 'child-1', type: 'child' },
    { id: 'child-2', type: 'child' },
  ],
  rank2Ascendants: [],
  rank3Siblings: [],
};

describe('getDivisionMethodLabel', () => {
  it('配偶者の取得割合の設定を見出し用の短い文言にする', () => {
    expect(getDivisionMethodLabel(withSpouse, { mode: 'legal' })).toBe('法定相続分どおりに分割');
    expect(getDivisionMethodLabel(withSpouse, { mode: 'limit160m' })).toBe('配偶者が1億6,000万円まで取得');
    expect(getDivisionMethodLabel(withSpouse, { mode: 'custom', value: 70, unit: 'percent' })).toBe('配偶者が70％を取得');
    expect(getDivisionMethodLabel(withSpouse, { mode: 'custom', value: 5000, unit: 'amount' })).toBe('配偶者が5,000万円を取得');
  });

  it('配偶者がいないときは設定が残っていても法定相続分どおりと表示する', () => {
    const noSpouse = { ...withSpouse, hasSpouse: false };
    expect(getDivisionMethodLabel(noSpouse, { mode: 'limit160m' })).toBe('法定相続分どおりに分割');
  });
});
