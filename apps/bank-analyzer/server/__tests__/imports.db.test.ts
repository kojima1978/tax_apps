// 取込（ウィザードのプレビュー・確定と直接入力）の API。値はすべて架空。

import { describe, expect, it } from 'vitest';
import { BASE_PATH, createApp } from '../app.js';
import { seedCase } from './helpers/fixtures.js';
import { useTestDb } from './helpers/testDb.js';

const db = useTestDb();
const API = `${BASE_PATH}/api/cases`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

async function call(method: string, path: string, body?: unknown) {
  const res = await createApp(db()).request(`${API}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Json };
}

async function upload(caseId: bigint, files: Record<string, File>) {
  const form = new FormData();
  for (const [k, f] of Object.entries(files)) form.append(k, f);
  const res = await createApp(db()).request(`${API}/${caseId}/import/parse`, { method: 'POST', body: form });
  return { status: res.status, json: (await res.json()) as Json };
}

const HEADER = '日付,摘要,払戻額,お預り額,差引残高\n';
const csvFile = (name: string, body: string) => new File([HEADER + body], name, { type: 'text/csv' });

const account = (accountNumber: string) => ({ bankName: '架空銀行', branchName: '本店', accountType: '普通', accountNumber });

const rowsOf = (caseId: bigint) =>
  db().transaction.findMany({ where: { caseId }, orderBy: { id: 'asc' }, include: { account: true } });

it('AIの元分類を取込後も保持し、選んだ修正だけをルールと同時に反映する', async () => {
  const { caseId } = await seedCase(db());
  const base = { description: 'シゼイ', amountOut: '1000', aiCategory: '未分類' };
  const res = await call('POST', `/${caseId}/import/commit`, { files: [{ account: account('1234567'), rows: [
    { ...base, date: '2025-04-01', category: '税金' },
    { ...base, date: '2025-04-02' },
    { ...base, date: '2025-04-03' },
    { ...base, date: '2025-04-04', aiCategory: 'その他', category: '生活費' },
    { ...base, date: '2025-04-05', aiCategory: undefined, category: '税金' },
  ] }] });
  expect(res.json.imported).toBe(5);
  const review = async (body?: Json) => {
    const result = await createApp(db()).request(BASE_PATH + '/api/settings/ai-review', {
      method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: result.status, ...await result.json() as Json } as Json;
  };
  const before = await review();
  expect(before.unresolved).toBe(2);
  const rows = await rowsOf(caseId);
  const manual = await call('POST', `/${caseId}/categories/update`, { txId: Number(rows[1]!.id), category: '税金' });
  expect(manual.json.count).toBe(1);
  const history = async (scope: string) => {
    const result = await createApp(db()).request(BASE_PATH + '/api/settings/ai-review/history?scope=' + scope);
    return (await result.json() as Json).changes;
  };
  expect(await history('ai')).toHaveLength(3);
  expect(await history('unclassified')).toHaveLength(2);
  const data = await review();
  expect(data.groups).toHaveLength(2);
  expect(data.groups[0]).toMatchObject({ original: '未分類', category: '税金', count: 2, conflict: true });
  expect(data.groups[0].ids).toBeUndefined();
  const save = { action: 'save', version: data.current.version, rules: 'シゼイは税金', keys: [data.groups[0].key] };
  expect((await review({ ...save, keys: [before.groups[0].key] })).status).toBe(409);
  expect((await review({ action: 'hold', keys: [data.groups[1].key] })).status).toBe(200);
  expect((await review(save)).status).toBe(200);
  expect((await review(save)).status).toBe(409);
  const after = await review();
  expect(after.groups.map((g: Json) => g.status)).toEqual(['applied', 'hold']);
  expect(after.current.rules).toBe(save.rules);
  expect((await call('GET', `/${caseId}/import/format`)).json.classificationPrompt.currentRules).toBe(save.rules);
  await call('POST', `/${caseId}/history/undo`, { changeGroup: manual.json.changeGroup });
  expect((await history('ai'))[0]).toMatchObject({ oldCategory: '未分類', newCategory: '税金', revertedAt: expect.any(String) });
  expect((await review()).unresolved).toBe(2);
});

describe('プレビュー', () => {
  it('ファイルを読み、既存の取引との重複に印を付ける（書き込まない）', async () => {
    const { caseId } = await seedCase(db(), '架空 太郎', [
      { date: '2025-04-01', description: 'ZZQ架空商会', amountOut: 1000, balance: 9000 },
    ]);
    const res = await upload(caseId, {
      file_0: csvFile('架空_1234567.csv', 'R7.4.1,ZZQ架空商会,1000,,9000\nR7.4.2,ZZQ架空入金,,500,9500\n'),
    });
    expect(res.status).toBe(200);
    expect(res.json.files).toHaveLength(1);
    expect(res.json.files[0]).toMatchObject({ rowCount: 2, duplicateCount: 1, hasBalance: true });
    expect(res.json.files[0].detectedAccount.accountNumber).toBe('1234567');
    expect(res.json.files[0].rows.map((r: Json) => r.isDuplicate)).toEqual([true, false]);
    expect(await rowsOf(caseId)).toHaveLength(1);
  });

  it('読めないファイルは名前と詳細つきで弾く。ファイルが無ければ弾く', async () => {
    const { caseId } = await seedCase(db());
    const bad = await upload(caseId, { file_0: new File(['あいう\n1,2\n'], '架空.csv') });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toMatch(/^ファイル '架空\.csv' のエラー: /);
    expect(bad.json.details.type).toBeTypeOf('string');
    expect(bad.json.details.fileIndex).toBe(0);

    expect((await upload(caseId, {})).json.error).toBe('ファイルが見つかりません');
    const empty = await createApp(db()).request(`${API}/${caseId}/import/parse`, { method: 'POST' });
    expect(empty.status).toBe(400);
  });

  it('同名ファイルでも、列が足りないファイルを選択順で特定できる', async () => {
    const { caseId } = await seedCase(db());
    const result = await upload(caseId, {
      file_1: new File(['日付,摘要,払戻額\n2025/04/02,テスト,200\n'], '同名.csv'),
      file_0: csvFile('同名.csv', '2025/04/01,テスト,100,,900\n'),
    });
    expect(result.status).toBe(400);
    expect(result.json.details).toMatchObject({ type: 'format', fileIndex: 1, expected_value: '必須カラム: お預り額' });
    expect(await rowsOf(caseId)).toHaveLength(0);
  });
});

describe('重複の判定し直し', () => {
  it('画面で決めた口座で判定する。全ファイルで1つの索引を取り合い、書き込まない', async () => {
    const { caseId } = await seedCase(db(), '架空 太郎', [
      { date: '2025-04-01', description: 'ZZQ架空商会', amountOut: 1000, balance: 9000 },
    ]);
    const row = { date: '2025-04-01', description: 'ZZQ架空商会', amountOut: '1,000', amountIn: '', balance: '9000' };
    // ファイル名に口座番号が無いとプレビューでは重複にならない
    const preview = await upload(caseId, { file_0: csvFile('ZZQ架空通帳.csv', 'R7.4.1,ZZQ架空商会,1000,,9000\n') });
    expect(preview.json.files[0].duplicateCount).toBe(0);

    const res = await call('POST', `/${caseId}/import/check`, {
      files: [
        { account: account('1234567'), rows: [row] },
        { account: account('1234567'), rows: [row] },
        { account: account('7654321'), rows: [row] },
      ],
    });
    expect(res.json.files.map((f: Json) => f.marks.map((m: Json) => m.isDuplicate))).toEqual([[true], [false], [false]]);
    expect(res.json.files[0].marks[0].dupConfidence).toBe('high');
    expect(await rowsOf(caseId)).toHaveLength(1);
    expect((await call('POST', `/${caseId}/import/check`, { files: [{ account: account('1'), rows: [{ date: 'x' }] }] })).json.error).toBe(
      'ファイル1 行1: 日付の形式が正しくありません（YYYY-MM-DD）',
    );
  });
});

describe('確定', () => {
  const seedExisting = () =>
    seedCase(db(), '架空 太郎', [{ date: '2025-04-01', description: 'ZZQ架空商会', amountOut: 1000, balance: 9000 }]);
  const files = [
    {
      account: account('1234567'),
      rows: [
        { date: '2025-04-01', description: 'ZZQ架空商会', amountOut: 1000, amountIn: 0, balance: 9000 },
        { date: '2025-04-05', description: 'ZZQ架空商会', amountOut: 600000, amountIn: 0, balance: null },
      ],
    },
  ];

  it('重複は既定で除外する。分類と多額の印を付け、取込時の点数と履歴は残さない', async () => {
    const { caseId } = await seedExisting();
    await call('POST', `/${caseId}/patterns/add`, { category: '生活費', keyword: 'ZZQ架空商会', scope: 'case' });

    const res = await call('POST', `/${caseId}/import/commit`, { files });
    expect(res.json).toMatchObject({ imported: 1, skipped: 1, message: '1件の取引を取り込みました（1件の重複をスキップ）' });
    const rows = await rowsOf(caseId);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ amountOut: 600000, isLarge: true, category: '未分類', classificationScore: 0, balance: null });
    expect(rows[1]!.descriptionSearch).toBe('zzq架空商会');
    expect(rows[1]!.accountId).toBe(rows[0]!.accountId);
    expect(await db().classificationChange.count()).toBe(0);
  });

  it('「重複を除外」を外せば重複も入れる（Django 版は常に除外していた）', async () => {
    const { caseId } = await seedExisting();
    const res = await call('POST', `/${caseId}/import/commit`, { files, skipDuplicates: false });
    expect(res.json).toMatchObject({ imported: 2, skipped: 0, message: '2件の取引を取り込みました' });
    expect(await rowsOf(caseId)).toHaveLength(3);
  });

  it('口座をまたぐ同額の出入金に資金移動の印を付ける。口座は無ければ作る', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [
        { account: account('1111111'), rows: [{ date: '2025-05-01', description: 'ZZQ振替', amountOut: 300000 }] },
        { account: account('2222222'), rows: [{ date: '2025-05-02', description: 'ZZQ振替', amountIn: 300000 }] },
      ],
    });
    expect(res.json.imported).toBe(2);
    const rows = await rowsOf(caseId);
    expect(rows.map((r) => [r.account?.accountNumber, r.isTransfer])).toEqual([
      ['1111111', true],
      ['2222222', true],
    ]);
    expect(rows.every((r) => r.transferTo)).toBe(true);
  });

  it('1行でも読めなければ、どのファイルも入れない', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [
        { account: account('1111111'), rows: [{ date: '2025-05-01', description: 'ZZQ', amountOut: 1 }] },
        { account: account('2222222'), rows: [{ date: '2025-02-30', description: 'ZZQ', amountIn: 1 }] },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe('ファイル2 行1: 日付の形式が正しくありません（YYYY-MM-DD）');
    expect(await rowsOf(caseId)).toHaveLength(0);

    expect((await call('POST', `/${caseId}/import/commit`, { files: [] })).json.error).toBe('インポートデータがありません');
    expect((await call('POST', `/${caseId}/import/commit`, {})).status).toBe(400);
  });
});

describe('直接入力', () => {
  it('空の行は読み飛ばし、残高の空欄は「残高なし」で入れる', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/direct`, {
      rows: [
        { date: '2025-06-01', description: 'ZZQ架空', amountOut: '1,500', balance: '', ...account('7654321') },
        { date: '', description: '', amountOut: '' },
        { date: '2025-06-02', description: 'ZZQ架空2', amountIn: 2000, accountNumber: '' },
      ],
    });
    expect(res.json).toMatchObject({ count: 2, message: '2件の取引を登録しました。' });
    const rows = await rowsOf(caseId);
    expect(rows.map((r) => [r.account?.accountNumber, r.amountOut, r.amountIn, r.balance])).toEqual([
      ['7654321', 1500, 0, null],
      ['unknown', 0, 2000, null],
    ]);
    expect(rows[0]!.account?.bankName).toBe('架空銀行');
  });

  it('読めない金額や日付の無い行は行番号つきで弾き、何も入れない（Django 版は 0 円にしたり捨てたりしていた）', async () => {
    const { caseId } = await seedCase(db());
    const badAmount = await call('POST', `/${caseId}/import/direct`, {
      rows: [{ date: '2025-06-01', amountOut: 100 }, { date: '2025-06-02', amountOut: '1,2x' }],
    });
    expect(badAmount.json.error).toBe('行2: 出金額が不正な値です');
    const noDate = await call('POST', `/${caseId}/import/direct`, { rows: [{ description: 'ZZQ架空', amountOut: 100 }] });
    expect(noDate.json.error).toBe('行1: 日付を入力してください');
    expect(await rowsOf(caseId)).toHaveLength(0);
    expect((await call('POST', `/${caseId}/import/direct`, { rows: [{}] })).json.error).toBe('登録するデータがありません。');
  });
});

