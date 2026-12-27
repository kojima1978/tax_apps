import type { CaseBody, Person } from './schema';

/** 相続関係図の配置。遺言者の段を0として、上に父母・祖父母、下に子・孫を並べる。 */

export const NODE = { width: 128, height: 46, gapX: 14, gapY: 34 };
const STEP = NODE.width + NODE.gapX;

export interface TreeNode { id: string; person: Person | null; x: number; y: number }
export interface TreeLine { points: [number, number][]; double?: boolean }
export interface FamilyTree { nodes: TreeNode[]; lines: TreeLine[]; width: number; height: number }

const TESTATOR = '#testator';

export function layoutFamily({ persons }: Pick<CaseBody, 'persons'>): FamilyTree {
  const relatives = persons.filter((person) => person.kind === 'relative');
  const of = (relation: Person['relation']) => relatives.filter((person) => person.relation === relation);
  const placed = new Map<string, { person: Person | null; column: number; row: number }>();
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

  const siblings = of('sibling');
  siblings.forEach((person) => place(person.id, person, 0, of('nephew').filter((entry) => entry.parentPersonId === person.id)));
  const spouses = of('spouse');
  const testator = place(TESTATOR, null, 0, of('child'), spouses.length);
  spouses.forEach((person, index) => placed.set(person.id, { person, column: testator + 1 + index, row: 0 }));

  // 父母は、兄弟姉妹と遺言者のまん中の上。祖父母は、その子（父母）の上
  const parents = of('parent');
  const row0 = [...siblings.map((person) => placed.get(person.id)!.column), testator];
  const middle = (Math.min(...row0) + Math.max(...row0)) / 2;
  const grandparents = of('grandparent');
  let upper = middle - (parents.length - 1) / 2;
  parents.forEach((person) => { placed.set(person.id, { person, column: upper, row: -1 }); upper += Math.max(1, grandparents.filter((entry) => person.parentPersonId === entry.id).length); });
  let top = middle - (grandparents.length - 1) / 2;
  grandparents.forEach((person) => {
    placed.set(person.id, { person, column: top, row: -2 });
    parents.filter((parent) => parent.parentPersonId === person.id).forEach((parent) => lines.push({ from: person.id, to: parent.id }));
    top += 1;
  });
  if (parents.length > 0) [...siblings.map((person) => person.id), TESTATOR].forEach((id) => lines.push({ from: parents[0].id, to: id }));

  // 親を選んでいない孫・甥姪も、消えたように見えないよう右端に出す
  relatives.filter((person) => !placed.has(person.id)).forEach((person) => {
    placed.set(person.id, { person, column: cursor, row: person.relation === 'descendant' ? 2 : 1 });
    cursor += 1;
  });

  const all = [...placed.values()];
  const left = Math.min(...all.map((entry) => entry.column));
  const topRow = Math.min(...all.map((entry) => entry.row));
  const x = (column: number) => (column - left) * STEP;
  const y = (row: number) => (row - topRow) * (NODE.height + NODE.gapY);
  const at = (id: string) => { const { column, row } = placed.get(id)!; return { x: x(column), y: y(row) }; };
  const connect = ({ from, to }: { from: string; to: string }): TreeLine => {
    const a = at(from), b = at(to);
    // 夫婦の二重線の中央を子への枝の起点にする。片親なら本人の枠の下から伸ばす。
    const partner = from === TESTATOR ? spouses[0] : parents.length === 2 && from === parents[0].id ? parents[1] : undefined;
    const startX = partner ? (a.x + NODE.width + at(partner.id).x) / 2 : a.x + NODE.width / 2;
    const startY = partner ? a.y + NODE.height / 2 : a.y + NODE.height;
    const half = b.y - NODE.gapY / 2;
    return { points: [[startX, startY], [startX, half], [b.x + NODE.width / 2, half], [b.x + NODE.width / 2, b.y]] };
  };
  const pair = (leftId: string, rightId: string): TreeLine => {
    const a = at(leftId), b = at(rightId);
    return { points: [[a.x + NODE.width, a.y + NODE.height / 2], [b.x, b.y + NODE.height / 2]], double: true };
  };
  return {
    nodes: [...placed].map(([id, { person }]) => ({ id, person, ...at(id) })),
    lines: [
      ...lines.map(connect),
      ...(spouses.length > 0 ? [pair(TESTATOR, spouses[0].id)] : []),
      ...(parents.length === 2 ? [pair(parents[0].id, parents[1].id)] : []),
    ],
    width: Math.max(...all.map((entry) => x(entry.column))) + NODE.width,
    height: Math.max(...all.map((entry) => y(entry.row))) + NODE.height,
  };
}
