import { describe, expect, it } from 'vitest';
import { excludeSkipped, importCount, importIssues, issueLogCsv } from './importIssues';
import { blankRow, checkRows, NO_FILE_REVIEW, type EditFile, type EditRow } from './wizardRows';

const tx = (date: string, description: string, amountOut: string, balance: string, extra: Partial<EditRow> = {}): EditRow =>
  ({ ...blankRow(date), description, amountOut, balance, ...extra });

const file = (rows: EditRow[], key = 1): EditFile => ({
  key,
  filename: `架空${key}.csv`,
  isSplit: false,
  detected: true,
  hasBalance: true,
  hasMemo: false,
  hasFlag: false,
  account: { bankName: '架空銀行', branchName: '', accountType: '', accountNumber: '1234567' },
  rows,
  ...NO_FILE_REVIEW,
  openingBalance: 100000,
});

const run = (files: EditFile[], skipDuplicates = true) =>
  importIssues(files, new Map(files.map((f) => [f.key, checkRows(f.rows, f.hasBalance, f.openingBalance)])), skipDuplicates);

describe('取込前の確認の行', () => {
  const rows = () => [
    tx('2024-04-01', '電気代', '1000', '99000'),
    tx('', 'カード', '2000', '97000', { rawDate: '2024/0４/1?' }),
    blankRow(),
    tx('2024-04-10', 'ガス代', '3000', '90000'),
    tx('2024-04-20', '水道代', '1000', '89000', { issues: ['分類の列が金額に見えます'] }),
    tx('2024-04-25', '通信費', '500', '88500', { excluded: true }),
  ];

  it('読めない日付・要確認は「取り込まない」、残高が合わない行は「このまま取り込む」', () => {
    const issues = run([file(rows())]);
    expect(issues.map((i) => [i.line, i.level])).toEqual([[2, 'skip'], [4, 'warn'], [5, 'skip']]);
    expect(issues[0]!.date).toBe('2024/0４/1?（読めない日付）');
    expect(issues[0]!.reasons[0]).toContain('日付「2024/0４/1?」を日付として読めません');
    expect(issues[1]!.reasons).toEqual(['残高が合いません：記載 90,000円・計算 94,000円（記載が4,000円少ない）']);
    expect(issues[2]!.reasons).toContain('要確認: 分類の列が金額に見えます');
  });

  it('前後の取引は未入力の行を飛ばして添え、対象外の行も前後には数える', () => {
    const [unreadable, balance, review] = run([file(rows())]);
    expect(unreadable!.before).toBe('1行目　R6.4.1　電気代　出金 1,000');
    expect(unreadable!.after).toBe('4行目　R6.4.10　ガス代　出金 3,000');
    expect(balance!.before).toBe('2行目　2024/0４/1?（読めない日付）　カード　出金 2,000');
    expect(review!.after).toBe('6行目　R6.4.25　通信費　出金 500');
    expect(run([file([tx('', 'だけ', '1', '', { rawDate: 'x' })])])[0]).toMatchObject({ before: null, after: null });
  });

  it('列ずれの疑いの行は、ファイルから列ごとに読んだ値を理由に添える（直した後は添えない）', () => {
    const readout = [{ column: '日付', value: 'R6.8.12' }, { column: '摘要', value: 'ｶｰﾄﾞ' }, { column: '払戻額', value: 'ｺﾝﾋﾞﾆ' }, { column: null, value: '' }];
    const shifted = tx('2024-08-12', 'ｶｰﾄﾞ', 'ｺﾝﾋﾞﾆ', '', { issues: ['項目が見出しより1個多い'], readout });
    expect(run([file([shifted])])[0]!.reasons.at(-1)).toBe('ファイルの読み取り: 日付「R6.8.12」／摘要「ｶｰﾄﾞ」／払戻額「ｺﾝﾋﾞﾆ」／見出しの外「」');
    const fixed = { ...shifted, amountOut: '1000', balance: '99000', issues: [] };
    expect(run([file([fixed])])).toEqual([]);
  });

  it('除く重複は一覧に載せない（取り込まないので）', () => {
    const dup = tx('2024-04-01', '電気代', '1000', '1', { dup: 'high', issues: ['疑い'] });
    expect(run([file([dup])], true)).toEqual([]);
    expect(run([file([dup])], false).map((i) => i.level)).toEqual(['skip']);
  });

  it('「除いて取り込む」は取り込まない行だけを対象外にし、件数もそれで数える', () => {
    const files = [file(rows())];
    const issues = run(files);
    const sent = excludeSkipped(files, issues);
    expect(sent[0]!.rows.map((r) => r.excluded)).toEqual([false, true, false, false, true, true]);
    expect(importCount(files, true)).toBe(4);
    expect(importCount(sent, true)).toBe(2);
    expect(files[0]!.rows[1]!.excluded).toBe(false);
  });

  it('記録の CSV は見出しつき・理由は「／」で並べ・式に見える値は無害にする', () => {
    const csv = issueLogCsv(run([file([tx('', '=SUM(A1)', 'abc', '', { rawDate: '2024/13/40' })])]));
    const [header, line] = csv.split('\r\n');
    expect(header).toBe('"ファイル","行","扱い","日付","摘要","出金","入金","残高","理由","前の取引","次の取引"');
    expect(line).toContain(`"'=SUM(A1)"`);
    expect(line).toContain('"取り込まない"');
    expect(line).toMatch(/入力してください／出金額「abc」は金額ではありません/);
  });
});