describe('分類・メモ・要確認の列（依頼24）', () => {
  const mixed = () =>
    new File(
      [
        '日付,摘要,払戻額,お預り額,差引残高,分類,メモ,要確認\n' +
          'R7.4.1,ZZQ架空商会,1000,,9000,生活費,,\n' +
          'R7.4.2,年金 ZZQ,,500,9500,,読めない字あり,○\n' +
          'R7.4.3,ZZQ架空店,200,,9300,ZZQ謎の分類,,たぶん\n',
      ],
      '架空_1234567.csv',
    );

  it('プレビューは CSV の分類・自動分類の見込み・知らない名前を分けて返し、選べる分類も付ける', async () => {
    const { caseId } = await seedCase(db());
    const res = await upload(caseId, { file_0: mixed() });
    expect(res.status).toBe(200);
    expect(res.json.categories).toContain('生活費');
    expect(res.json.categories).not.toContain('未分類');
    const rows = res.json.files[0].rows as Json[];
    expect(rows[0]).toMatchObject({ category: '生活費', autoCategory: '未分類' });
    expect(rows[1]).toMatchObject({ autoCategory: '年金', memo: '読めない字あり', flagged: true });
    expect(rows[1]).not.toHaveProperty('category');
    expect(rows[2]).toMatchObject({ unknownCategory: 'ZZQ謎の分類', flagUnreadable: 'たぶん' });
    expect(await rowsOf(caseId)).toHaveLength(0);
  });

  it('確定: 書かれた分類はそのまま入れ、空欄と知らない名前は未分類、メモと付箋も入れる', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [
        {
          account: account('1234567'),
          rows: [
            { date: '2025-04-01', description: 'ZZQ架空商会', amountOut: '1000', balance: '9000', category: '生活費' },
            { date: '2025-04-02', description: '年金 ZZQ', amountIn: '500', balance: '9500', memo: '読めない字あり', flagged: true },
            { date: '2025-04-03', description: 'ZZQ架空店', amountOut: '200', balance: '9300', category: 'ZZQ謎の分類' },
            { date: '2025-04-04', description: 'ZZQ架空店2', amountOut: '100', balance: '9200', category: '贈与' },
          ],
        },
      ],
    });
    expect(res.json).toMatchObject({ imported: 4, skipped: 0 });
    const rows = await rowsOf(caseId);
    expect(rows.map((r) => [r.category, r.classificationScore, r.memo, r.isFlagged])).toEqual([
      ['生活費', 0, null, false],
      ['未分類', expect.any(Number), '読めない字あり', true],
      ['未分類', expect.any(Number), null, false],
      ['贈与・教育費', 0, null, false],
    ]);
    expect(await db().classificationChange.count()).toBe(0);
  });

  it('分類が無い行はアプリ候補を確定せず未分類で取り込む', async () => {
    const { caseId } = await seedCase(db());
    await call('POST', `/${caseId}/import/commit`, {
      files: [{ account: account('1234567'), rows: [{ date: '2025-04-02', description: '年金 ZZQ', amountIn: '500' }] }],
    });
    const [row] = await rowsOf(caseId);
    expect([row!.category, row!.memo, row!.isFlagged]).toEqual(['未分類', null, false]);
  });

  it('取込後の結果に、AI・CSV分類とアプリ候補が違う摘要だけを学習候補としてまとめる', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [{
        account: account('1234567'),
        rows: [
          { date: '2025-05-01', description: 'ZZQ_AI_LEARNING', amountOut: '100', balance: '900', category: '税金', categorySource: 'csv' },
          { date: '2025-05-02', description: ' ZZQ_AI_LEARNING ', amountOut: '100', balance: '800', category: '税金', categorySource: 'csv' },
          { date: '2025-05-03', description: 'ZZQ_MANUAL', amountOut: '100', balance: '700', category: '生活費', categorySource: 'manual' },
        ],
      }],
    });
    expect(res.status).toBe(200);
    expect(res.json.summary.learningCandidates).toEqual([
      {
        key: '税金\u0000ZZQ_AI_LEARNING',
        category: '税金',
        description: 'ZZQ_AI_LEARNING',
        autoCategory: '未分類',
        count: 2,
      },
    ]);
  });

  it('相手の見つからない通帳間移動の件数を取込の知らせに書く', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [
        {
          account: account('1234567'),
          rows: [{ date: '2025-04-01', description: 'ZZQ架空', amountOut: '300000', category: '通帳間移動' }],
        },
      ],
    });
    expect(res.json.transferUnmatched).toBe(1);
    expect(res.json.message).toContain('通帳間移動のうち1件は相手の取引がまだ見つかっていません');
  });

  it('形式の案内は案件の設定を映す（設定で足した分類が出る）', async () => {
    const { caseId } = await seedCase(db());
    const before = await call('GET', `/${caseId}/import/format`);
    expect(before.json.giftThreshold).toBe(1_000_000);
    expect(before.json.categories.map((c: Json) => c.name)).not.toContain('ZZQ追加分類');
    await call('POST', `/${caseId}/patterns/add`, { category: 'ZZQ追加分類', keyword: 'ZZQキーワード', scope: 'case' });
    const after = await call('GET', `/${caseId}/import/format`);
    expect(after.json.categories).toContainEqual({ name: 'ZZQ追加分類', keywords: ['ZZQキーワード'] });
    expect(after.json.classificationPrompt).toMatchObject({ currentVersion: 1, currentRules: '' });

    const saved = await call('POST', `/${caseId}/import/classification-prompt`, { rules: '- ZZQ高額送金は要確認', note: '分類間違い' });
    expect(saved.status).toBe(200);
    expect(saved.json.message).toContain('分類依頼文 Ver.2');
    const withRule = await call('GET', `/${caseId}/import/format`);
    expect(withRule.json.classificationPrompt).toMatchObject({ currentVersion: 2, currentRules: '- ZZQ高額送金は要確認' });
  });
});

