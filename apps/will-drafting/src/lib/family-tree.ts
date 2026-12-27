import type { CaseBody, Person } from './schema';

/** 相続関係図の配置。遺言者の段を0として、上に父母・祖父母、下に子・孫を並べる。 */

export const NODE = { width: 144, height: 64, gapX: 24, gapY: 40 };
const STEP = NODE.width + NODE.gapX;

export interface TreeNode { id: string; person: Person | null; x: number; y: number; placeholder?: string }
export interface TreeLine { points: [number, number][]; double?: boolean; family?: string; dashed?: boolean }
export interface FamilyTree { nodes: TreeNode[]; lines: TreeLine[]; width: number; height: number }

export const RENUNCIATION_NOTICE = '相続放棄が相続開始後に成立したと想定した試算です。';

export function familyStatus(person: Person, persons: Person[]): string[] {
  const parent = person.relation === 'descendant' ? persons.find((entry) => entry.id === person.parentPersonId) : undefined;
  const beforeAdoption = parent?.adopted && parent.adoptedOn && person.birthDate && person.birthDate < parent.adoptedOn;
  return [person.simultaneousDeath ? '同時死亡' : person.deceased && '死亡', person.fetus && '胎児', person.dualQualification && '複数資格', person.excluded && '欠格・廃除', person.renounced && '放棄想定', person.adopted && '養子', person.otherParent && person.relation === 'child' && '前婚等', person.halfBlood && '半血', beforeAdoption && '縁組前出生'].filter((value): value is string => Boolean(value));
}

const TESTATOR = '#testator';
const OTHER_PARENT = '#testator-other-parent';

