// 操作履歴の「変更前→変更後」を、人が読める差分の行へ組み直す

export type FlatValue = string | number | boolean | null;
/** movedFrom があれば「並びだけ変わった」行（before・after はその要素の見出しの文） */
export type DiffRow = { path: string; before: FlatValue | undefined; after: FlatValue | undefined; movedFrom?: number };

const flatten = (value: unknown, prefix = '', output = new Map<string, FlatValue>()): Map<string, FlatValue> => {
  if (value === null || typeof value !== 'object') {
    output.set(prefix || '値', value as FlatValue);
    return output;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) output.set(prefix || '値', '[]');
    value.forEach((item, index) => flatten(item, `${prefix}[${index + 1}]`, output));
    return output;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) output.set(prefix || '値', '{}');
  entries.forEach(([key, item]) => flatten(item, prefix ? `${prefix}.${key}` : key, output));
  return output;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const keyOf = (value: unknown) => JSON.stringify(value);

/** 要素の見出し: 文字列ならそのもの、オブジェクトなら最初の文字列の値（委任事項なら文面） */
const summaryOf = (item: unknown): string => {
  if (typeof item === 'string') return item;
  if (isRecord(item)) {
    const text = Object.values(item).find((value) => typeof value === 'string' && value !== '');
    if (typeof text === 'string') return text;
  }
  return keyOf(item);
};

type ArrayOp = { kind: 'equal' | 'delete' | 'insert'; index: number; gap: number };

/** 最長共通部分列で並べ、残った削除・挿入を「間の区切り（gap）」ごとに返す（同点なら変更前の要素を外す＝その要素が後ろへ動いたと読む） */
const alignArrays = (before: unknown[], after: unknown[]): ArrayOp[] => {
  const a = before.map(keyOf);
  const b = after.map(keyOf);
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const ops: ArrayOp[] = [];
  let gap = 0;
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      ops.push({ kind: 'equal', index: j, gap });
      gap += 1;
      i += 1;
      j += 1;
    } else if (j < b.length && (i >= a.length || lcs[i][j + 1] > lcs[i + 1][j])) {
      ops.push({ kind: 'insert', index: j, gap });
      j += 1;
    } else {
      ops.push({ kind: 'delete', index: i, gap });
      i += 1;
    }
  }
  return ops;
};

const joinPath = (path: string, key: string) => (path ? `${path}.${key}` : key);

/** 見出しの文の似ている度合い（共通の頭と尻の長さ ÷ 長い方の長さ）。文面を直しただけの要素を見つける */
const similarity = (left: string, right: string): number => {
  const a = Array.from(left);
  const b = Array.from(right);
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  return (head + tail) / longest;
};
const SIMILAR_ENOUGH = 0.5;

function diffArray(before: unknown[], after: unknown[], path: string, rows: DiffRow[]) {
  const ops = alignArrays(before, after);
  const deletes = ops.filter((op) => op.kind === 'delete');
  const inserts = ops.filter((op) => op.kind === 'insert');
  // 同じ要素が消えて別の位置に現れた → 並びだけ変わった（中身の差分にしない）
  const moved = new Set<ArrayOp>(); // 組み終えた削除・挿入
  for (const removed of deletes) {
    const target = inserts.find((added) => !moved.has(added) && keyOf(after[added.index]) === keyOf(before[removed.index]));
    if (!target) continue;
    moved.add(removed).add(target);
    const summary = summaryOf(after[target.index]);
    rows.push({ path: `${path}[${target.index + 1}]`, before: summary, after: summary, movedFrom: removed.index + 1 });
  }
  const compare = (removed: ArrayOp | undefined, added: ArrayOp | undefined) => diffInto(
    removed ? before[removed.index] : undefined,
    added ? after[added.index] : undefined,
    `${path}[${(added ?? removed!).index + 1}]`,
    rows,
  );
  // 文面を少し直した要素は、並びの区切りをまたいでも似ているものどうしで組にする
  for (const removed of deletes) {
    if (moved.has(removed)) continue;
    const text = summaryOf(before[removed.index]);
    let best: ArrayOp | undefined;
    let bestScore = SIMILAR_ENOUGH;
    for (const added of inserts) {
      if (moved.has(added)) continue;
      const score = similarity(text, summaryOf(after[added.index]));
      if (score >= bestScore && (!best || score > bestScore)) {
        best = added;
        bestScore = score;
      }
    }
    if (!best) continue;
    moved.add(removed).add(best);
    compare(removed, best);
  }
  // 残りは同じ区切りの中で前から順に組にして中身を比べる（似ていない文への差し替えなど）
  const gaps = [...new Set(ops.map((op) => op.gap))];
  for (const gap of gaps) {
    const gapDeletes = deletes.filter((op) => op.gap === gap && !moved.has(op));
    const gapInserts = inserts.filter((op) => op.gap === gap && !moved.has(op));
    for (let k = 0; k < Math.max(gapDeletes.length, gapInserts.length); k += 1) {
      compare(gapDeletes[k], gapInserts[k]);
    }
  }
}

