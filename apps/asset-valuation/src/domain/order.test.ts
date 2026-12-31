import { describe, expect, it } from 'vitest';
import { isSameOrder, restoreOrder } from './order';

const row = (id: string, bookValue = 0) => ({ id, bookValue });

describe('restoreOrder', () => {
  it('並びだけを戻し、並べ替えのあとに直した金額は残す', () => {
    const now = [row('c'), row('a', 999), row('b')];
    expect(restoreOrder(now, ['a', 'b', 'c'])).toEqual([row('a', 999), row('b'), row('c')]);
  });

  it('あとから足した行は消さずに末尾へ残す', () => {
    const now = [row('b'), row('new'), row('a')];
    expect(restoreOrder(now, ['a', 'b']).map((a) => a.id)).toEqual(['a', 'b', 'new']);
  });

  it('控えにあって今は無い行は読み飛ばす', () => {
    expect(restoreOrder([row('b'), row('a')], ['a', 'x', 'b']).map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('消した行を末尾に足してから戻すと、元の位置に入る', () => {
    const now = [row('a'), row('c')];
    expect(restoreOrder([...now, row('b')], ['a', 'b', 'c']).map((a) => a.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('isSameOrder', () => {
  it('長さか順が違えば別の並び', () => {
    expect(isSameOrder(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(isSameOrder(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(isSameOrder(['a'], ['a', 'b'])).toBe(false);
  });
});
