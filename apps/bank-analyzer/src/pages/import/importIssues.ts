// 取込の前に知らせる行の一覧（手順3の取込設定・確定前の確認・取込の結果・保存する記録で同じものを使う）。
//
// - skip: 入力エラー・要確認が残っている行。このまま進めると取り込まない（対象外にして確定する）
// - warn: 残高が合わない行。知らせるだけで、そのまま取り込む
// 重複は件数が大きくなりやすく（同じ通帳の入れ直しは全行）、扱いも取込設定で決めるので一覧には載せない

import { csvText } from '../../lib/csv';
import { warekiShort } from '../../../server/lib/dates';
import { amountCell } from './amountCell';
import { balanceError } from './rowErrors';
import { isBlankRow, matchesPreview, readoutText, validateEdit, type CheckedRow, type EditFile } from './wizardRows';

export type IssueLevel = 'skip' | 'warn';
export const ISSUE_LEVEL_LABEL: Record<IssueLevel, string> = { skip: '取り込まない', warn: 'このまま取り込む' };

// sessionStorage に置いて取込の結果でも見せるので、文字と数だけで持つ
export type ImportIssue = {
  fileKey: number;
  filename: string;
  // 手順3の表の「N行目」と同じ番号
  line: number;
  rowKey: number;
  level: IssueLevel;
  // 読めない日付はファイルの値のまま
  date: string;
  description: string;
  amountOut: string;
  amountIn: string;
  balance: string;
  reasons: string[];
  // どの取引か通帳と突き合わせやすいように、前後の取引を1行ずつ添える
  before: string | null;
  after: string | null;
};

// 表と同じ和暦で出す（通帳の記載と見比べやすい）
const rowDate = (r: CheckedRow) => (r.date ? warekiShort(r.date) : r.rawDate ? `${r.rawDate}（読めない日付）` : '');

function rowLabel(r: CheckedRow, line: number): string {
  const amount = r.amountOut.trim() ? `出金 ${amountCell(r.amountOut)}` : r.amountIn.trim() ? `入金 ${amountCell(r.amountIn)}` : '';
  return [`${line}行目`, rowDate(r) || '日付なし', r.description.trim() || '（摘要なし）', amount].filter(Boolean).join('　');
}

function reasonsOf(r: CheckedRow, skip: boolean): string[] {
  const reasons: string[] = [];
  if (skip) {
    reasons.push(...Object.values(validateEdit(r).errors).filter((m): m is string => !!m));
    reasons.push(...r.issues.map((m) => `要確認: ${m}`));
    // 列ずれの疑いは、どの列に何が入ったかを添える（通帳と突き合わせて直す手がかり）
    if (r.readout && (r.issues.length > 0 || Object.values(validateEdit(r).errors).some(Boolean))) {
      reasons.push(`ファイルの読み取り: ${readoutText(r.readout)}`);
    }
  }
  if (r.isBalanceError && r.calcBalance !== null) {
    reasons.push(balanceError(r.balance, r.calcBalance));
  }
  return reasons;
}

export function importIssues(
  files: readonly EditFile[],
  checked: ReadonlyMap<number, CheckedRow[]>,
  skipDuplicates: boolean,
): ImportIssue[] {
  return files.flatMap((f) => {
    const rows = checked.get(f.key) ?? [];
    const filled = rows.flatMap((r, i) => (r.blank ? [] : [i]));
    return filled.flatMap((index, n) => {
      const r = rows[index]!;
      if (r.excluded) return [];
      const skip = matchesPreview(r, 'review', skipDuplicates);
      if (!skip && !(r.isBalanceError && !(skipDuplicates && r.dup))) return [];
      const neighbor = (k: number | undefined) => (k === undefined ? null : rowLabel(rows[k]!, k + 1));
      return [{
        fileKey: f.key,
        filename: f.filename,
        line: index + 1,
        rowKey: r.key,
        level: skip ? 'skip' : 'warn',
        date: rowDate(r),
        description: r.description,
        amountOut: r.amountOut,
        amountIn: r.amountIn,
        balance: r.balance,
        reasons: reasonsOf(r, skip),
        before: neighbor(filled[n - 1]),
        after: neighbor(filled[n + 1]),
      } satisfies ImportIssue];
    });
  });
}

// 「取り込まない」行を対象外にしたファイル。確定前の確認で「除いて取り込む」を選んだときに送る
export function excludeSkipped(files: readonly EditFile[], issues: readonly ImportIssue[]): EditFile[] {
  const skipped = new Set(issues.filter((i) => i.level === 'skip').map((i) => i.rowKey));
  if (skipped.size === 0) return [...files];
  return files.map((f) => ({ ...f, rows: f.rows.map((r) => (skipped.has(r.key) ? { ...r, excluded: true } : r)) }));
}

// 取り込む件数（対象外・未入力・除く重複を引いた数）
export const importCount = (files: readonly EditFile[], skipDuplicates: boolean) =>
  files.reduce((n, f) => n + f.rows.filter((r) => !r.excluded && !isBlankRow(r) && !(skipDuplicates && r.dup)).length, 0);

const LOG_HEADER = ['ファイル', '行', '扱い', '日付', '摘要', '出金', '入金', '残高', '理由', '前の取引', '次の取引'];

// 保存する記録（Excel で開ける CSV の本文）。理由が複数あれば「／」で並べる
export function issueLogCsv(issues: readonly ImportIssue[]): string {
  return csvText([
    LOG_HEADER,
    ...issues.map((i) => [
      i.filename, String(i.line), ISSUE_LEVEL_LABEL[i.level], i.date, i.description,
      i.amountOut, i.amountIn, i.balance, i.reasons.join('／'), i.before ?? '', i.after ?? '',
    ]),
  ]);
}
