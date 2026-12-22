// 通帳有無一覧表で折りたたむ「通帳のない古い年」の数。
// 数年分なら出したままの方が早いので、続いているときだけ折りたたむ

const MIN_FOLD = 3;

/** 先頭（古い方）から続く「なし」の数。MIN_FOLD 未満なら 0（折りたたまない）。1年も無ければ全部 */
export function foldedYears(has: readonly boolean[]): number {
  const first = has.indexOf(true);
  const count = first < 0 ? has.length : first;
  return count >= MIN_FOLD ? count : 0;
}