function diffInto(before: unknown, after: unknown, path: string, rows: DiffRow[]) {
  if (keyOf(before) === keyOf(after)) return;
  if (Array.isArray(before) && Array.isArray(after)) {
    diffArray(before, after, path, rows);
    return;
  }
  if (isRecord(before) && isRecord(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) diffInto(before[key], after[key], joinPath(path, key), rows);
    return;
  }
  const previous = before === undefined ? new Map<string, FlatValue>() : flatten(before, path);
  const next = after === undefined ? new Map<string, FlatValue>() : flatten(after, path);
  for (const key of new Set([...previous.keys(), ...next.keys()])) {
    if (previous.get(key) !== next.get(key)) rows.push({ path: key, before: previous.get(key), after: next.get(key) });
  }
}

/**
 * 値が変わった項目だけを返す（追加は before が undefined、削除は after が undefined）。
 * 配列は何件目かではなく中身で突き合わせるので、並び替え・途中への挿入で後ろの要素が
 * 全部「変更」に見えることはない。並びだけ変わった要素は movedFrom 付きの1行になる。
 */
export const buildDiff = (before: unknown, after: unknown): DiffRow[] => {
  const rows: DiffRow[] = [];
  diffInto(before ?? undefined, after ?? undefined, '', rows);
  return rows;
};

/** `相続手続き用[3].文面` → `相続手続き用 › 3件目 › 文面` */
export const formatPath = (path: string): string =>
  path.replace(/\[(\d+)\]/g, '.$1件目').split('.').filter(Boolean).join(' › ');

/**
 * 一覧の行に添える「どこが変わったか」の要約。先頭の区分ごとに何件目かをまとめる。
 * 例：`相続手続き用 1・2・3件目ほか6件、金融機関用 2件目`。区分は3つまで、残りは「ほか」。
 * 委任事項は名前がすべて「委任事項」なので、開かずにどの文面が変わったかを見分けるのに使う。
 */
export const diffSummary = (rows: DiffRow[]): string => {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const [head, ...rest] = formatPath(row.path).split(' › ');
    if (!head) continue;
    const numbers = groups.get(head) ?? [];
    const item = rest.find((part) => /^\d+件目$/.test(part));
    const number = item ? Number.parseInt(item, 10) : undefined;
    if (number !== undefined && !numbers.includes(number)) numbers.push(number);
    groups.set(head, numbers);
  }
  const labels = [...groups].map(([head, numbers]) => {
    if (numbers.length === 0) return head;
    const sorted = [...numbers].sort((x, y) => x - y);
    const shown = sorted.slice(0, 3).join('・');
    return `${head} ${shown}件目${sorted.length > 3 ? `ほか${sorted.length - 3}件` : ''}`;
  });
  return labels.length > 3 ? `${labels.slice(0, 3).join('、')} ほか${labels.length - 3}区分` : labels.join('、');
};

export const formatValue = (value: FlatValue | undefined): string => {
  if (value === undefined) return '—';
  if (value === null || value === '' || value === '[]' || value === '{}') return 'なし';
  if (typeof value === 'boolean') return value ? 'はい' : 'いいえ';
  return String(value);
};

const EXCERPT_LENGTH = 30;
const quote = (value: FlatValue | undefined): string => {
  const text = [...formatValue(value).replace(/\s+/g, ' ')];
  return `「${text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).join('')}…` : text.join('')}」`;
};

/**
 * 一覧の行に添える「何がどう変わったか」の短い抜き書き（最初の1項目）。長い文は変わった部分だけにする。
 * 例：`「並びに払戻金等」→「、払戻金等の振込先」`、`「貸金庫の開扉…」を追加`
 */
export const diffExcerpt = (rows: DiffRow[]): string => {
  const row = rows[0];
  if (!row) return '';
  if (row.movedFrom !== undefined) return `${quote(row.after)}を移動`;
  if (row.before === undefined) return `${quote(row.after)}を追加`;
  if (row.after === undefined) return `${quote(row.before)}を削除`;
  const change = textChange(row.before, row.after);
  if (change && !change.removed) return `${quote(change.added)}を追加`;
  if (change && !change.added) return `${quote(change.removed)}を削除`;
  return change ? `${quote(change.removed)}→${quote(change.added)}` : `${quote(row.before)}→${quote(row.after)}`;
};

const searchKey = (text: string) => text.normalize('NFKC').toLowerCase();

/** 検索の対象にする文字。名前などに加えて、全項目の場所と変更前・変更後の値を含める */
export const auditSearchText = (labels: string[], rows: DiffRow[]): string => searchKey([
  ...labels,
  ...rows.flatMap((row) => [formatPath(row.path).replaceAll(' › ', ' '), formatValue(row.before), formatValue(row.after)]),
].join('\n'));

/** 空白で区切った語をすべて含むか（text は auditSearchText の結果） */
export const matchesAuditSearch = (text: string, query: string): boolean =>
  searchKey(query).split(/\s+/).every((word) => text.includes(word));

export type TextChange = { prefix: string; removed: string; added: string; suffix: string };

/**
 * 2つの文の共通の頭と尻を除き、変わった部分だけを取り出す。
 * 長い定型文の1語だけ直した変更でも、どこが変わったかが一目で分かるように使う。
 * どちらかが文字列でなければ null。
 */
export const textChange = (before: FlatValue | undefined, after: FlatValue | undefined): TextChange | null => {
  if (typeof before !== 'string' || typeof after !== 'string' || before === after) return null;
  const a = [...before];
  const b = [...after];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  return {
    prefix: a.slice(0, start).join(''),
    removed: a.slice(start, a.length - end).join(''),
    added: b.slice(start, b.length - end).join(''),
    suffix: a.slice(a.length - end).join(''),
  };
};
