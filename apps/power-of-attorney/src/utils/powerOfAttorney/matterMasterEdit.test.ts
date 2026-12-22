import { describe, expect, it } from 'vitest';
import { MATTER_PRESETS, type MatterMaster } from '@/constants/powerOfAttorneyMatters';
import { duplicateMatters, mergeMatterMaster, removedMatters, restoreMatter } from './matterMasterEdit';

const [P1, P2] = MATTER_PRESETS.map(({ id }) => id);

/** 'a:文面' の並びから作る。文面を省くと id と同じ */
const make = (items: string[], marks: Partial<MatterMaster['presets']> = {}): MatterMaster => ({
  matters: {
    inheritance: items.map((item) => { const [id, text = id] = item.split(':'); return { id, text }; }),
    personal: [{ id: 'p', text: '本人' }],
  },
  presets: { ...(Object.fromEntries(MATTER_PRESETS.map(({ id }) => [id, []])) as unknown as MatterMaster['presets']), ...marks },
});
const list = (master: MatterMaster) => master.matters.inheritance.map(({ id, text }) => (id === text ? id : `${id}:${text}`));

describe('mergeMatterMaster', () => {
  const base = make(['a', 'b', 'c'], { [P1]: ['a'] });

  it('別々の事項の変更・追加・印は両方残す', () => {
    const { master, notes } = mergeMatterMaster(
      base,
      make(['a:自分', 'b', 'mine', 'c'], { [P1]: ['a'], [P2]: ['mine'] }),
      make(['a', 'b:相手', 'c', 'theirs'], { [P1]: ['a', 'c'] }),
    );
    expect(list(master)).toEqual(['a:自分', 'b:相手', 'mine', 'c', 'theirs']);
    expect(master.presets[P1]).toEqual(['a', 'c']);
    expect(master.presets[P2]).toEqual(['mine']);
    expect(notes).toEqual([]);
  });

  it('自分が並べ替えていれば自分の並び、していなければ相手の並び', () => {
    expect(list(mergeMatterMaster(base, make(['c', 'a', 'b']), make(['a', 'b', 'c', 'd'])).master)).toEqual(['c', 'd', 'a', 'b']);
    expect(list(mergeMatterMaster(base, make(['a:x', 'b', 'c']), make(['b', 'a', 'c'])).master)).toEqual(['b', 'a:x', 'c']);
  });

  it('同じ事項を両方が変えたら自分の入力を残して知らせる', () => {
    const { master, notes } = mergeMatterMaster(base, make(['a:自分', 'b', 'c']), make(['a:相手', 'b', 'c']));
    expect(list(master)).toEqual(['a:自分', 'b', 'c']);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('相手');
  });

  it('削除は、もう片方が触っていなければ通し、直していれば残して知らせる', () => {
    expect(mergeMatterMaster(base, make(['a', 'c']), make(['a', 'b']))).toMatchObject({ notes: [] });
    expect(list(mergeMatterMaster(base, make(['a', 'c']), make(['a', 'b'])).master)).toEqual(['a']);
    const mineRemoved = mergeMatterMaster(base, make(['b', 'c']), make(['a:相手', 'b', 'c'], { [P1]: ['a'] }));
    expect(list(mineRemoved.master)).toEqual(['a:相手', 'b', 'c']);
    expect(mineRemoved.master.presets[P1]).toEqual(['a']);
    expect(mineRemoved.notes).toHaveLength(1);
    const theirsRemoved = mergeMatterMaster(base, make(['a', 'b:自分', 'c']), make(['a', 'c']));
    expect(list(theirsRemoved.master)).toEqual(['a', 'b:自分', 'c']);
    expect(theirsRemoved.notes).toHaveLength(1);
  });
});

describe('削除した事項を戻す', () => {
  const saved = make(['a', 'b', 'c'], { [P1]: ['b', 'c'] });
  it('元の位置へ、保存済みの文面と印で戻す', () => {
    const current = make(['a', 'c', 'new'], { [P1]: ['c'] });
    expect(removedMatters(saved, current, 'inheritance').map(({ id }) => id)).toEqual(['b']);
    const restored = restoreMatter(saved, current, 'inheritance', 'b');
    expect(list(restored)).toEqual(['a', 'b', 'c', 'new']);
    expect(restored.presets[P1]).toEqual(['b', 'c']);
  });
  it('ほかに削除した事項は戻さない', () => {
    expect(list(restoreMatter(saved, make(['c']), 'inheritance', 'b'))).toEqual(['b', 'c']);
  });
});

it('duplicateMatters は空白の違いを無視し、空の事項は数えない', () => {
  const dup = duplicateMatters([{ id: '1', text: '甲 乙' }, { id: '2', text: '' }, { id: '3', text: '甲乙' }, { id: '4', text: ' ' }]);
  expect([...dup]).toEqual([['3', 1]]);
});
