// 取込ウィザードで画面が持つ行と、その検査（日付・金額・残高の突き合わせ）。
// 規則はサーバと同じ関数を使う（server/input.ts・server/lib/balance.ts）。画面だけ別の規則で
// 赤くすると、画面では通ったのに取込で弾かれる／その逆が起きるため。
//
// Django 版との違い:
// - 金額は文字のまま持つ。Django 版は parseInt(...) || 0 で読んだので、残高を消すと 0 円になった
// - 残高の誤差は直すたびに数え直す（Django 版は「残高を再計算」ボタンを押すまで古いままだった）
// - 行は key で追う。Django 版は挿入した行の番号（10000〜）と配列の位置がずれ、
//   挿入より後の行を直すと別の行に書き込まれていた
// - 何も書いていない行（日付だけの行も。挿入した行は上の日付を写すので）は「未入力」として
//   見せて送らない。Django 版は日付だけの行を 0 円の取引として登録していた。
//   逆に日付だけ空で他が埋まっている行はエラーにする（Django 版は黙って捨てていた）
// - 「既存データと N 行連続で一致しています」の注意は、いまの行から数え直す（duplicateWarning）。
//   Django 版は読み込んだときの文をそのまま持っていたので、重複の行を消しても注意が残った
//
// 分類・メモ・付箋（依頼24）: CSV の「分類」「メモ」「要確認」の列から来る。分類は出どころ
// （CSV・未分類・人が直した）を持ち、送るのは CSV と人が選んだものだけ。アプリの判定は候補表示だけに使う
//
// 問題の行（依頼26）: サーバは行の誤りでファイルを止めず、読めない日付・金額はファイルの値のまま、
// 壊れた行の疑いは issues（理由）付きで返す。人が直す・「このままでよい」・除くのどれかを選ぶまで
// 取込は進めない（黙って捨てない・黙って直さない）。取引でない行（繰越など）は skipped に返り、
// 読み飛ばしたことを手順3に出す。繰越の残高は残高のつながりの出発点（openingBalance）にする

import { parseAmountValue, parseDateValue } from '../../../server/input';
import { chainBalance } from '../../../server/lib/balance';
import { buildDuplicateWarning } from '../../../server/lib/dedup';
import { eralessToIso, parseEralessDate, type EraChoice, type EralessDate } from '../../../server/lib/import/eralessDates';
import type { RowReadout, ShiftFix, SkippedRow } from '../../../server/lib/import/loadStatement';
import type { PreviewFile } from '../../../server/lib/wizard';
import { amountError, dateError } from './rowErrors';

// プレビューの行に、サーバが分類の列を照らした結果が付いてくる（routes/imports.ts の parse）
export type PreviewCategoryFields = { category?: string; autoCategory?: string; unknownCategory?: string };
export type ParsedPreviewFile = Omit<PreviewFile, 'rows'> & { rows: (PreviewFile['rows'][number] & PreviewCategoryFields)[] };

export type CategoryOrigin = 'csv' | 'auto' | 'manual';

export type AccountFields = {
  bankName: string;
  branchName: string;
  accountType: string;
  accountNumber: string;
};

export const EMPTY_ACCOUNT: AccountFields = { bankName: '', branchName: '', accountType: '', accountNumber: '' };

export type EditRow = {
  fromFile?: boolean;
  key: number;
  // 確認画面で取込対象から外した行。元データと修正内容は残す
  excluded: boolean;
  date: string;
  description: string;
  amountOut: string;
  amountIn: string;
  balance: string;
  // プレビューでの重複の判定。行を直したら消す（取込時にサーバがもう一度判定する）
  dup: 'high' | 'low' | null;
  // 取り込む分類。'' は未分類（アプリの候補を勝手に確定しない）
  category: string;
  categoryOrigin: CategoryOrigin;
  // AI・CSV が最初に返した分類。未分類や別分類に直しても参照できるように残す
  sourceCategory: string | null;
  // 未分類にする直前の分類。確認画面だけで使う。
  previousCategory?: string;
  // アプリが摘要から判断した分類候補。AI・CSVの分類との比較にも使う
  autoCategory: string | null;
  // CSV に書かれていた知らない分類名（読み替え先を選ぶまで未分類）
  unknownCategory: string | null;
  memo: string;
  flagged: boolean;
  // CSV の「要確認」の読めない値（付箋なしとして扱う。知らせるだけ）
  flagUnreadable: string | null;
  // 読めなかった日付のファイルの値（日付は空にしてある）。日付を入れたら用済み
  rawDate: string | null;
  // 元号の無い日付に、手順3でまとめて当てた元号（依頼27）。日付を手で直したら null
  eraFilled: EraChoice | null;
  // 壊れた行の疑い（サーバが付けた理由）。行を直すか「このままでよい」で消える
  issues: string[];
  // 読み込んだときに問題の行だったか（取込の結果に、直した・このままにした・除いた数を出すため）
  fromProblem: boolean;
  // 疑いを見たうえで、直さずに取り込むと決めた
  accepted: boolean;
  // 列ずれの疑いの行だけ: ファイルから列ごとに読んだ値と、摘要をつなげて読み直した候補（サーバが付ける）
  readout?: RowReadout[];
  shiftFix?: ShiftFix;
};