export function layoutFamily({ persons }: Pick<CaseBody, 'persons'>): FamilyTree {
  const relatives = persons.filter((person) => person.kind === 'relative');
  const of = (relation: Person['relation']) => relatives.filter((person) => person.relation === relation);
  const placed = new Map<string, { person: Person | null; column: number; row: number; placeholder?: string }>();
  const lines: { from: string; to: string }[] = [];
  let cursor = 0;

  /** 枝を左から順に置き、置いた枝の中央の列を返す */
  const place = (id: string, person: Person | null, row: number, children: Person[], extraColumns = 0): number => {
    const start = cursor;
    const columns = children.map((child) => {
      lines.push({ from: id, to: child.id });
      return place(child.id, child, row + 1, relatives.filter((entry) => entry.parentPersonId === child.id && (entry.relation === 'descendant' || entry.relation === 'nephew') && !placed.has(entry.id)));
    });
    const center = columns.length > 0 ? (columns[0] + columns[columns.length - 1]) / 2 : start;
    const coupleOffset = extraColumns > 0 ? 0.5 : 0;
    // 子が1人のときも夫婦の中央の真下へ置く。左側の別の枝とは重ねない。
    const shift = columns.length > 0 ? Math.max(0, start + coupleOffset - center) : 0;
    if (shift > 0) {
      for (const entry of placed.values()) if (entry.column >= start) entry.column += shift;
      cursor += shift;
    }
    const column = Math.max(start, center + shift - coupleOffset);
    placed.set(id, { person, column, row });
    cursor = Math.max(cursor, column + 1 + extraColumns);
    return column;
  };

  const siblings = of('sibling').filter((person) => !person.halfBlood);
  const halfSiblings = of('sibling').filter((person) => person.halfBlood);
  siblings.forEach((person) => place(person.id, person, 0, of('nephew').filter((entry) => entry.parentPersonId === person.id)));
  const spouses = of('spouse');
  // 前婚等の子の枝は遺言者の左、現在の配偶者との子の枝は夫婦の中央から伸ばす。
  const otherChildren = spouses.length ? of('child').filter((person) => person.otherParent) : [];
  otherChildren.forEach((person) => {
    lines.push({ from: OTHER_PARENT, to: person.id });
    place(person.id, person, 1, of('descendant').filter((entry) => entry.parentPersonId === person.id));
  });
  const testator = place(TESTATOR, null, 0, of('child').filter((person) => !otherChildren.includes(person)), spouses.length);
  spouses.forEach((person, index) => placed.set(person.id, { person, column: testator + 1 + index, row: 0 }));
  if (halfSiblings.length && of('parent').length === 2) cursor = Math.max(cursor, testator + 1.5);
  halfSiblings.forEach((person) => {
    const column = place(person.id, person, 0, of('nephew').filter((entry) => entry.parentPersonId === person.id));
    const id = `#half-${person.id}`;
    placed.set(id, { person: null, column, row: -1, placeholder: '遺言者と片親が共通' });
    lines.push({ from: id, to: person.id });
  });

  // 父母は、兄弟姉妹と遺言者のまん中の上。祖父母は、その子（父母）の上
  const parents = of('parent');
  const row0 = [...siblings.map((person) => placed.get(person.id)!.column), testator];
  const middle = (Math.min(...row0) + Math.max(...row0)) / 2;
  const grandparents = of('grandparent');
  parents.forEach((person, index) => {
    placed.set(person.id, { person, column: middle - (parents.length - 1) / 2 + index, row: -1 });
  });
  const unknownParents = '#unknown-parents';
  if (!parents.length && (siblings.length || grandparents.length)) {
    placed.set(unknownParents, { person: null, column: middle, row: -1, placeholder: '父母（未登録）' });
  }
  // 親への線が交差しないよう、登録された親子関係の真上に祖父母を置く。
  const unlinked = grandparents.filter((person) => !parents.some((parent) => parent.parentPersonId === person.id));
  const ancestorMarker = parents.length ? '#unlinked-ancestors' : unknownParents;
  if (unlinked.length && parents.length) {
    const start = Math.max(...[...placed.values()].filter((entry) => entry.row === -1).map((entry) => entry.column)) + 1;
    placed.set(ancestorMarker, { person: null, column: start + (unlinked.length - 1) / 2, row: -1, placeholder: '父母との関係未指定' });
  }
  const unlinkedStart = (placed.get(ancestorMarker)?.column ?? middle) - (unlinked.length - 1) / 2;
  for (const person of grandparents) {
    const children = parents.filter((parent) => parent.parentPersonId === person.id);
    const columns = children.map((parent) => placed.get(parent.id)!.column);
    const column = columns.length ? (columns[0] + columns[columns.length - 1]) / 2 : unlinkedStart + unlinked.indexOf(person);
    placed.set(person.id, { person, column, row: -2 });
    children.forEach((parent) => lines.push({ from: person.id, to: parent.id }));
  }
  if (parents.length || placed.has(unknownParents)) [...siblings.map((person) => person.id), TESTATOR].forEach((id) => lines.push({ from: parents[0]?.id ?? unknownParents, to: id }));

  // 未接続の親族も、登録されている親子関係は保ったまま別の枝として表示する。
  const remaining = relatives.filter((person) => !placed.has(person.id));
  const remainingIds = new Set(remaining.map((person) => person.id));
  const childrenOf = (id: string) => relatives.filter((person) => person.parentPersonId === id && !placed.has(person.id) && (person.relation === 'descendant' || person.relation === 'nephew'));
  remaining.filter((person) => !person.parentPersonId || !remainingIds.has(person.parentPersonId)).forEach((person) => {
    if (!placed.has(person.id)) place(person.id, person, person.relation === 'descendant' ? 2 : 1, childrenOf(person.id));
  });
  remaining.filter((person) => !placed.has(person.id)).forEach((person) => {
    placed.set(person.id, { person, column: cursor++, row: person.relation === 'descendant' ? 2 : 1 });
  });

  const all = [...placed.values()];
  const left = Math.min(...all.map((entry) => entry.column));
  const topRow = Math.min(...all.map((entry) => entry.row));
  const x = (column: number) => (column - left) * STEP;
  const y = (row: number) => (row - topRow) * (NODE.height + NODE.gapY);
  const at = (id: string) => { const { column, row } = placed.get(id)!; return { x: x(column), y: y(row) }; };
  // 各親の幹と横線を1本ずつ作り、子・孫の線を重ねて描かない。
  const connections = new Map<string, string[]>();
  for (const { from, to } of lines) connections.set(from, [...(connections.get(from) ?? []), to]);
  const connect = (from: string, children: string[]): TreeLine[] => {
    const a = at(from === OTHER_PARENT ? TESTATOR : from);
    const partner = from === TESTATOR ? spouses[0] : parents.length === 2 && from === parents[0].id ? parents[1] : undefined;
    const startX = partner ? (a.x + NODE.width + at(partner.id).x) / 2 : a.x + NODE.width / 2;
    const startY = partner ? a.y + NODE.height / 2 : a.y + NODE.height;
    const ends = children.map((id) => { const b = at(id); return { x: b.x + NODE.width / 2, y: b.y }; });
    // 前婚等の枝と現在の夫婦の枝は、横線の端同士も接触させない。
    const half = ends[0].y - NODE.gapY * (from === OTHER_PARENT ? 0.75 : 0.5);
    const line = (points: TreeLine['points']): TreeLine => ({ points, family: from, dashed: Boolean(placed.get(from)?.placeholder) });
    if (ends.length === 1) {
      const b = ends[0];
      return [line(startX === b.x ? [[startX, startY], [b.x, b.y]] : [[startX, startY], [startX, half], [b.x, half], [b.x, b.y]])];
    }
    const left = Math.min(startX, ...ends.map((b) => b.x));
    const right = Math.max(startX, ...ends.map((b) => b.x));
    return [
      line([[startX, startY], [startX, half]]),
      line([[left, half], [right, half]]),
      ...ends.map((b) => line([[b.x, half], [b.x, b.y]])),
    ];
  };
  const pair = (leftId: string, rightId: string): TreeLine => {
    const a = at(leftId), b = at(rightId);
    return { points: [[a.x + NODE.width, a.y + NODE.height / 2], [b.x, b.y + NODE.height / 2]], double: true };
  };
  // 祖父母と父母の具体的な親子関係が未指定の場合は、共通の案内へ破線でまとめる。
  const unknownAncestors: TreeLine[] = [];
  if (unlinked.length) {
    const marker = at(ancestorMarker);
    const endX = marker.x + NODE.width / 2;
    const half = marker.y - NODE.gapY / 2;
    const starts = unlinked.map((person) => { const node = at(person.id); return node.x + NODE.width / 2; });
    const line = (points: TreeLine['points']): TreeLine => ({ points, family: ancestorMarker, dashed: true });
    unknownAncestors.push(...starts.map((startX) => line([[startX, marker.y - NODE.gapY], [startX, half]])));
    if (starts.length > 1) unknownAncestors.push(line([[starts[0], half], [starts.at(-1)!, half]]));
    unknownAncestors.push(line([[endX, half], [endX, marker.y]]));
  }
  return {
    nodes: [...placed].map(([id, { person, placeholder }]) => ({ id, person, placeholder, ...at(id) })),
    lines: [
      ...[...connections].flatMap(([from, children]) => connect(from, children)),
      ...unknownAncestors,
      ...(spouses.length > 0 ? [pair(TESTATOR, spouses[0].id)] : []),
      ...(parents.length === 2 ? [pair(parents[0].id, parents[1].id)] : []),
    ],
    width: Math.max(...all.map((entry) => x(entry.column))) + NODE.width,
    height: Math.max(...all.map((entry) => y(entry.row))) + NODE.height,
  };
}

