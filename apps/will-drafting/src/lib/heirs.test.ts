import { describe, expect, it } from 'vitest';
import { formatFraction, ONE, equals } from './fraction';
import { determineHeirs, totalShare } from './heirs';
import { emptyCaseBody, type Person } from './schema';
import { relative } from './sample';

const special = emptyCaseBody().special;
const run = (persons: Person[], dead: string[] = []) => determineHeirs({ persons, special }, new Set(dead));
const table = (persons: Person[]) => Object.fromEntries(run(persons).heirs.map((heir) => [heir.personId, [formatFraction(heir.share), formatFraction(heir.reserve)]]));

const spouse = relative('w', 'spouse', '妻');
const child = (id: string, extra: Partial<Person> = {}) => relative(id, 'child', id, extra);
const down = (id: string, parentPersonId: string, extra: Partial<Person> = {}) => relative(id, 'descendant', id, { parentPersonId, ...extra });
const sibling = (id: string, extra: Partial<Person> = {}) => relative(id, 'sibling', id, extra);
const nephew = (id: string, parentPersonId: string, extra: Partial<Person> = {}) => relative(id, 'nephew', id, { parentPersonId, ...extra });
const father = relative('f', 'parent', '父');
const mother = relative('m', 'parent', '母');

describe('法定相続分と遺留分（SPEC 4.3 の表）', () => {
  it('配偶者と子', () => expect(table([spouse, child('a'), child('b')])).toEqual({ w: ['1/2', '1/4'], a: ['1/4', '1/8'], b: ['1/4', '1/8'] }));
  it('配偶者だけ', () => expect(table([spouse])).toEqual({ w: ['1', '1/2'] }));
  it('子だけ', () => expect(table([child('a')])).toEqual({ a: ['1', '1/2'] }));
  it('兄弟姉妹だけは遺留分なし', () => expect(table([sibling('x'), sibling('y')])).toEqual({ x: ['1/2', '0'], y: ['1/2', '0'] }));
  // SPEC 4.5 例2
  it('配偶者、父、母', () => expect(table([spouse, father, mother])).toEqual({ w: ['2/3', '1/3'], f: ['1/6', '1/12'], m: ['1/6', '1/12'] }));
  it('父、母', () => expect(table([father, mother])).toEqual({ f: ['1/2', '1/6'], m: ['1/2', '1/6'] }));
  it('長男、亡くなった長女の子2人', () => expect(table([child('a'), child('b', { deceased: true }), down('c', 'b'), down('d', 'b')]))
    .toEqual({ a: ['1/2', '1/4'], c: ['1/4', '1/8'], d: ['1/4', '1/8'] }));
  it('配偶者、全血の兄、半血の弟', () => expect(table([spouse, sibling('x'), sibling('y', { halfBlood: true })]))
    .toEqual({ w: ['3/4', '1/2'], x: ['1/6', '0'], y: ['1/12', '0'] }));
  it('甥の子は代襲しない', () => expect(table([sibling('y'), sibling('x', { deceased: true }), nephew('n', 'x', { deceased: true }), nephew('nn', 'n')]))
    .toEqual({ y: ['1', '0'] }));
});