export type EditFile = {
  aiClassified?: boolean;
  key: number;
  filename: string;
  isSplit: boolean;
  // 口座番号をファイルから読めたか
  detected: boolean;
  hasBalance: boolean;
  // CSV にメモ・要確認が1行でも入っていたか（入っていなければ列を出さない）
  hasMemo: boolean;
  hasFlag: boolean;
  account: AccountFields;
  rows: EditRow[];
  // 取引でないので読み飛ばした行（繰越など）と、残高のつながりの出発点
  skipped: SkippedRow[];
  openingBalance: number | null;
  // 読み込んだときの問題の行の数（除いた数を数えるため）
  problemTotal: number;
};

export type CheckedRow = EditRow & {
  // 何も書いていない行。取り込まない
  blank: boolean;
  error: string | null;
  calcBalance: number | null;
  isBalanceError: boolean;
};

const MAX_DESCRIPTION = 255;

let nextKey = 1;
export const newKey = () => nextKey++;

// 出金・入金の 0 は空欄で見せる（通帳と同じ）。残高の 0 は 0 と書く
export const isBlankRow = (r: EditRow) => [r.description, r.amountOut, r.amountIn, r.balance].every((v) => v.trim() === '');

export const blankRow = (date = ''): EditRow => ({
  key: newKey(),
  excluded: false,
  date,
  description: '',
  amountOut: '',
  amountIn: '',
  balance: '',
  dup: null,
  category: '',
  categoryOrigin: 'auto',
  sourceCategory: null,
  autoCategory: null,
  unknownCategory: null,
  memo: '',
  flagged: false,
  flagUnreadable: null,
  rawDate: null,
  eraFilled: null,
  issues: [],
  fromProblem: false,
  accepted: false,
});

// 直接入力など、ファイルから読んでいないときの既定
export const NO_FILE_REVIEW = { skipped: [] as SkippedRow[], openingBalance: null, problemTotal: 0 } as const;

const amountText = (n: number) => (n === 0 ? '' : String(n));

// 読めなかった金額はファイルの値のまま欄に入れる（そのまま赤く出て、直すまで取り込めない）
const amountField = (n: number, raw: string | undefined) => raw ?? amountText(n);

// 読み込んだときに問題の行か: 日付・金額が読めない、または壊れた行の疑いがある
const isProblemPreviewRow = (r: ParsedPreviewFile['rows'][number]) => r.raw !== undefined || (r.issues?.length ?? 0) > 0;

export function toEditFiles(previews: ParsedPreviewFile[]): EditFile[] {
  return previews.map((p) => ({
    key: newKey(),
    skipped: p.skippedRows ?? [],
    openingBalance: p.openingBalance ?? null,
    problemTotal: p.rows.filter(isProblemPreviewRow).length,
    filename: p.filename,
    isSplit: p.isSplit === true,
    detected: p.detectedAccount.accountNumber !== '',
    hasBalance: p.hasBalance,
    hasMemo: p.rows.some((r) => r.memo),
    hasFlag: p.rows.some((r) => r.flagged || r.flagUnreadable),
    account: { ...p.detectedAccount },
    rows: p.rows.map((r) => ({
      key: newKey(),
      excluded: false,
      date: r.date,
      description: r.description ?? '',
      amountOut: amountField(r.amountOut, r.raw?.amountOut),
      amountIn: amountField(r.amountIn, r.raw?.amountIn),
      balance: r.raw?.balance ?? (r.balance === null ? '' : String(r.balance)),
      dup: r.isDuplicate ? (r.dupConfidence ?? 'high') : null,
      category: r.category ?? '',
      categoryOrigin: r.category ? 'csv' : 'auto',
      sourceCategory: r.category || r.unknownCategory || null,
      fromFile: true,
      autoCategory: r.autoCategory ?? null,
      unknownCategory: r.unknownCategory ?? null,
      memo: r.memo ?? '',
      flagged: r.flagged === true,
      flagUnreadable: r.flagUnreadable ?? null,
      rawDate: r.raw?.date ?? null,
      eraFilled: null,
      issues: r.issues ?? [],
      fromProblem: isProblemPreviewRow(r),
      accepted: false,
      ...(r.readout ? { readout: r.readout } : {}),
      ...(r.shiftFix ? { shiftFix: r.shiftFix } : {}),
    })),
  }));
}

