// 操作履歴の「変更前→変更後」を、人が読める差分の行へ組み直す

export type FlatValue = string | number | boolean | null;
export type DiffRow = { path: string; before: FlatValue | undefined; after: FlatValue | undefined };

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

/** 値が変わった項目だけを返す（追加は before が undefined、削除は after が undefined） */
export const buildDiff = (before: unknown, after: unknown): DiffRow[] => {
  const previous = before == null ? new Map<string, FlatValue>() : flatten(before);
  const next = after == null ? new Map<string, FlatValue>() : flatten(after);
  const paths = new Set([...previous.keys(), ...next.keys()]);
  return [...paths]
    .filter((path) => previous.get(path) !== next.get(path))
    .map((path) => ({ path, before: previous.get(path), after: next.get(path) }));
};

/** `相続手続き用[3].文面` → `相続手続き用 › 3件目 › 文面` */
export const formatPath = (path: string): string =>
  path.replace(/\[(\d+)\]/g, '.$1件目').split('.').filter(Boolean).join(' › ');

export const formatValue = (value: FlatValue | undefined): string => {
  if (value === undefined) return '—';
  if (value === null || value === '' || value === '[]' || value === '{}') return 'なし';
  if (typeof value === 'boolean') return value ? 'はい' : 'いいえ';
  return String(value);
};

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
