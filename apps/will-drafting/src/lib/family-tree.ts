import type { CaseBody, Person } from './schema';

/**
 * 相続関係図の配置。左から右へ、祖父母・父母・遺言者・子・孫の順に世代（generation）を並べる。
 * 同じ世代の人は縦の位置（lane）をずらして上から下へ並べ、配偶者は遺言者の下に置く。
 */

export const NODE = { width: 144, height: 64, gapX: 30, gapY: 20 };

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
  const placed = new Map<string, { person: Person | null; lane: number; generation: number; placeholder?: string }>();
  const lines: { from: string; to: string }[] = [];
  let cursor = 0;

  /** 枝を上から順に置き、置いた枝の中央の位置を返す */
  const place = (id: string, person: Person | null, generation: number, children: Person[], extraLanes = 0): number => {
    const start = cursor;
    const lanes = children.map((child) => {
      lines.push({ from: id, to: child.id });
      return place(child.id, child, generation + 1, relatives.filter((entry) => entry.parentPersonId === child.id && (entry.relation === 'descendant' || entry.relation === 'nephew') && !placed.has(entry.id)));
    });
    const center = lanes.length > 0 ? (lanes[0] + lanes[lanes.length - 1]) / 2 : start;
    const coupleOffset = extraLanes > 0 ? 0.5 : 0;
    // 子が1人のときも夫婦の中央の真横へ置く。上側の別の枝とは重ねない。
    const shift = lanes.length > 0 ? Math.max(0, start + coupleOffset - center) : 0;
    if (shift > 0) {
      for (const entry of placed.values()) if (entry.lane >= start) entry.lane += shift;
      cursor += shift;
    }
    const lane = Math.max(start, center + shift - coupleOffset);
    placed.set(id, { person, lane, generation });
    cursor = Math.max(cursor, lane + 1 + extraLanes);
    return lane;
  };

  const siblings = of('sibling').filter((person) => !person.halfBlood);
  const halfSiblings = of('sibling').filter((person) => person.halfBlood);
  siblings.forEach((person) => place(person.id, person, 0, of('nephew').filter((entry) => entry.parentPersonId === person.id)));
  const spouses = of('spouse');
  // 前婚等の子の枝は遺言者の上、現在の配偶者との子の枝は夫婦の中央から伸ばす。
  const otherChildren = spouses.length ? of('child').filter((person) => person.otherParent) : [];
  otherChildren.forEach((person) => {
    lines.push({ from: OTHER_PARENT, to: person.id });
    place(person.id, person, 1, of('descendant').filter((entry) => entry.parentPersonId === person.id));
  });
  const testator = place(TESTATOR, null, 0, of('child').filter((person) => !otherChildren.includes(person)), spouses.length);
  spouses.forEach((person, index) => placed.set(person.id, { person, lane: testator + 1 + index, generation: 0 }));
  if (halfSiblings.length && of('parent').length === 2) cursor = Math.max(cursor, testator + 1.5);
  halfSiblings.forEach((person) => {
    const lane = place(person.id, person, 0, of('nephew').filter((entry) => entry.parentPersonId === person.id));
    const id = `#half-${person.id}`;
    placed.set(id, { person: null, lane, generation: -1, placeholder: '遺言者と片親が共通' });
    lines.push({ from: id, to: person.id });
  });

  // 父母は、兄弟姉妹と遺言者のまん中の左。祖父母は、その子（父母）の左
  const parents = of('parent');
  const sameGeneration = [...siblings.map((person) => placed.get(person.id)!.lane), testator];
  const middle = (Math.min(...sameGeneration) + Math.max(...sameGeneration)) / 2;
  const grandparents = of('grandparent');
  parents.forEach((person, index) => {
    placed.set(person.id, { person, lane: middle - (parents.length - 1) / 2 + index, generation: -1 });
  });
  const unknownParents = '#unknown-parents';
  if (!parents.length && (siblings.length || grandparents.length)) {
    placed.set(unknownParents, { person: null, lane: middle, generation: -1, placeholder: '父母（未登録）' });
  }
  // 親への線が交差しないよう、登録された親子関係の真横に祖父母を置く。
  const unlinked = grandparents.filter((person) => !parents.some((parent) => parent.parentPersonId === person.id));
  const ancestorMarker = parents.length ? '#unlinked-ancestors' : unknownParents;
  if (unlinked.length && parents.length) {
    const start = Math.max(...[...placed.values()].filter((entry) => entry.generation === -1).map((entry) => entry.lane)) + 1;
    placed.set(ancestorMarker, { person: null, lane: start + (unlinked.length - 1) / 2, generation: -1, placeholder: '父母との関係未指定' });
  }
  const unlinkedStart = (placed.get(ancestorMarker)?.lane ?? middle) - (unlinked.length - 1) / 2;
  for (const person of grandparents) {
    const children = parents.filter((parent) => parent.parentPersonId === person.id);
    const lanes = children.map((parent) => placed.get(parent.id)!.lane);
    const lane = lanes.length ? (lanes[0] + lanes[lanes.length - 1]) / 2 : unlinkedStart + unlinked.indexOf(person);
    placed.set(person.id, { person, lane, generation: -2 });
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
    placed.set(person.id, { person, lane: cursor++, generation: person.relation === 'descendant' ? 2 : 1 });
  });

  const all = [...placed.values()];
  const firstLane = Math.min(...all.map((entry) => entry.lane));
  const firstGeneration = Math.min(...all.map((entry) => entry.generation));
  const x = (generation: number) => (generation - firstGeneration) * (NODE.width + NODE.gapX);
  const y = (lane: number) => (lane - firstLane) * (NODE.height + NODE.gapY);
  const at = (id: string) => { const { lane, generation } = placed.get(id)!; return { x: x(generation), y: y(lane) }; };
  // 各親の幹と縦線を1本ずつ作り、子・孫の線を重ねて描かない。
  const connections = new Map<string, string[]>();
  for (const { from, to } of lines) connections.set(from, [...(connections.get(from) ?? []), to]);
  const connect = (from: string, children: string[]): TreeLine[] => {
    const a = at(from === OTHER_PARENT ? TESTATOR : from);
    const partner = from === TESTATOR ? spouses[0] : parents.length === 2 && from === parents[0].id ? parents[1] : undefined;
    const startX = partner ? a.x + NODE.width / 2 : a.x + NODE.width;
    const startY = partner ? (a.y + NODE.height + at(partner.id).y) / 2 : a.y + NODE.height / 2;
    const ends = children.map((id) => { const b = at(id); return { x: b.x, y: b.y + NODE.height / 2 }; });
    // 前婚等の枝と現在の夫婦の枝は、縦線の端同士も接触させない。
    const half = ends[0].x - NODE.gapX * (from === OTHER_PARENT ? 0.75 : 0.5);
    const line = (points: TreeLine['points']): TreeLine => ({ points, family: from, dashed: Boolean(placed.get(from)?.placeholder) });
    if (ends.length === 1) {
      const b = ends[0];
      return [line(startY === b.y ? [[startX, startY], [b.x, b.y]] : [[startX, startY], [half, startY], [half, b.y], [b.x, b.y]])];
    }
    const top = Math.min(startY, ...ends.map((b) => b.y));
    const bottom = Math.max(startY, ...ends.map((b) => b.y));
    return [
      line([[startX, startY], [half, startY]]),
      line([[half, top], [half, bottom]]),
      ...ends.map((b) => line([[half, b.y], [b.x, b.y]])),
    ];
  };
  const pair = (upperId: string, lowerId: string): TreeLine => {
    const a = at(upperId), b = at(lowerId);
    return { points: [[a.x + NODE.width / 2, a.y + NODE.height], [b.x + NODE.width / 2, b.y]], double: true };
  };
  // 祖父母と父母の具体的な親子関係が未指定の場合は、共通の案内へ破線でまとめる。
  const unknownAncestors: TreeLine[] = [];
  if (unlinked.length) {
    const marker = at(ancestorMarker);
    const endY = marker.y + NODE.height / 2;
    const half = marker.x - NODE.gapX / 2;
    const starts = unlinked.map((person) => at(person.id).y + NODE.height / 2);
    const line = (points: TreeLine['points']): TreeLine => ({ points, family: ancestorMarker, dashed: true });
    unknownAncestors.push(...starts.map((startY) => line([[marker.x - NODE.gapX, startY], [half, startY]])));
    if (starts.length > 1) unknownAncestors.push(line([[half, starts[0]], [half, starts.at(-1)!]]));
    unknownAncestors.push(line([[half, endY], [marker.x, endY]]));
  }
  return {
    nodes: [...placed].map(([id, { person, placeholder }]) => ({ id, person, placeholder, ...at(id) })),
    lines: [
      ...[...connections].flatMap(([from, children]) => connect(from, children)),
      ...unknownAncestors,
      ...(spouses.length > 0 ? [pair(TESTATOR, spouses[0].id)] : []),
      ...(parents.length === 2 ? [pair(parents[0].id, parents[1].id)] : []),
    ],
    width: Math.max(...all.map((entry) => x(entry.generation))) + NODE.width,
    height: Math.max(...all.map((entry) => y(entry.lane))) + NODE.height,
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
  const positions = new Map(entire.tree.nodes.map((node) => [node.id, node.y]));
  const leafPaths = relatives.filter((person) => !parentIds.has(person.id)).sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0)).map((leaf) => {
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
    // 1本の経路が幅の上限を超える場合は、最後の親を次にも載せる。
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
