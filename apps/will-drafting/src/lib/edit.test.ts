import { describe, expect, it } from 'vitest';
import { determineHeirs } from './heirs';
import { requiredDocuments } from './documents';
import { droppedByWhole, moveRow, personUses, removeAsset, removePerson, setAssetMode, setShareAmount, setWholeMode, toggleAssetShare } from './edit';
import { FAMILY_PRINT_LIMITS, familyDiagramPanels, layoutFamily, NODE, type FamilyTree } from './family-tree';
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
    const center = (pair.points[0][1] + pair.points[1][1]) / 2;
    const line = tree.lines.find((entry) => !entry.double)!;
    expect(line.points[0]).toEqual([pair.points[0][0], center]);
    expect(child.y + NODE.height / 2).toBe(center);
    expect(line.points.every(([, y]) => y === center)).toBe(true);
  });
  it('子が複数いても共通の起点から分岐し、配偶者がいない場合は本人から伸びる', () => {
    const children = [relative('c1', 'child'), relative('c2', 'child'), relative('c3', 'child')];
    const tree = layoutFamily({ persons: [relative('sp', 'spouse'), ...children] });
    const pair = tree.lines.find((line) => line.double)!;
    const center = (pair.points[0][1] + pair.points[1][1]) / 2;
    const lines = tree.lines.filter((entry) => !entry.double);
    expect(lines).toHaveLength(children.length + 2);
    expect(lines[0].points[0]).toEqual([pair.points[0][0], center]);
    const single = layoutFamily({ persons: children });
    const testator = single.nodes.find((node) => node.id === '#testator')!;
    expect(single.lines[0].points[0]).toEqual([testator.x + NODE.width, testator.y + NODE.height / 2]);
  });
  it('世代は左から右、子は登録順に上から下、配偶者は遺言者の下に並び、子が増えても幅は変わらない', () => {
    const at = (tree: FamilyTree, id: string) => tree.nodes.find((node) => node.id === id)!;
    const tree = layoutFamily({ persons: people });
    const generations = ['gf', 'f', '#testator', 'c1', 'g1', 'gg'].map((id) => at(tree, id).x);
    expect(generations).toEqual([...generations].sort((a, b) => a - b));
    expect(new Set(generations).size).toBe(generations.length);
    expect(at(tree, 'sp').x).toBe(at(tree, '#testator').x);
    expect(at(tree, 'sp').y).toBeGreaterThan(at(tree, '#testator').y);
    expect(at(tree, 'c2').y).toBeGreaterThan(at(tree, 'c1').y);
    const withChildren = (count: number) => layoutFamily({ persons: [relative('sp', 'spouse'), ...Array.from({ length: count }, (_, i) => relative(`k${i}`, 'child'))] });
    expect(withChildren(6).width).toBe(withChildren(1).width);
  });
  const many = [
    relative('sp', 'spouse'),
    ...Array.from({ length: 6 }, (_, i) => relative(`c${i}`, 'child', { deceased: i === 1 || i === 3 })),
    ...Array.from({ length: 18 }, (_, i) => relative(`g${i}`, 'descendant', { parentPersonId: `c${Math.floor(i / 3)}`, deceased: i === 3 })),
    ...Array.from({ length: 3 }, (_, i) => relative(`gg${i}`, 'descendant', { parentPersonId: 'g3' })),
  ];
  function expectNoOverlappingBranches(tree: FamilyTree) {
    const segments = tree.lines.filter((line) => !line.double).flatMap((line) => line.points.slice(1).map((b, i) => {
      const a = line.points[i];
      return { family: line.family, horizontal: a[1] === b[1], x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
    }));
    for (const [i, a] of segments.entries()) for (const b of segments.slice(i + 1)) {
      if (a.horizontal && b.horizontal && a.y0 === b.y0) expect(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)).toBeLessThanOrEqual(0);
      if (!a.horizontal && !b.horizontal && a.x0 === b.x0) expect(Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)).toBeLessThanOrEqual(0);
      if (a.family !== b.family && a.horizontal !== b.horizontal) {
        const h = a.horizontal ? a : b, v = a.horizontal ? b : a;
        expect(h.x0 < v.x0 && v.x0 < h.x1 && v.y0 < h.y0 && h.y0 < v.y1).toBe(false);
      }
    }
  }
  it('前婚等の子は遺言者本人から、現在の配偶者との子は夫婦の中央から分岐する', () => {
    const persons = [relative('sp', 'spouse'), relative('old1', 'child', { otherParent: true }), relative('old2', 'child', { otherParent: true, deceased: true }), relative('grand', 'descendant', { parentPersonId: 'old2' }), relative('new1', 'child'), relative('new2', 'child', { adopted: true })];
    const tree = layoutFamily({ persons });
    const testator = tree.nodes.find((node) => node.id === '#testator')!;
    const pair = tree.lines.find((line) => line.double)!;
    const old = tree.lines.find((line) => line.family === '#testator-other-parent')!;
    const current = tree.lines.find((line) => line.family === '#testator')!;
    expect(old.points[0]).toEqual([testator.x + NODE.width, testator.y + NODE.height / 2]);
    expect(current.points[0]).toEqual([pair.points[0][0], (pair.points[0][1] + pair.points[1][1]) / 2]);
    const verticalX = (family: string) => tree.lines.filter((line) => line.family === family).flatMap((line) => line.points.slice(1).flatMap((point, i) => point[0] === line.points[i][0] ? [point[0]] : []));
    expect(verticalX('#testator-other-parent').some((x) => verticalX('#testator').includes(x))).toBe(false);
    expectNoOverlappingBranches(tree);
    for (const limit of Object.values(FAMILY_PRINT_LIMITS)) {
      const panels = familyDiagramPanels({ persons }, limit);
      expect(new Set(panels.flatMap((panel) => panel.personIds))).toEqual(new Set(persons.map((person) => person.id)));
      for (const panel of panels) {
        expect(panel.tree.width).toBeLessThanOrEqual(limit.width);
        expectNoOverlappingBranches(panel.tree);
      }
    }
  });
  it('父母が未登録でも兄弟姉妹と遺言者は共通の親からつながる', () => {
    const persons = [relative('s1', 'sibling'), relative('s2', 'sibling', { deceased: true }), relative('n1', 'nephew', { parentPersonId: 's2' }), relative('n2', 'nephew', { parentPersonId: 's2' })];
    const tree = layoutFamily({ persons });
    const parent = tree.nodes.find((node) => node.placeholder === '父母（未登録）')!;
    expect(tree.lines.filter((line) => line.family === parent.id).every((line) => line.dashed)).toBe(true);
    for (const id of ['s1', 's2', '#testator']) {
      const child = tree.nodes.find((node) => node.id === id)!;
      expect(tree.lines.some((line) => line.family === parent.id && line.points.at(-1)?.join() === [child.x, child.y + NODE.height / 2].join())).toBe(true);
    }
    expectNoOverlappingBranches(tree);
  });
  it('祖父母だけでも未登録の父母を経由し、父母が登録済みなら未指定の関係を区別する', () => {
    const grandparents = [relative('gf', 'grandparent'), relative('gm', 'grandparent')];
    const only = layoutFamily({ persons: grandparents });
    expect(only.nodes.some((node) => node.placeholder === '父母（未登録）')).toBe(true);
    expect(only.lines.every((line) => line.dashed)).toBe(true);
    expectNoOverlappingBranches(only);
    const persons = [...grandparents, relative('f', 'parent', { parentPersonId: 'gf' }), relative('m', 'parent')];
    const tree = layoutFamily({ persons });
    expect(tree.nodes.some((node) => node.placeholder === '父母との関係未指定')).toBe(true);
    expect(tree.lines.some((line) => line.family === 'gf' && !line.dashed)).toBe(true);
    expectNoOverlappingBranches(tree);
  });
  it('片親が共通の兄弟姉妹は父母の二重線と別に明示し、印刷でも枝を維持する', () => {
    const persons = [relative('f', 'parent'), relative('m', 'parent'), relative('s', 'sibling'), relative('h', 'sibling', { halfBlood: true, deceased: true }), relative('n', 'nephew', { parentPersonId: 'h' })];
    const tree = layoutFamily({ persons });
    const half = tree.nodes.find((node) => node.placeholder === '遺言者と片親が共通')!;
    expect(tree.lines.some((line) => line.family === half.id && line.dashed)).toBe(true);
    expectNoOverlappingBranches(tree);
    for (const limit of Object.values(FAMILY_PRINT_LIMITS)) {
      const panels = familyDiagramPanels({ persons }, limit);
      expect(panels.some((panel) => panel.personIds.includes('h') && panel.personIds.includes('n'))).toBe(true);
      for (const panel of panels) {
        expect(panel.tree.width).toBeLessThanOrEqual(limit.width);
        expectNoOverlappingBranches(panel.tree);
      }
    }
  });
  it('子6人・孫18人・ひ孫3人の各枝が、別の枝と重ならない', () => {
    const tree = layoutFamily({ persons: many });
    expect(tree.nodes).toHaveLength(many.length + 1);
    expectNoOverlappingBranches(tree);
    for (const person of many.filter((person) => person.parentPersonId)) {
      const node = tree.nodes.find((entry) => entry.id === person.id)!;
      expect(tree.lines.some((line) => line.family === person.parentPersonId && line.points.at(-1)?.[0] === node.x && line.points.at(-1)?.[1] === node.y + NODE.height / 2)).toBe(true);
    }
  });
  it.each(Object.values(FAMILY_PRINT_LIMITS))('印刷用に分割しても全員と各親子の接続を保持する (%o)', (limit) => {
    const panels = familyDiagramPanels({ persons: many }, limit);
    expect(panels.length).toBeGreaterThan(1);
    expect(new Set(panels.flatMap((panel) => panel.personIds))).toEqual(new Set(many.map((person) => person.id)));
    for (const panel of panels) {
      expect(panel.tree.width).toBeLessThanOrEqual(limit.width);
      expect(panel.tree.height).toBeLessThanOrEqual(limit.height);
      expectNoOverlappingBranches(panel.tree);
    }
    for (const person of many.filter((person) => person.parentPersonId)) {
      expect(panels.some(({ tree }) => {
        const node = tree.nodes.find((entry) => entry.id === person.id);
        return node && tree.lines.some((line) => line.family === person.parentPersonId && line.points.at(-1)?.[0] === node.x && line.points.at(-1)?.[1] === node.y + NODE.height / 2);
      })).toBe(true);
    }
  });
  it('横向き印刷では1枚に収まる子・孫・ひ孫の系統をまとめて載せる', () => {
    const panels = familyDiagramPanels({ persons: many }, FAMILY_PRINT_LIMITS.landscape);
    for (let i = 0; i < 6; i++) {
      const ids = [`c${i}`, ...Array.from({ length: 3 }, (_, j) => `g${i * 3 + j}`), ...(i === 1 ? ['gg0', 'gg1', 'gg2'] : [])];
      expect(panels.some((panel) => ids.every((id) => panel.personIds.includes(id)))).toBe(true);
    }
  });
  it('世代が深い場合も、前ページの親を引き継いで分割する', () => {
    const persons = [relative('sp', 'spouse'), relative('c', 'child'), ...Array.from({ length: 15 }, (_, i) => relative(`d${i}`, 'descendant', { parentPersonId: i ? `d${i-1}` : 'c' }))];
    const panels = familyDiagramPanels({ persons }, FAMILY_PRINT_LIMITS.landscape);
    expect(panels.length).toBeGreaterThan(1);
    for (const panel of panels) expect(panel.tree.width).toBeLessThanOrEqual(FAMILY_PRINT_LIMITS.landscape.width);
    for (const person of persons.filter((person) => person.parentPersonId)) expect(panels.some((panel) => panel.personIds.includes(person.id) && panel.personIds.includes(person.parentPersonId!))).toBe(true);
  });
  it.each([['全員', people], ['配偶者だけ', people.slice(0, 1)], ['だれもいない', []], ['父母と子', people.filter((person) => ['f', 'm', 'c1'].includes(person.id)).map((person) => ({ ...person, parentPersonId: null }))]])('%s: 全員が重ならずに図の中へ入る', (_name, persons) => {
    const tree = layoutFamily({ persons });
    expect(tree.nodes).toHaveLength(persons.length + 1);
    for (const node of tree.nodes) {
      expect(node.x >= 0 && node.y >= 0 && node.x + NODE.width <= tree.width && node.y + NODE.height <= tree.height).toBe(true);
      expect(tree.nodes.filter((other) => other !== node && Math.abs(other.y - node.y) < NODE.height && Math.abs(other.x - node.x) < NODE.width)).toEqual([]);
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
