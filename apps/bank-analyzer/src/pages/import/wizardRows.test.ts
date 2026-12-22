import { describe, expect, it } from 'vitest';
import { applyPreviewEdit, patchRow } from './useWizardFiles';
import {
  applyEra,
  blankRow,
  checkRows,
  duplicateWarning,
  eraTargets,
  hasOpenIssues,
  matchesPreview,
  NO_FILE_REVIEW,
  patternLearningCandidates,
  reviewCounts,
  shiftFixPatch,
  toCommitFile,
  toDuplicateCheckFile,
  duplicateCheckTarget,
  toEditFiles,
  validateEdit,
  withNeighbors,
  unknownCategories,
  unreadableFlagCount,
  type EditFile,
  type EditRow,
  type ParsedPreviewFile,
  sumAmounts,
} from './wizardRows';

const row = (day: number, dup: EditRow['dup']): EditRow => ({
  ...blankRow(`2024-04-${String(day).padStart(2, '0')}`),
  description: `摘要${day}`,
  amountOut: '1000',
  dup,
});

describe('取込確認の編集', () => {
  it('未分類にする直前の手動分類を保持し、CSVの元分類と区別する', () => {
    const original = { ...row(1, 'high'), sourceCategory: '給与', category: '給与' };
    const manual = patchRow(original, { category: '生活費' });
    const cleared = patchRow(manual, { category: '' });
    expect(cleared).toMatchObject({ category: '', previousCategory: '生活費', sourceCategory: '給与', dup: 'high' });
    const restored = patchRow(cleared, { category: cleared.previousCategory! });
    expect(restored).toMatchObject({ category: '生活費', categoryOrigin: 'manual' });
    expect(restored.previousCategory).toBeUndefined();
    expect(patchRow(cleared, { category: '給与' }).categoryOrigin).toBe('csv');
  });

  it('下書きのエラーを欄ごとに表示し、元の取引は変更しない', () => {
    const source = row(1, 'high');
    const draft = patchRow(source, { date: '', amountIn: 'abc' });
    const { errors } = validateEdit(draft);
    expect(errors.date).toBeTruthy();
    expect(errors.amountIn).toBeTruthy();
    expect(errors.amountOut).toBeNull();
    expect(source).toMatchObject({ date: '2024-04-01', amountIn: '', dup: 'high' });
  });

  it('修正と移動を反映し、追加行には修正した日付を引き継ぐ', () => {
    const a = row(1, null);
    const b = row(2, 'high');
    const rows = applyPreviewEdit([a, b], b.key, { patch: { date: '2024-04-03' }, position: 0, insert: 1, accept: false });
    expect(rows[0]).toMatchObject({ key: b.key, date: '2024-04-03', dup: null });
    expect(rows[1]).toMatchObject({ date: '2024-04-03', description: '' });
    expect(rows[2]).toBe(a);
  });

  it('要確認の承認と分類だけの修正では重複判定を維持する', () => {
    const a = { ...row(1, 'low'), issues: ['要確認'] };
    const rows = applyPreviewEdit([a], a.key, { patch: { category: '年金' }, position: 0, insert: 0, accept: true });
    expect(rows[0]).toMatchObject({ issues: [], accepted: true, dup: 'low', categoryOrigin: 'manual' });
    expect(a.issues).toEqual(['要確認']);
  });
});

describe('取込確認の絞り込み', () => {
  const checked = checkRows([row(1, 'high'), row(2, null), blankRow()], false);
  const issue = { ...checked[0]!, issues: ['要確認'] };

  it('重複を飛ばす場合は要確認から除くが、入力エラーは残す', () => {
    expect(matchesPreview(issue, 'duplicate', true)).toBe(true);
    expect(matchesPreview(issue, 'review', true)).toBe(false);
    expect(matchesPreview(issue, 'review', false)).toBe(true);
    expect(matchesPreview({ ...issue, error: '日付なし' }, 'review', true)).toBe(true);
  });

  it('対象外と空行を区別し、残高差の表示だけでは取込対象を変えない', () => {
    const balance = { ...checked[1]!, isBalanceError: true };
    const excluded = { ...balance, excluded: true };
    expect(matchesPreview(balance, 'balance', true)).toBe(true);
    expect(matchesPreview(balance, 'review', true)).toBe(false);
    expect(matchesPreview(excluded, 'balance', true)).toBe(false);
    expect(matchesPreview(excluded, 'excluded', true)).toBe(true);
    expect(matchesPreview(checked[2]!, 'excluded', true)).toBe(false);
    expect(checked.filter((r) => matchesPreview(r, 'all', true))).toEqual(checked);
  });
});

