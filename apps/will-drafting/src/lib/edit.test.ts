import { describe, expect, it } from 'vitest';
import { determineHeirs } from './heirs';
import { requiredDocuments } from './documents';
import { droppedByWhole, moveRow, personUses, removeAsset, removePerson, setAssetMode, setShareAmount, setWholeMode, toggleAssetShare } from './edit';
import { layoutFamily, NODE } from './family-tree';
import { LINES_PER_PAGE, paginateInventory, rowsOf } from './inventory-pages';
import { amountShare, asset, exampleCase, give, relative as named, share } from './sample';
import { emptyCaseBody, findBrokenReference, type CaseBody, type Person, type Relation } from './schema';

const relative = (id: string, relation: Relation, extra: Partial<Person> = {}) => named(id, relation, id, extra);

const base = (): CaseBody => ({ ...emptyCaseBody(), persons: [relative('a', 'child'), relative('b', 'child'), relative('c', 'child')], assets: [asset('x', 'deposit', 1), asset('y', 'deposit', 1)] });
const portions = (body: CaseBody) => body.dispositions[0]?.shares.map(({ personId, n, d }) => `${personId} ${n}/${d}`);

describe('割当', () => {
  it('押すと全部、2人目で等分、もう一度押すと外れる', () => {
    const one = toggleAssetShare(base(), 'x', 'a', 'd');
    expect(portions(one)).toEqual(['a 1/1']);
    const two = toggleAssetShare(one, 'x', 'b', 'z');
    expect(portions(two)).toEqual(['a 1/2', 'b 1/2']);
    expect(portions(toggleAssetShare(two, 'x', 'a', 'z'))).toEqual(['b 1/1']);
    expect(toggleAssetShare(one, 'x', 'a', 'z').dispositions).toEqual([]);
  });
  it('預貯金の1人を金額にすると、残りの人が残額を受け取る', () => {
    const amounts = (body: CaseBody) => body.dispositions[0].shares.map((entry) => `${entry.personId} ${entry.amount ?? `${entry.n}/${entry.d}`}`);
    let body = toggleAssetShare(toggleAssetShare(base(), 'x', 'a', 'd'), 'x', 'b', 'z');
    body = setShareAmount(body, 'd', 'a', 500);
    expect(amounts(body)).toEqual(['a 500', 'b 1/1']);
    const three = toggleAssetShare(body, 'x', 'c', 'z');
    expect(amounts(three)).toEqual(['a 500', 'b 1/2', 'c 1/2']);
    expect(findBrokenReference(three)).toBeNull();
    expect(amounts(toggleAssetShare(body, 'x', 'b', 'z'))).toEqual(['a 1/1']);
    expect(setAssetMode(three, 'x', 'liquidate', 'z').dispositions[0].shares.every((entry) => entry.amount === null)).toBe(true);
  });
  it('金額の指定は、預貯金をそのまま渡すときだけ通す', () => {
    const body = base();
    body.assets[1] = asset('y', 'land', 1);
    body.dispositions = [give('d', ['x'], [amountShare('a', 1), share('b')])];
    expect(findBrokenReference(body)).toBeNull();
    for (const bad of [give('d', ['y'], body.dispositions[0].shares), give('d', ['x', 'y'], body.dispositions[0].shares), { ...body.dispositions[0], mode: 'liquidate' as const }]) {
      expect(findBrokenReference({ ...body, dispositions: [bad] })).toContain('預貯金');
    }
  });
  it('売って分けるは、人を選ぶ前でも残る', () => {
    const body = setAssetMode(base(), 'x', 'liquidate', 'd');
    expect(body.dispositions).toHaveLength(1);
    expect(setAssetMode(body, 'x', 'individual', 'z').dispositions).toEqual([]);
  });
  it('全財産にすると個別は外れ、受け取る人は1人になる', () => {
    let body = toggleAssetShare(base(), 'x', 'a', 'd');
    body = setWholeMode(body, 'residue', 'w');
    body.dispositions[1].shares = [share('a', 1, 2), share('b', 1, 2)];
    expect(droppedByWhole(body, 'all')).toBe(1);
    expect(droppedByWhole(body, 'residue')).toBe(0);
    const all = setWholeMode(body, 'all', 'z');
    expect([all.dispositions.length, portions(all)]).toEqual([1, ['a 1/1']]);
    expect(findBrokenReference(all)).toBeNull();
    expect(setWholeMode(body, null, 'z').dispositions).toHaveLength(1);
  });
});