// 取込の結果（依頼25）。結果の件数と、画面のリンクが開く取引一覧（?tab=all）の件数が同じになること
describe('取込の結果', () => {
  it('件数ごとのリンク先の一覧が同じ件数になる。既存の取引との間・取引の無い年も返す', async () => {
    const { caseId } = await seedCase(db(), '架空 太郎', [{ date: '2023-01-10', description: 'ZZQ前から', amountIn: 10000, balance: 10000, memo: '前から' }]);
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [
        {
          account: account('1234567'),
          rows: [
            { date: '2025-04-01', description: 'ZZQ店', amountOut: 1000, balance: 9000, category: '生活費', categorySource: 'csv', memo: '確認', flagged: true },
            { date: '2025-04-02', description: 'ZZQ振替', amountOut: 600000, balance: 100000, category: '通帳間移動', categorySource: 'manual' },
            { date: '2025-04-03', description: 'ZZQ贈与', amountOut: 100000, balance: 0, category: '贈与・教育費', categorySource: 'remap' },
            { date: '2025-04-04', description: 'ZZQ不明', amountIn: 5, balance: 5 },
          ],
        },
        { account: account('7654321'), rows: [{ date: '2025-05-01', description: 'ZZQ入金', amountIn: 50000, balance: 50000 }] },
      ],
    });
    expect(res.status).toBe(200);
    const s = res.json.summary;
    expect(s).toMatchObject({ files: 2, imported: 5, skipped: 0 });
    expect(res.json.transferUnmatched).toBe(s.attention.transferUnmatched);
    expect(s.categories).toMatchObject({ csv: 1, manual: 1, remap: 1 });
    expect(s.attention).toEqual({ flagged: 1, memo: 1, large: 1, transferUnmatched: 1, gift: 1 });

    const [main, other] = s.accounts;
    expect(main).toMatchObject({
      accountNumber: '1234567',
      count: 4,
      totalOut: 701000,
      totalIn: 5,
      lastBalance: { date: '2025-04-04', amount: 5 },
      balanceErrors: 1,
      before: { from: '2023-01-10', to: '2023-01-10', count: 1 },
      overlap: null,
      emptyYears: [2024],
    });
    expect(main.gaps).toEqual([{ from: '2023-01-11', to: '2025-03-31', days: 811 }]);
    expect(other).toMatchObject({ accountNumber: '7654321', count: 1, before: null, balanceErrors: 0 });

    // 画面のリンク（lastImport.ts の txListLink と同じ形）で開いた一覧の件数
    const listed = async (extra: [string, string][]) => {
      const q = new URLSearchParams([['tab', 'all'], ['id_from', String(s.idFrom)], ['id_to', String(s.idTo)], ...extra]);
      return (await call('GET', `/${caseId}/dashboard?${q}`)).json.allTxs.total as number;
    };
    expect(await listed([])).toBe(s.imported);
    expect(await listed([['mark', 'flagged']])).toBe(s.attention.flagged);
    expect(await listed([['mark', 'memo']])).toBe(s.attention.memo);
    expect(await listed([['mark', 'large']])).toBe(s.attention.large);
    expect(await listed([['mark', 'transfer_unmatched']])).toBe(s.attention.transferUnmatched);
    expect(await listed([['category', '贈与・教育費']])).toBe(s.attention.gift);
    expect(await listed([['category', '未分類']])).toBe(s.categories.uncategorized);
    expect(await listed([['bank', '架空銀行'], ['account', '1234567']])).toBe(main.count);
    expect(await listed(main.balanceErrorIds.map((id: number) => ['id', String(id)] as [string, string]))).toBe(main.balanceErrors);
  });

  it('分類の列が無い CSV でも組み立てる（すべて未分類）', async () => {
    const { caseId } = await seedCase(db());
    const res = await call('POST', `/${caseId}/import/commit`, {
      files: [{ account: account('1111111'), rows: [{ date: '2025-05-01', description: 'ZZQ', amountOut: 1, balance: null }] }],
    });
    expect(res.json.summary.categories).toMatchObject({ csv: 0, manual: 0, remap: 0 });
    expect(res.json.summary.categories.auto + res.json.summary.categories.uncategorized).toBe(1);
    expect(res.json.summary.accounts[0].lastBalance).toBeNull();
  });
});
