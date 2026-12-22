import { describe, expect, it } from 'vitest';
import { createDefaultComposition } from '../constants';
import type { HeirComposition } from '../types';
import {
  HEIR_COUNT_MAX,
  compositionSignature,
  hasNoHeirs,
  selectHeirRank,
  setAscendantCount,
  setHeirDeceased,
  setPrimaryHeirCount,
  setRepresentativeCount,
  spouseModeSignature,
} from './heirComposition';
import { getEffectiveHeirShares, getHeirInfo } from './heirUtils';

const withChildren = (count: number): HeirComposition =>
  setPrimaryHeirCount(createDefaultComposition(), 'rank1Children', 'child', count);

describe('人数の変更', () => {
  it('増やしても減らしても、残る人の ID は変わらない', () => {
    const three = withChildren(3);
    const two = setPrimaryHeirCount(three, 'rank1Children', 'child', 2);
    expect(two.rank1Children.map(h => h.id)).toEqual(three.rank1Children.slice(0, 2).map(h => h.id));
    expect(new Set(three.rank1Children.map(h => h.id)).size).toBe(3);
  });

  it('0人未満・上限超えにはならない', () => {
    expect(withChildren(-1).rank1Children).toHaveLength(0);
    expect(withChildren(999).rank1Children).toHaveLength(HEIR_COUNT_MAX);
  });

  it('親と祖父母を別々に増減し、親を先に並べる', () => {
    const base = selectHeirRank(createDefaultComposition(), 'rank2');
    const next = setAscendantCount(setAscendantCount(base, 'grandparent', 1), 'parent', 2);
    expect(next.rank2Ascendants.map(h => h.type)).toEqual(['parent', 'parent', 'grandparent']);
  });
});

describe('順位の選択', () => {
  it('誰もいない順位を選ぶと1人入る', () => {
    const next = selectHeirRank(createDefaultComposition(), 'rank3');
    expect(next.rank3Siblings.map(h => h.type)).toEqual(['sibling']);
  });

  it('入力済みの順位へ戻っても人数は残る', () => {
    const three = withChildren(3);
    expect(selectHeirRank(selectHeirRank(three, 'rank2'), 'rank1').rank1Children).toEqual(three.rank1Children);
  });
});

describe('代襲相続', () => {
  it('死亡にすると孫が1人入り、相続分の合計は1のまま', () => {
    const base = withChildren(2);
    const id = base.rank1Children[0].id;
    const next = setHeirDeceased(base, 'rank1Children', id, true, 'grandchild');
    expect(getHeirInfo(next).rankHeirsCount).toBe(2);
    expect(getEffectiveHeirShares(next).reduce((sum, h) => sum + h.ratio, 0)).toBeCloseTo(1);

    const three = setRepresentativeCount(next, 'rank1Children', id, 'grandchild', 3);
    expect(getHeirInfo(three).rankHeirsCount).toBe(4);
    expect(getEffectiveHeirShares(three).reduce((sum, h) => sum + h.ratio, 0)).toBeCloseTo(1);
  });

  it('死亡を外して付け直しても孫の人数は残る', () => {
    const base = withChildren(1);
    const id = base.rank1Children[0].id;
    const dead = setRepresentativeCount(
      setHeirDeceased(base, 'rank1Children', id, true, 'grandchild'), 'rank1Children', id, 'grandchild', 2);
    const back = setHeirDeceased(setHeirDeceased(dead, 'rank1Children', id, false, 'grandchild'), 'rank1Children', id, true, 'grandchild');
    expect(back.rank1Children[0].representatives).toHaveLength(2);
  });

  it('PB から取り込んだ相続人（死亡・代襲者の項目が無い）も扱える', () => {
    const pb: HeirComposition = {
      hasSpouse: false, selectedRank: 'rank1',
      rank1Children: [{ id: 'pb-rank1-1', type: 'child' }], rank2Ascendants: [], rank3Siblings: [],
    };
    const next = setHeirDeceased(pb, 'rank1Children', 'pb-rank1-1', true, 'grandchild');
    expect(next.rank1Children[0].representatives).toHaveLength(1);
  });
});

describe('相続人なしの判定', () => {
  it('配偶者も順位も無いとき、選んだ順位が0人のときは相続人なし', () => {
    const none = { ...selectHeirRank(createDefaultComposition(), 'none'), hasSpouse: false };
    expect(hasNoHeirs(none)).toBe(true);
    expect(hasNoHeirs({ ...none, selectedRank: 'rank2' })).toBe(true);
    expect(hasNoHeirs({ ...none, hasSpouse: true })).toBe(false);
    expect(hasNoHeirs(selectHeirRank(none, 'rank2'))).toBe(false);
  });
});

describe('入力の署名', () => {
  it('ID や選んでいない順位が違っても同じ、人数や死亡が違えば別', () => {
    const base = withChildren(2);
    expect(compositionSignature(withChildren(2))).toBe(compositionSignature(base));
    expect(compositionSignature(setAscendantCount(base, 'parent', 2))).toBe(compositionSignature(base));
    expect(compositionSignature(withChildren(3))).not.toBe(compositionSignature(base));
    expect(compositionSignature(setHeirDeceased(base, 'rank1Children', base.rank1Children[0].id, true, 'grandchild')))
      .not.toBe(compositionSignature(base));
  });

  it('配偶者がいなければ取得割合の違いは数えない', () => {
    const base = createDefaultComposition();
    const single = { ...base, hasSpouse: false };
    expect(spouseModeSignature(single, { mode: 'legal' })).toBe(spouseModeSignature(single, { mode: 'limit160m' }));
    const couple = { ...base, hasSpouse: true };
    expect(spouseModeSignature(couple, { mode: 'legal' })).not.toBe(spouseModeSignature(couple, { mode: 'limit160m' }));
  });
});