describe('消す・並べる', () => {
  it('使われている人は消えない', () => {
    const body = toggleAssetShare(base(), 'x', 'a', 'd');
    expect(personUses(body, 'a')).toEqual(['分け方']);
    expect(removePerson(body, 'a')).toBe(body);
    expect(removePerson(body, 'b').persons).toHaveLength(2);
  });
  it('財産を消しても、つながりが切れない', () => {
    const body = exampleCase();
    body.provisions.residence.buildingAssetId = body.assets[0].id;
    for (const { id } of body.assets) expect(findBrokenReference(removeAsset(body, id))).toBeNull();
  });
  it('端より先へは動かない', () => {
    const { persons } = base();
    expect(moveRow(persons, 'b', -1).map((person) => person.id)).toEqual(['b', 'a', 'c']);
    expect(moveRow(persons, 'a', -1)).toBe(persons);
  });
  it('組を決めると、同じ組の隣と入れ替わる', () => {
    const rows = [{ id: 'a', group: 1 }, { id: 'b', group: 2 }, { id: 'c', group: 1 }];
    const same = (row: { group: number }, moved: { group: number }) => row.group === moved.group;
    expect(moveRow(rows, 'a', 1, same).map((row) => row.id)).toEqual(['c', 'b', 'a']);
    expect(moveRow(rows, 'b', 1, same)).toBe(rows);
  });
});

describe('相続関係図', () => {
  const people = [
    relative('sp', 'spouse'), relative('c1', 'child'), relative('c2', 'child'), relative('g1', 'descendant', { parentPersonId: 'c1' }), relative('g2', 'descendant', { parentPersonId: 'c1' }),
    relative('gg', 'descendant', { parentPersonId: 'g2' }), relative('lost', 'descendant'), relative('f', 'parent', { parentPersonId: 'gf' }), relative('m', 'parent'), relative('gf', 'grandparent'),
    relative('s1', 'sibling'), relative('s2', 'sibling'), relative('n1', 'nephew', { parentPersonId: 's1' }), relative('n2', 'nephew', { parentPersonId: 's1' }), relative('n3', 'nephew', { parentPersonId: 's2' }),
  ];
  it('夫婦の二重線の中央から、1人の子へまっすぐ線が伸びる', () => {
    const tree = layoutFamily({ persons: [relative('sp', 'spouse'), relative('c', 'child')] });
    const pair = tree.lines.find((line) => line.double)!;
    const child = tree.nodes.find((node) => node.id === 'c')!;
    const center = (pair.points[0][0] + pair.points[1][0]) / 2;
    const line = tree.lines.find((entry) => !entry.double)!;
    expect(line.points[0]).toEqual([center, pair.points[0][1]]);
    expect(child.x + NODE.width / 2).toBe(center);
    expect(line.points.every(([x]) => x === center)).toBe(true);
  });
  it('子が複数いても共通の起点から分岐し、配偶者がいない場合は本人から伸びる', () => {
    const children = [relative('c1', 'child'), relative('c2', 'child'), relative('c3', 'child')];
    const tree = layoutFamily({ persons: [relative('sp', 'spouse'), ...children] });
    const pair = tree.lines.find((line) => line.double)!;
    const center = (pair.points[0][0] + pair.points[1][0]) / 2;
    for (const line of tree.lines.filter((entry) => !entry.double)) expect(line.points[0]).toEqual([center, pair.points[0][1]]);
    const single = layoutFamily({ persons: children });
    const testator = single.nodes.find((node) => node.id === '#testator')!;
    for (const line of single.lines) expect(line.points[0]).toEqual([testator.x + NODE.width / 2, testator.y + NODE.height]);
  });
  it.each([['全員', people], ['配偶者だけ', people.slice(0, 1)], ['だれもいない', []], ['父母と子', people.filter((person) => ['f', 'm', 'c1'].includes(person.id)).map((person) => ({ ...person, parentPersonId: null }))]])('%s: 全員が重ならずに図の中へ入る', (_name, persons) => {
    const tree = layoutFamily({ persons });
    expect(tree.nodes).toHaveLength(persons.length + 1);
    for (const node of tree.nodes) {
      expect(node.x >= 0 && node.y >= 0 && node.x + NODE.width <= tree.width && node.y + NODE.height <= tree.height).toBe(true);
      expect(tree.nodes.filter((other) => other !== node && other.y === node.y && Math.abs(other.x - node.x) < NODE.width)).toEqual([]);
    }
    expect(tree.lines.flatMap((line) => line.points).flat().every(Number.isFinite)).toBe(true);
  });
});

describe('財産目録のページ割り', () => {
  it('1ページに収まる財産は途中で切らず、番号は通しになる', () => {
    const assets = Array.from({ length: 12 }, (_, index) => asset(`p${index}`, 'land', 1));
    const pages = paginateInventory(assets);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((entry) => entry.number)).toEqual(assets.map((_, index) => index + 1));
    for (const page of pages) expect(page.flatMap((entry) => entry.lines).reduce((total, line) => total + rowsOf(line), 0)).toBeLessThanOrEqual(LINES_PER_PAGE);
  });
  it('1ページに収まらない財産は、続きとして次のページへ送る', () => {
    const pages = paginateInventory([asset('long', 'other', 1, { content: Array.from({ length: 60 }, (_, index) => `行${index}`).join('\n') })]);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1][0].continued).toBe(true);
  });
});

it('必要書類は、入力から要るものだけを出す', () => {
  const empty = emptyCaseBody();
  expect(requiredDocuments(empty, determineHeirs(empty))).toHaveLength(2);
  const body = exampleCase();
  expect(requiredDocuments(body, determineHeirs(body)).join()).toContain('不動産の登記事項証明書');
});