// 摘要をつなげて読み直した候補を、行の欄へ入れる値にする。分類は案件の分類にあるときだけ写す
// （知らない名前を入れると未分類の読み替えが要るので、候補の表示だけにとどめる）。メモの列があれば
// 空でも写す（ずれて分類名などがメモに入っているので、残すと誤ったメモのまま取り込まれる）
export function shiftFixPatch(fix: ShiftFix, categories: readonly string[] | undefined, hasMemo: boolean) {
  return {
    description: fix.description,
    amountOut: amountText(fix.amountOut),
    amountIn: amountText(fix.amountIn),
    balance: fix.balance === null ? '' : String(fix.balance),
    ...(fix.category && categories?.includes(fix.category) ? { category: fix.category } : {}),
    ...(hasMemo ? { memo: fix.memo ?? '' } : {}),
  } satisfies Partial<EditRow>;
}

// 読み取った値を1行の文にする（取込前の確認・記録の CSV）
export const readoutText = (readout: readonly RowReadout[]) =>
  readout.map((c) => `${c.column ?? '見出しの外'}「${c.value}」`).join('／');

// 入力中の金額の合計。まだ読めない欄は 0 として数える（その行には別にエラーが出る）
export const sumAmounts = (values: readonly string[]): number =>
  values.reduce((sum, v) => {
    const amount = parseAmountValue(v.trim(), '金額', 0);
    return sum + (amount.ok ? (amount.value ?? 0) : 0);
  }, 0);

export function validateEdit(r: EditRow) {
  const date = parseDateValue(r.date);
  const amountOut = parseAmountValue(r.amountOut.trim(), '出金額', 0);
  const amountIn = parseAmountValue(r.amountIn.trim(), '入金額', 0);
  const balance = parseAmountValue(r.balance.trim(), '残高', null);
  const errors = {
    date: !date.ok ? date.error : date.value ? null : r.rawDate?.trim() ? dateError(r.rawDate) : '日付を入力してください',
    description: r.description.length > MAX_DESCRIPTION ? `摘要は${MAX_DESCRIPTION}文字以内にしてください（いま${r.description.length}文字）` : null,
    amountOut: amountOut.ok ? null : amountError('出金額', r.amountOut),
    amountIn: amountIn.ok ? null : amountError('入金額', r.amountIn),
    balance: balance.ok ? null : amountError('残高', r.balance),
  };
  return {
    errors,
    error: Object.values(errors).find(Boolean) ?? null,
    amountOut: amountOut.ok ? amountOut.value : 0,
    amountIn: amountIn.ok ? amountIn.value : 0,
    balance: balance.ok ? balance.value : null,
  };
}

// 画面の並び順のまま突き合わせる（行を動かしたら、その順で数え直す）。未入力の行は飛ばす。
// opening は繰越の残高（あれば先頭の行もこれから計算して突き合わせる）
export function checkRows(rows: EditRow[], hasBalance: boolean, opening: number | null = null): CheckedRow[] {
  const filled = rows.filter((r) => !isBlankRow(r));
  const parsed = filled.map(validateEdit);
  const chained = hasBalance
    ? chainBalance(parsed, opening)
    : parsed.map((p) => ({ ...p, calcBalance: null, isBalanceError: false }));
  const byKey = new Map(filled.map((r, i) => [r.key, chained[i]!]));
  return rows.map((r) => {
    const c = byKey.get(r.key);
    return { ...r, blank: !c, error: c?.error ?? null, calcBalance: c?.calcBalance ?? null, isBalanceError: c?.isBalanceError ?? false };
  });
}

// 取込（POST /cases/:id/import/commit）に送る形。金額は文字のまま送り、サーバが同じ規則で読む。
// 分類は CSV と人が選んだものだけ送る。空欄はサーバでも未分類にする。メモ・付箋は入っているときだけ
const categorySourceOf = (origin: CategoryOrigin, unknown: string | null) =>
  unknown !== null ? 'remap' : origin === 'csv' ? 'csv' : 'manual';