describe('相続人の判定（SPEC 4.2）', () => {
  const ids = (persons: Person[], dead: string[] = []) => run(persons, dead).heirs.map((heir) => heir.personId);
  it('子がいれば親と兄弟姉妹は入らない', () => expect(ids([child('a'), father, sibling('x')])).toEqual(['a']));
  it('父母が1人でもいれば祖父母は入らない', () => {
    const grand = relative('g', 'grandparent', '祖父');
    expect(ids([mother, grand])).toEqual(['m']);
    expect(ids([{ ...mother, deceased: true }, grand])).toEqual(['g']);
  });
  it('子の代襲はひ孫まで続く', () => expect(ids([child('a', { deceased: true }), down('b', 'a', { deceased: true }), down('c', 'b')])).toEqual(['c']));
  it('枝が絶えた子は数えない', () => expect(table([child('a'), child('b', { deceased: true })])).toEqual({ a: ['1', '1/2'] }));
  it('子の枝がすべて絶えたら次の順位へ移る', () => expect(ids([child('a', { deceased: true }), father])).toEqual(['f']));
  it('欠格・廃除の子は外れ、その子が代襲する', () => expect(ids([child('a', { excluded: true }), down('b', 'a')])).toEqual(['b']));
  it('前婚等の子と養子も現在の配偶者との子と同じ割合になる', () => {
    expect(table([spouse, child('a', { otherParent: true }), child('b', { adopted: true }), child('c')])).toEqual({ w: ['1/2', '1/4'], a: ['1/6', '1/12'], b: ['1/6', '1/12'], c: ['1/6', '1/12'] });
  });
  it('相続放棄を想定した子の枝には代襲が発生せず、廃除された子の枝には代襲が発生する', () => {
    const persons = [spouse, child('a', { renounced: true }), down('b', 'a'), child('c', { excluded: true }), down('d', 'c'), child('e')];
    expect(table(persons)).toEqual({ w: ['1/2', '1/4'], d: ['1/4', '1/8'], e: ['1/4', '1/8'] });
    expect(run(persons).heirs.find((heir) => heir.personId === 'd')?.representing).toBe('c');
    expect(determineHeirs({ persons, special }, new Set(), { ignoreRenunciation: true }).heirs.map((heir) => heir.personId)).toContain('a');
  });
  it('子全員の放棄を想定すると孫ではなく次の順位へ移る', () => {
    expect(ids([child('a', { renounced: true }), down('b', 'a'), father])).toEqual(['f']);
    expect(ids([sibling('s', { renounced: true }), nephew('n', 's'), sibling('t')])).toEqual(['t']);
  });
  it('廃除された親は外れ、代襲も起きない', () => expect(ids([{ ...father, excluded: true }, mother])).toEqual(['m']));
  it('養子縁組の前に生まれた子は代襲しない', () => {
    const adopted = child('a', { deceased: true, adopted: true, adoptedOn: '2000-04-01' });
    expect(ids([adopted, down('before', 'a', { birthDate: '1999-01-01' }), down('after', 'a', { birthDate: '2001-01-01' })])).toEqual(['after']);
    expect(ids([adopted, down('same', 'a', { birthDate: '2000-04-01' })])).toEqual(['same']);
  });
  it('日付が足りず代襲を判定できないときは知らせる', () => {
    expect(run([child('a', { deceased: true, adopted: true }), down('b', 'a', { birthDate: '1999-01-01' })]).notes).toHaveLength(1);
  });
  it('先に亡くなった場合を試すと、孫が相続人になる', () => {
    const family = [spouse, child('a'), down('b', 'a')];
    expect(ids(family)).toEqual(['w', 'a']);
    expect(ids(family, ['a'])).toEqual(['w', 'b']);
  });
  it('親にあたる人が空なら知らせる', () => expect(run([child('a'), relative('b', 'descendant', '孫')]).notes[0]).toContain('親にあたる人'));
});

describe('自動で判定できない家族', () => {
  it('相続人が1人もいない', () => expect(run([])).toMatchObject({ status: 'manual', heirs: [] }));
  it.each(['dual', 'fetus', 'simultaneous'] as const)('%s は手入力の割合を使う', (key) => {
    const persons = [child('a', { manualShare: { n: 2, d: 3 }, manualReserve: { n: 1, d: 3 } }), child('b')];
    const result = determineHeirs({ persons, special: { ...special, [key]: true } });
    expect(result.status).toBe('manual');
    expect(result.heirs.map((heir) => [heir.personId, formatFraction(heir.share), formatFraction(heir.reserve)])).toEqual([['a', '2/3', '1/3']]);
    expect(result.notes).toContain('手入力した法定相続分の合計が1になっていません');
  });
  it('個人に胎児・複数資格を設定しても自動判定せず、入力した割合だけを表示する', () => {
    const persons = [spouse, child('fetus', { fetus: true, manualShare: { n: 1, d: 2 } }), child('dual', { dualQualification: true, manualShare: { n: 1, d: 2 } })];
    const result = run(persons);
    expect(result.manualReasons).toEqual(['1人が2つの資格を持つ', '胎児がいる']);
    expect(result.heirs.map((heir) => heir.personId)).toEqual(['fetus', 'dual']);
    expect(equals(totalShare(result.heirs), ONE)).toBe(true);
    expect(run(persons, ['fetus']).heirs.map((heir) => heir.personId)).toEqual(['dual']);
  });
  it('同時死亡を指定した人を相続人から外し、手入力した代襲元を保持する', () => {
    const persons = [child('a', { simultaneousDeath: true, manualShare: { n: 1, d: 2 } }), down('b', 'a', { manualShare: { n: 1, d: 1 }, manualReserve: { n: 1, d: 2 }, manualRepresenting: 'a' })];
    const result = run(persons);
    expect(result.status).toBe('manual');
    expect(result.heirs.map((heir) => [heir.personId, heir.representing])).toEqual([['b', 'a']]);
    expect(result.notes).toEqual([]);
  });
  it('未入力の割合や取り分を超えた遺留分を知らせる', () => {
    const result = run([child('a', { fetus: true, manualShare: { n: 0, d: 1 } }), child('b', { manualShare: { n: 1, d: 2 }, manualReserve: { n: 3, d: 4 } })]);
    expect(result.notes).toEqual(expect.arrayContaining(['手入力した法定相続分の合計が1になっていません', 'aの法定相続分が未入力です', 'bの遺留分が法定相続分を超えています']));
  });
});