describe('duplicateWarning', () => {
  const rows = [row(1, 'high'), row(2, 'high'), row(3, 'high'), row(4, null), row(5, null)];

  it('3行続けて一致したら注意を出す', () => {
    expect(duplicateWarning(checkRows(rows, false))).toBe('既存データと 3 行連続で一致しています。重複インポートの可能性が高いです。');
  });

  it('重複の行を消したら注意も消える', () => {
    const left = rows.filter((r) => r.dup === null);
    expect(duplicateWarning(checkRows(left, false))).toBeNull();
  });

  it('一部だけ消したら数え直した件数で出る', () => {
    const more = [row(1, 'high'), row(2, 'high'), row(3, 'high'), row(4, null), row(5, 'high'), row(6, null)];
    const left = more.filter((_, i) => i !== 1);
    // 連続は2行に減ったが、5行中3行（60%）が一致
    expect(duplicateWarning(checkRows(left, false))).toBe('5 件中 3 件（60%）が既存データと一致しています。');
  });

  it('未入力の行は数えない', () => {
    const withBlank = [row(1, 'high'), row(2, 'high'), blankRow(), blankRow(), blankRow(), blankRow()];
    // 未入力を数えると 6 件中 2 件（33%）で注意になるが、数えなければ 2 件中 2 件で連続2行・件数2件 → 注意なし
    expect(duplicateWarning(checkRows(withBlank, false))).toBeNull();
  });
});

