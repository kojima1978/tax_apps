import { describe, expect, it } from 'vitest';
import { filledGroups, groupAssets, groupNote } from './asset-types';
import { asset } from './sample';

describe('財産のまとめ', () => {
  const assets = [asset('a', 'deposit', 100), asset('b', 'land', 3000), asset('c', 'deposit', null), asset('d', 'building', null)];
  it('種類ごとに、入れた順のまままとめる', () => {
    expect(groupAssets(assets).map((group) => group.assets.map((entry) => entry.id))).toEqual([['b', 'd'], ['a', 'c'], []]);
    expect(filledGroups(assets)).toHaveLength(2);
  });
  it('件数・小計・未評価を出す', () => {
    expect(groupAssets(assets).map(groupNote)).toEqual(['2件　小計 3,000円（未評価 1件を除く）', '2件　小計 100円（未評価 1件を除く）', 'なし']);
    expect(groupNote(groupAssets([assets[2]])[1])).toBe('1件　未評価');
  });
});