const commitTarget = (r: EditRow) => !r.excluded && !isBlankRow(r);
// 重複の判定（POST /cases/:id/import/check）に送る行: 取込に送る行のうち、入力エラーの無い行だけ。
// 日付が読めない行が1行あるだけで判定全体が 400 になり「重複を確認できませんでした」になっていた。
// エラーの行は直すまで取り込めないので、直したあと判定し直す（確定時にもサーバが判定する）
export const duplicateCheckTarget = (r: EditRow) => commitTarget(r) && validateEdit(r).error === null;

const buildCommitFile = (f: EditFile, target: (r: EditRow) => boolean) => ({
  account: f.account,
  // 取込の結果の残高のつながりの出発点（取込の中身には使わない）
  openingBalance: f.openingBalance,
  rows: f.rows
    .filter(target)
    .map(({ date, description, amountOut, amountIn, balance, category, categoryOrigin, unknownCategory, memo, flagged, fromFile, sourceCategory }) => ({
      ...(f.aiClassified && fromFile ? { aiCategory: sourceCategory || '未分類' } : {}),
      date,
      description,
      amountOut,
      amountIn,
      balance,
      // categorySource は取込の結果の内訳（依頼25）にだけ使う: CSV のまま／知らない名前の読み替え／人が選んだ
      ...(category ? { category, categorySource: categorySourceOf(categoryOrigin, unknownCategory) } : {}),
      ...(memo.trim() ? { memo } : {}),
      ...(flagged ? { flagged } : {}),
    })),
});

// map にそのまま渡せるよう引数は1つ（2つ目に添字が入らないように）
export const toCommitFile = (f: EditFile) => buildCommitFile(f, commitTarget);
export const toDuplicateCheckFile = (f: EditFile) => buildCommitFile(f, duplicateCheckTarget);

// 知らない分類名ごとの行数（手順3の「知らない分類」の欄）。chosen は読み替え先（'' = 未分類）
export function unknownCategories(files: readonly EditFile[]): { name: string; count: number; chosen: string }[] {
  const out = new Map<string, { name: string; count: number; chosen: string }>();
  for (const f of files)
    for (const r of f.rows) {
      if (r.excluded || r.unknownCategory === null || isBlankRow(r)) continue;
      const e = out.get(r.unknownCategory) ?? { name: r.unknownCategory, count: 0, chosen: r.category };
      e.count += 1;
      out.set(r.unknownCategory, e);
    }
  return [...out.values()];
}

export type PatternLearningCandidate = {
  key: string;
  category: string;
  description: string;
  autoCategory: string | null;
  count: number;
};

const normalizedDescription = (value: string) => value.trim().replace(/\s+/g, ' ');

// AI・CSVの確定分類とアプリ候補が違う摘要だけを、人が登録を判断する学習候補にする。
export function patternLearningCandidates(files: readonly EditFile[], skipDuplicates = false): PatternLearningCandidate[] {
  const grouped = new Map<string, PatternLearningCandidate>();
  for (const file of files) {
    for (const row of file.rows) {
      const description = normalizedDescription(row.description);
      if (row.excluded || (skipDuplicates && row.dup) || row.categoryOrigin !== 'csv' || !row.category || !description || row.autoCategory === row.category || isBlankRow(row)) continue;
      const key = `${row.category}\u0000${description}`;
      const found = grouped.get(key);
      if (found) found.count += 1;
      else grouped.set(key, { key, category: row.category, description, autoCategory: row.autoCategory, count: 1 });
    }
  }
  return [...grouped.values()].sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'ja') || a.description.localeCompare(b.description, 'ja'));
}

// CSV の「要確認」に読めない値が入っていた行の数（付箋なしで取り込む。知らせるだけ）
export const unreadableFlagCount = (files: readonly EditFile[]) =>
  files.reduce((n, f) => n + f.rows.filter((r) => !r.excluded && r.flagUnreadable !== null && !isBlankRow(r)).length, 0);

// 重複の注意（サーバのプレビューと同じ規則）。未入力の行は数えない
export function duplicateWarning(rows: CheckedRow[]): string | null {
  const filled = rows.filter((r) => !r.blank && !r.excluded);
  const marks = filled.map((r) => ({ isDuplicate: r.dup !== null }));
  const count = marks.filter((m) => m.isDuplicate).length;
  return buildDuplicateWarning(marks, count, filled.length)?.message ?? null;
}

// まだ片付いていない疑い（直すか「このままでよい」を選ぶまで取り込まない）。未入力の行は数えない
export const hasOpenIssues = (r: EditRow) => r.issues.length > 0 && !isBlankRow(r);