/** 紙面の実寸に合わせ、文字を縮小せずに表示できる範囲。SVG外枠4px分も見込む。 */
export const FAMILY_PRINT_LIMITS = {
  portrait: { width: 668, height: 810 },
  landscape: { width: 1026, height: 570 },
} as const;

type DiagramLimit = { width: number; height: number };
export interface FamilyDiagramPanel { tree: FamilyTree; personIds: string[] }

/**
 * 枝ごとの親子関係を保って分割する。長い枝は前のページの末尾の人を次にも載せる。
 * 相続人の判定・割合は分割前の案件全体を使う。
 */
export function familyDiagramPanels(body: Pick<CaseBody, 'persons'>, limit: DiagramLimit): FamilyDiagramPanel[] {
  const relatives = body.persons.filter((person) => person.kind === 'relative');
  const byId = new Map(relatives.map((person) => [person.id, person]));
  const spouse = relatives.find((person) => person.relation === 'spouse');
  const parents = relatives.filter((person) => person.relation === 'parent');
  const make = (ids: ReadonlySet<string>): FamilyDiagramPanel => {
    const persons = relatives.filter((person) => ids.has(person.id));
    return { tree: layoutFamily({ persons }), personIds: persons.map((person) => person.id) };
  };
  const fits = (panel: FamilyDiagramPanel) => panel.tree.width <= limit.width && panel.tree.height <= limit.height;
  const entire = make(new Set(byId.keys()));
  if (fits(entire)) return [entire];

  // 各葉から親までの経路を、登録順に作る。葉の経路を集めれば全員と親子のつながりを網羅する。
  const parentIds = new Set(relatives.flatMap((person) => person.parentPersonId && byId.has(person.parentPersonId) ? [person.parentPersonId] : []));
  const columns = new Map(entire.tree.nodes.map((node) => [node.id, node.x]));
  const leafPaths = relatives.filter((person) => !parentIds.has(person.id)).sort((a, b) => (columns.get(a.id) ?? 0) - (columns.get(b.id) ?? 0)).map((leaf) => {
    const path: Person[] = [];
    let person: Person | undefined = leaf;
    const seen = new Set<string>();
    while (person && !seen.has(person.id)) {
      seen.add(person.id);
      path.unshift(person);
      person = person.parentPersonId ? byId.get(person.parentPersonId) : undefined;
    }
    return path;
  });
  const units: Set<string>[] = [];
  /** 1枚に入る系統は、途中で分けない。大きな系統だけ次の世代の枝で分ける。 */
  const groupPaths = (paths: Person[][], depth: number) => {
    const groups = new Map<string, Person[][]>();
    for (const path of paths) {
      const key = (path[depth] ?? path.at(-1)!).id;
      groups.set(key, [...(groups.get(key) ?? []), path]);
    }
    return [...groups.values()];
  };
  const splitPaths = (paths: Person[][], depth: number, context: ReadonlySet<string>) => {
    const ids = new Set([...context, ...paths.flatMap((path) => path.map((person) => person.id))]);
    if (fits(make(ids))) { units.push(ids); return; }
    if (paths.length > 1) {
      for (const branch of groupPaths(paths, depth + 1)) splitPaths(branch, depth + 1, context);
      return;
    }
    // 1本の経路が高さの上限を超える場合は、最後の親を次にも載せる。
    const path = paths[0];
    const slice = (start: number, end: number) => new Set([...context, ...path.slice(start, end).map((person) => person.id)]);
    let start = 0;
    while (start < path.length) {
      let end = Math.min(start + 2, path.length);
      while (end < path.length && fits(make(slice(start, end + 1)))) end++;
      units.push(slice(start, end));
      if (end === path.length) break;
      start = end - 1;
    }
  };
  for (const paths of groupPaths(leafPaths, 0)) {
    const context = new Set<string>(spouse ? [spouse.id] : []);
    if (['sibling', 'parent', 'grandparent'].includes(paths[0][0].relation ?? '') && parents.length <= 2) parents.forEach((person) => context.add(person.id));
    splitPaths(paths, 0, context);
  }

  const panels: FamilyDiagramPanel[] = [];
  let current = new Set<string>();
  for (const unit of units) {
    const next = new Set([...current, ...unit]);
    if (current.size > 0 && !fits(make(next))) {
      panels.push(make(current));
      current = new Set(unit);
    } else current = next;
  }
  if (current.size > 0) panels.push(make(current));
  return panels.length > 0 ? panels : [entire];
}
