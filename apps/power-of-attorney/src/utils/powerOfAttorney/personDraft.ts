/** 氏名の見比べ用。空白・全角半角・大文字小文字の違いは同じ名前とみなす（サーバーの検索と同じ揃え方） */
export const nameKey = (name: string) => name.normalize('NFKC').replace(/\s/g, '').toLowerCase();

/** 同じ氏名の登録。同姓同名の別人もいるので、止めるのではなく知らせるために使う */
export const sameNameOf = <R extends { id: number; name: string }>(rows: R[], name: string, excludeId?: number): R[] => {
  const key = nameKey(name);
  return key ? rows.filter((row) => row.id !== excludeId && nameKey(row.name) === key) : [];
};

export type DraftConflict<D> = { key: keyof D; latest: D[keyof D] };

/**
 * 編集中にほかの画面が先に保存したとき、触っていない欄は最新の内容に替え、自分が変えた欄は入力を残す。
 * taken はほかの画面の内容に替わった欄、conflicts は両方が別の内容に変えた欄。
 */
export function mergeDraft<D extends object>(base: D, draft: D, latest: D) {
  const merged = { ...draft };
  const taken: (keyof D)[] = [];
  const conflicts: DraftConflict<D>[] = [];
  for (const key of Object.keys(base) as (keyof D)[]) {
    if (latest[key] === base[key] || latest[key] === draft[key]) continue;
    if (draft[key] === base[key]) {
      merged[key] = latest[key];
      taken.push(key);
    } else {
      conflicts.push({ key, latest: latest[key] });
    }
  }
  return { draft: merged, taken, conflicts };
}