export type PreviewFilter = 'all' | 'review' | 'balance' | 'duplicate' | 'excluded';

// 表示の絞り込みは取込対象を変えない。重複を除外する場合も入力エラーは修正が必要。
export function matchesPreview(row: CheckedRow, filter: PreviewFilter, skipDuplicates: boolean): boolean {
  if (filter === 'all') return true;
  if (row.blank) return false;
  if (filter === 'excluded') return row.excluded;
  if (row.excluded) return false;
  if (filter === 'duplicate') return !!row.dup;
  if (filter === 'balance') return row.isBalanceError;
  return !!row.error || (!(skipDuplicates && row.dup) && hasOpenIssues(row));
}

// 取込の結果に載せる、手順3の確認の数（依頼26）。除いた数は読み込んだときの数から残りを引く
export function reviewCounts(files: readonly EditFile[]) {
  let skippedRows = 0;
  let problemFixed = 0;
  let problemAccepted = 0;
  let problemRemoved = 0;
  for (const f of files) {
    skippedRows += f.skipped.length;
    const left = f.rows.filter((r) => r.fromProblem && !r.excluded && !isBlankRow(r));
    problemAccepted += left.filter((r) => r.accepted).length;
    problemFixed += left.filter((r) => !r.accepted).length;
    problemRemoved += Math.max(0, f.problemTotal - left.length);
  }
  return { skippedRows, problemFixed, problemAccepted, problemRemoved };
}

// 元号をまとめて当てる対象の行（依頼27）: ファイルの値が元号の無い日付（6-08-12 など）で、日付がまだ空か、
// まとめて当てたまま（手で直した行は外す）。未入力の行は外す。index は画面の並びでの位置
export function eraTargets(rows: readonly EditRow[]): { row: EditRow; index: number; date: EralessDate }[] {
  return rows.flatMap((row, index) => {
    const date = parseEralessDate(row.rawDate);
    return date && (row.date === '' || row.eraFilled !== null) && !isBlankRow(row) ? [{ row, index, date }] : [];
  });
}

// 選んだ行に元号を当てる。実在しない日になる行は空のまま（その行は入力エラーのまま残る）。
// 問題の行の「直した」に入る（accepted にしない）。日付が変わるので重複の印は消す（取込時にサーバが判定し直す）。
// 列ずれなどの疑い（issues）は日付と関係ないので残す
export function applyEra(files: readonly EditFile[], fileKey: number, rowKeys: ReadonlySet<number>, era: EraChoice): EditFile[] {
  return files.map((f) =>
    f.key !== fileKey
      ? f
      : {
          ...f,
          rows: f.rows.map((r) => {
            const d = rowKeys.has(r.key) ? parseEralessDate(r.rawDate) : null;
            if (!d) return r;
            const iso = eralessToIso(d, era);
            return { ...r, date: iso ?? '', eraFilled: iso ? era : null, dup: null };
          }),
        },
  );
}

// 前後の取引（日付の読み取りエラーなどで、どの取引かを特定する手がかり）。
// 未入力の行は取引でないので数えず飛ばす。hits は該当行の位置（昇順）、span は前後それぞれの行数。
// 返すのは表示する行の位置の並び。hit でない行が「前後の行」、gapBefore は直前の表示行との間に行を飛ばしたか
export type NeighborEntry = { index: number; hit: boolean; gapBefore: boolean };

export function withNeighbors(rows: EditRow[], hits: number[], span: number): NeighborEntry[] {
  const filled = rows.flatMap((r, i) => (isBlankRow(r) ? [] : [i]));
  const order = new Map(filled.map((index, n) => [index, n]));
  const hitSet = new Set(hits);
  const shown = new Set(hits);
  for (const hit of hits) {
    // 該当行が未入力でも、前後は近い取引から数える
    let n = order.get(hit) ?? filled.findIndex((i) => i > hit);
    if (n === -1) n = filled.length;
    const self = order.has(hit) ? 1 : 0;
    for (const i of filled.slice(Math.max(0, n - span), n)) shown.add(i);
    for (const i of filled.slice(n + self, n + self + span)) shown.add(i);
  }
  const sorted = [...shown].sort((a, b) => a - b);
  return sorted.map((index, k) => {
    const prev = sorted[k - 1];
    const gapBefore = prev !== undefined && rows.slice(prev + 1, index).some((r) => !isBlankRow(r));
    return { index, hit: hitSet.has(index), gapBefore };
  });
}