describe('分類・メモ・付箋（依頼24）', () => {
  it('AI指定のファイルから読んだ行だけ修正前の分類を送る', () => {
    const source = { ...row(1, null), fromFile: true };
    const f = file([patchRow(source, { category: '税金' }), { ...source, sourceCategory: '生活費' }, row(2, null)]);
    expect(toCommitFile(f).rows[0]).not.toHaveProperty('aiCategory');
    expect(toCommitFile({ ...f, aiClassified: true }).rows.map(r => r.aiCategory)).toEqual(['未分類', '生活費', undefined]);
  });

  const file = (rows: EditRow[]): EditFile => ({
    key: 1,
    filename: '架空.csv',
    isSplit: false,
    detected: true,
    hasBalance: false,
    hasMemo: true,
    hasFlag: true,
    account: { bankName: '架空銀行', branchName: '', accountType: '', accountNumber: '1234567' },
    rows,
    ...NO_FILE_REVIEW,
  });

  it('AI・CSVの元の分類を、未分類への変更後に戻せるよう保持する', () => {
    const preview = {
      filename: 'AI.csv',
      detectedAccount: { bankName: '架空銀行', branchName: '', accountType: '', accountNumber: '1234567' },
      hasBalance: false,
      rows: [
        { date: '2024-04-01', description: '給与', amountOut: 0, amountIn: 100, balance: null, category: '給与' },
        { date: '2024-04-02', description: '独自', amountOut: 100, amountIn: 0, balance: null, unknownCategory: '独自分類' },
      ],
    } as ParsedPreviewFile;
    expect(toEditFiles([preview])[0]?.rows.map((r) => r.sourceCategory)).toEqual(['給与', '独自分類']);
  });

  it('送るのは CSV・人が選んだ分類と、入っているメモ・付箋だけ（候補は送らない）', () => {
    const rows = [
      { ...row(1, null), category: '生活費', categoryOrigin: 'csv' as const },
      { ...row(2, null), autoCategory: '年金', memo: '  ', flagged: false },
      { ...row(3, null), memo: '読めない字', flagged: true },
      blankRow('2024-04-04'),
    ];
    expect(toCommitFile(file(rows)).rows).toEqual([
      { date: '2024-04-01', description: '摘要1', amountOut: '1000', amountIn: '', balance: '', category: '生活費', categorySource: 'csv' },
      { date: '2024-04-02', description: '摘要2', amountOut: '1000', amountIn: '', balance: '' },
      { date: '2024-04-03', description: '摘要3', amountOut: '1000', amountIn: '', balance: '', memo: '読めない字', flagged: true },
    ]);
  });

  it('分類の出どころを添える（取込の結果の内訳用）: CSV のまま・人が選んだ・知らない名前の読み替え', () => {
    const rows = [
      { ...row(1, null), category: '生活費', categoryOrigin: 'csv' as const },
      { ...row(2, null), category: '年金', categoryOrigin: 'manual' as const },
      { ...row(3, null), category: '給与', categoryOrigin: 'manual' as const, unknownCategory: 'ZZQ謎' },
      { ...row(4, null), unknownCategory: 'ZZQ謎' },
    ];
    expect(toCommitFile(file(rows)).rows.map((r) => ('categorySource' in r ? r.categorySource : null))).toEqual(['csv', 'manual', 'remap', null]);
  });

  it('知らない分類名を名前ごとに数え、読めない要確認の行を数える（未入力の行は数えない）', () => {
    const blank = { ...blankRow(), unknownCategory: 'ZZQ謎', flagUnreadable: '?' };
    const rows = [
      { ...row(1, null), unknownCategory: 'ZZQ謎', flagUnreadable: 'たぶん' },
      { ...row(2, null), unknownCategory: 'ZZQ謎', category: '生活費', categoryOrigin: 'manual' as const },
      { ...row(3, null), unknownCategory: 'ZZQ別' },
      blank,
    ];
    expect(unknownCategories([file(rows)])).toEqual([
      { name: 'ZZQ謎', count: 2, chosen: '' },
      { name: 'ZZQ別', count: 1, chosen: '' },
    ]);
    expect(unreadableFlagCount([file(rows)])).toBe(1);
  });

  it('AI・CSVの分類とアプリ候補が違う摘要だけを学習候補にまとめる', () => {
    const rows = [
      { ...row(1, null), description: '  固定資産税  ', category: '税金', categoryOrigin: 'csv' as const, autoCategory: '未分類' },
      { ...row(2, null), description: '固定資産税', category: '税金', categoryOrigin: 'csv' as const, autoCategory: '未分類' },
      { ...row(3, null), description: 'スーパー', category: '生活費', categoryOrigin: 'csv' as const, autoCategory: '生活費' },
      { ...row(4, null), description: '手直し', category: '税金', categoryOrigin: 'manual' as const, autoCategory: '未分類' },
    ];
    expect(patternLearningCandidates([file(rows)])).toEqual([
      { key: '税金\u0000固定資産税', category: '税金', description: '固定資産税', autoCategory: '未分類', count: 2 },
    ]);
  });

  it('重複の取込設定に合わせて学習候補の行数を変える', () => {
    const original = { ...row(1, null), category: '生活費', categoryOrigin: 'csv' as const };
    const duplicate = { ...original, key: 99, dup: 'high' as const };
    const files = [file([original, duplicate])];
    expect(patternLearningCandidates(files, true)[0]?.count).toBe(1);
    expect(patternLearningCandidates(files, false)[0]?.count).toBe(2);
    expect(patternLearningCandidates([file([duplicate])], true)).toEqual([]);
  });

  it('対象外にした行は一覧に残しても取込・学習候補には送らない', () => {
    const included = { ...row(1, null), category: '生活費', categoryOrigin: 'csv' as const };
    const excluded = { ...row(2, null), excluded: true, category: '税金', categoryOrigin: 'csv' as const, autoCategory: '生活費' };
    expect(toCommitFile(file([included, excluded])).rows).toHaveLength(1);
    expect(patternLearningCandidates([file([included, excluded])]).map((candidate) => candidate.description)).toEqual(['摘要1']);
  });

  it('重複の判定には入力エラーの行を送らない（日付が読めない行1つで判定全体が止まらないように）', () => {
    const unreadable = { ...row(2, null), date: '', rawDate: '2024/0４/1?' };
    const badAmount = { ...row(3, null), amountOut: '1,0O0' };
    const rows = [row(1, null), unreadable, badAmount, row(4, null)];
    expect(toDuplicateCheckFile(file(rows)).rows.map((r) => r.description)).toEqual(['摘要1', '摘要4']);
    expect(rows.filter(duplicateCheckTarget).map((r) => r.description)).toEqual(['摘要1', '摘要4']);
    // 取込に送る行は変えない（エラーの行は確定の前に画面で止める）
    expect(toCommitFile(file(rows)).rows).toHaveLength(4);
  });
});

