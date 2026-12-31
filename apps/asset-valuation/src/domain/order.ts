import type { Asset } from './types';

/**
 * 「元に戻す」用の控え（操作の直前の並び）。
 * 資産の中身は持たない。中身ごと控えると、並べ替えたあとに直した金額や追加した行まで
 * 巻き戻ってしまうため。削除の取り消しだけは、消した行そのものが要るので removed に持つ。
 */
export interface OrderSnapshot {
  ids: string[];
  labelOrder: string[];
  removed?: Asset;
}

/** ids の並びへ戻す。控えに無い行（あとから足した行）は、いまの順のまま末尾に残す */
export function restoreOrder<T extends { id: string }>(
  assets: readonly T[],
  ids: readonly string[]
): T[] {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const restored: T[] = [];
  for (const id of ids) {
    const asset = byId.get(id);
    if (!asset) continue;
    restored.push(asset);
    byId.delete(id);
  }
  return [...restored, ...byId.values()];
}

/** 並びが同じか（同じなら履歴に積まない） */
export function isSameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