/**
 * 相続税シミュレーター `apps/inheritance-tax-app/src/utils/heirUtils.ts` の getEffectiveHeirShares の配分を写したもの。
 * アプリごとにイメージが分かれていて import できないため、配分だけをここに置いて突き合わせる。
 */
interface TaxHeir { id: string; dead?: boolean; half?: boolean; kids?: TaxHeir[] }
function taxAppShares(heirs: TaxHeir[], rank: 1 | 3): Record<string, number> {
  const out: Record<string, number> = {};
  const inherits = (heir: TaxHeir, generation: number): boolean => !heir.dead
    || ((rank === 1 || generation === 1) && (heir.kids ?? []).some((kid) => inherits(kid, generation + 1)));
  const distribute = (list: TaxHeir[], share: number, generation: number) => {
    const live = list.filter((heir) => inherits(heir, generation));
    const weights = live.map((heir) => (rank === 3 && generation === 1 && !heir.half ? 2 : 1));
    const total = weights.reduce((acc, weight) => acc + weight, 0);
    live.forEach((heir, index) => {
      const ratio = (share * weights[index]) / total;
      if (heir.dead) distribute(heir.kids ?? [], ratio, generation + 1);
      else out[heir.id] = ratio;
    });
  };
  distribute(heirs, 1, 1);
  return out;
}

describe('相続税シミュレーターの配分と一致する', () => {
  let seed = 7;
  const random = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * max); };
  const build = (prefix: string, depth: number): TaxHeir[] => Array.from({ length: 1 + random(3) }, (_, index) => {
    const id = `${prefix}${index}`;
    return { id, dead: random(2) === 0, half: depth === 1 && random(2) === 0, kids: depth < 4 ? build(`${id}-`, depth + 1) : [] };
  });
  const flatten = (heirs: TaxHeir[], parent: string | null, rank: 1 | 3): Person[] => heirs.flatMap((heir) => [
    relative(heir.id, parent === null ? (rank === 1 ? 'child' : 'sibling') : rank === 1 ? 'descendant' : 'nephew', heir.id,
      { parentPersonId: parent, deceased: Boolean(heir.dead), halfBlood: Boolean(heir.half) }),
    ...flatten(heir.kids ?? [], heir.id, rank),
  ]);
  it.each([1, 3] as const)('第%i順位で200通り', (rank) => {
    for (let round = 0; round < 200; round += 1) {
      const heirs = build('p', 1);
      const result = run(flatten(heirs, null, rank));
      const expected = taxAppShares(heirs, rank);
      expect(Object.keys(expected).sort()).toEqual(result.heirs.map((heir) => heir.personId).sort());
      result.heirs.forEach((heir) => expect(Number(heir.share.n) / Number(heir.share.d)).toBeCloseTo(expected[heir.personId], 12));
      if (result.heirs.length > 0) expect(equals(totalShare(result.heirs), ONE)).toBe(true);
    }
  });
});