describe('問題の行（依頼26）', () => {
  const problem = (over: Partial<EditRow>): EditRow => ({
    ...blankRow('2024-08-01'),
    description: 'ZZQ',
    amountOut: '1000',
    issues: ['出金も入金も空欄です。通帳で金額を確かめて入力するか、取引ではない行（繰越・合計など）なら削除してください'],
    fromProblem: true,
    ...over,
  });

  it('要確認は直すか「このままでよい」まで残り、確定の review を数える', () => {
    const fixed = problem({ issues: [] });
    const accepted = problem({ issues: [], accepted: true });
    const open = problem({});
    expect([fixed, accepted, open].map(hasOpenIssues)).toEqual([false, false, true]);
    const file: EditFile = {
      key: 1,
      filename: '架空.txt',
      isSplit: false,
      detected: true,
      hasBalance: true,
      hasMemo: false,
      hasFlag: false,
      account: { bankName: '', branchName: '', accountType: '', accountNumber: '1' },
      rows: [fixed, accepted, blankRow()],
      skipped: [{ line: 2, description: '繰越', balance: 5000, bankName: null, branchName: null, accountNumber: null }],
      openingBalance: 5000,
      problemTotal: 3, // 1行は削除した
    };
    expect(reviewCounts([file])).toEqual({ skippedRows: 1, problemFixed: 1, problemAccepted: 1, problemRemoved: 1 });
  });

  it('繰越の残高から1行目を確かめる', () => {
    const rows = [problem({ issues: [], amountOut: '1000', balance: '4000' })];
    expect(checkRows(rows, true, 5000)[0]).toMatchObject({ calcBalance: 4000, isBalanceError: false });
    expect(checkRows(rows, true, null)[0]).toMatchObject({ calcBalance: 4000, isBalanceError: false });
    expect(checkRows(rows, true, 6000)[0]!.isBalanceError).toBe(true);
  });
});

describe('元号の無い日付をまとめて直す（依頼27）', () => {
  const eraless = (key: number, raw: string): EditRow => ({
    ...blankRow(''),
    key,
    rawDate: raw,
    description: `ZZQ${key}`,
    amountOut: '1000',
    fromProblem: true,
  });
  const file = (key: number, rows: EditRow[]): EditFile => ({
    key,
    filename: `架空${key}.txt`,
    isSplit: false,
    detected: true,
    hasBalance: false,
    hasMemo: false,
    hasFlag: false,
    account: { bankName: '', branchName: '', accountType: '', accountNumber: String(key) },
    rows,
    skipped: [],
    openingBalance: null,
    problemTotal: rows.filter((r) => r.fromProblem).length,
  });

  it('年をまたいでもそのまま当たり、問題の行は「直した」に数える', () => {
    const f = file(1, [eraless(1, '6-12-22'), eraless(2, '7-01-05'), { ...blankRow('2024-01-01'), key: 3, description: '読めた行', amountIn: '1' }]);
    expect(eraTargets(f.rows).map((t) => t.row.key)).toEqual([1, 2]);
    const [after] = applyEra([f], 1, new Set([1, 2]), 'R');
    expect(after!.rows.map((r) => [r.date, r.eraFilled])).toEqual([
      ['2024-12-22', 'R'],
      ['2025-01-05', 'R'],
      ['2024-01-01', null],
    ]);
    expect(checkRows(after!.rows, false).every((r) => r.error === null)).toBe(true);
    expect(reviewCounts([after!])).toMatchObject({ problemFixed: 2, problemAccepted: 0, problemRemoved: 0 });
  });

  it('元号をまたぐ通帳は区切りごとに別の元号を当てられる', () => {
    const f = file(1, [eraless(1, '31-04-26'), eraless(2, '1-05-07')]);
    const step1 = applyEra([f], 1, new Set([1]), 'H');
    const [after] = applyEra(step1, 1, new Set([2]), 'R');
    expect(after!.rows.map((r) => r.date)).toEqual(['2019-04-26', '2019-05-07']);
  });

  it('ファイル（口座）ごとに別の元号を当て、ほかのファイルには触らない', () => {
    const files = [file(1, [eraless(1, '6.8.12')]), file(2, [eraless(1, '06/08/12')])];
    const step1 = applyEra(files, 1, new Set([1]), 'R');
    expect(step1[1]).toBe(files[1]);
    const after = applyEra(step1, 2, new Set([1]), 'H');
    expect(after.map((x) => x.rows[0]!.date)).toEqual(['2024-08-12', '1994-08-12']);
  });

  it('西暦2桁は 20xx。実在しない日は空のまま入力エラーに残る', () => {
    const f = file(1, [eraless(1, '24-08-12'), eraless(2, '7-02-30')]);
    const [after] = applyEra([f], 1, new Set([1, 2]), 'AD');
    expect(after!.rows.map((r) => [r.date, r.eraFilled])).toEqual([
      ['2024-08-12', 'AD'],
      ['', null],
    ]);
    expect(checkRows(after!.rows, false)[1]!.error).toContain('日付「7-02-30」は実在しない日です（2月は29日まで）');
  });

  it('当てたあとも選び直せ、手で直した行は対象から外れる', () => {
    const f = file(1, [eraless(1, '6-08-12'), eraless(2, '6-08-13')]);
    const [r] = applyEra([f], 1, new Set([1, 2]), 'R');
    const [h] = applyEra([r!], 1, new Set([1, 2]), 'H');
    expect(h!.rows[0]!.date).toBe('1994-08-12');
    const edited = { ...h!, rows: [{ ...h!.rows[0]!, date: '2024-08-12', eraFilled: null }, h!.rows[1]!] };
    expect(eraTargets(edited.rows).map((t) => t.row.key)).toEqual([2]);
  });

  it('読めた日付・未入力の行・元号つきや4桁の年は対象にしない', () => {
    const rows = [
      { ...blankRow('2024-08-12'), key: 1, rawDate: 'R6.8.12', description: 'x', amountOut: '1' },
      { ...blankRow(''), key: 2, rawDate: '6-08-12' },
      eraless(3, '2024/08/12'),
      eraless(4, '6-8'),
    ];
    expect(eraTargets(rows)).toEqual([]);
  });
});

describe('列ずれの直し方（shiftFixPatch）', () => {
  const fix = { description: 'ｶｰﾄﾞ,ｺﾝﾋﾞﾆ', amountOut: 77000, amountIn: 0, balance: 4398000, category: '生活費', memo: 'メモ' };
  it('金額は欄の文字にし、分類は案件の分類にあるときだけ、メモは列があるときだけ写す', () => {
    expect(shiftFixPatch(fix, ['生活費'], true)).toEqual({ description: 'ｶｰﾄﾞ,ｺﾝﾋﾞﾆ', amountOut: '77000', amountIn: '', balance: '4398000', category: '生活費', memo: 'メモ' });
    expect(shiftFixPatch(fix, ['食費'], false)).toEqual({ description: 'ｶｰﾄﾞ,ｺﾝﾋﾞﾆ', amountOut: '77000', amountIn: '', balance: '4398000' });
    expect(shiftFixPatch({ ...fix, balance: null }, undefined, false).balance).toBe('');
    expect(shiftFixPatch({ ...fix, memo: undefined }, [], true).memo).toBe('');
  });
  it('直すと疑いは消え、入力の誤りもなくなる', () => {
    const r = { ...blankRow('2024-08-12'), description: 'ｶｰﾄﾞ', amountOut: 'ｺﾝﾋﾞﾆ', issues: ['項目が見出しより1個多い'] };
    const fixed = patchRow(r, shiftFixPatch(fix, [], false));
    expect(fixed.issues).toEqual([]);
    expect(validateEdit(fixed).error).toBeFalsy();
  });
});

describe('withNeighbors（前後の取引）', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1, null));
  const view = (entries: ReturnType<typeof withNeighbors>) =>
    entries.map((e) => `${e.gapBefore ? '|' : ''}${e.index}${e.hit ? '*' : ''}`).join(' ');

  it('該当行の前後を指定の行数だけ添え、離れた塊の間に切れ目を入れる', () => {
    expect(view(withNeighbors(rows(10), [2, 7], 1))).toBe('1 2* 3 |6 7* 8');
  });

  it('近い該当行の前後は重ねて1つの塊にする', () => {
    expect(view(withNeighbors(rows(10), [2, 4], 1))).toBe('1 2* 3 4* 5');
  });

  it('先頭・末尾では有る分だけ出す', () => {
    expect(view(withNeighbors(rows(4), [0, 3], 2))).toBe('0* 1 2 3*');
    expect(view(withNeighbors(rows(5), [0], 2))).toBe('0* 1 2');
  });

  it('未入力の行は前後に数えず飛ばし、切れ目にもしない', () => {
    const list = rows(6);
    list[1] = blankRow('');
    list[4] = blankRow('');
    expect(view(withNeighbors(list, [2], 1))).toBe('0 2* 3');
  });

  it('該当行が未入力でも近い取引を前後に出す', () => {
    const list = rows(5);
    list[2] = blankRow('');
    expect(view(withNeighbors(list, [2], 1))).toBe('1 2* 3');
  });
});

describe('sumAmounts', () => {
  it('カンマ入りも足し、空欄と読めない欄は 0 として数える', () => {
    expect(sumAmounts(['1,000', '', ' 250 ', 'abc'])).toBe(1250);
    expect(sumAmounts([])).toBe(0);
  });
});
