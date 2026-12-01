// 案件の JSON バックアップ（書き出し・読み込み）。値はすべて架空。

import { describe, expect, it } from 'vitest';
import { BASE_PATH, createApp } from '../app.js';
import { seedCase } from './helpers/fixtures.js';
import { useTestDb } from './helpers/testDb.js';

const db = useTestDb();
const API = `${BASE_PATH}/api/cases`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

async function exportJson(caseId: bigint) {
  const res = await createApp(db()).request(`${API}/${caseId}/export/json`);
  return { res, json: (await res.json()) as Json };
}

async function exportAllJson() {
  const res = await createApp(db()).request(`${BASE_PATH}/api/backups/export`);
  return { res, json: (await res.json()) as Json };
}

async function importJson(data: unknown, options: { restoreSettings?: boolean; name?: string; raw?: string } = {}) {
  const form = new FormData();
  form.append('file', new File([options.raw ?? JSON.stringify(data)], options.name ?? '架空.json', { type: 'application/json' }));
  if (options.restoreSettings) form.append('restoreSettings', 'true');
  const res = await createApp(db()).request(`${BASE_PATH}/api/backups/import`, { method: 'POST', body: form });
  return { status: res.status, json: (await res.json()) as Json };
}

const casesNamed = (name: string) => db().case.findMany({ where: { name } });

async function seedFull() {
  const seeded = await seedCase(db(), 'ZZQ架空商会', [
    { date: '2025-04-02', description: 'ZZQ架空入金', amountIn: 2000, balance: 12000, category: '生活費', memo: '架空メモ' },
    { date: '2025-04-01', description: 'ZZQ架空出金', amountOut: 1000, balance: 10000, isFlagged: true },
    { date: null, description: 'ZZQ日付なし', amountOut: 5 },
  ]);
  const { caseId } = seeded;
  await db().case.update({
    where: { id: caseId },
    data: {
      referenceDate: new Date('2025-03-31T00:00:00Z'),
      customPatterns: { 生活費: ['ZZQ架空'] },
      assigneeStaffId: 7,
      assigneeName: '架空 担当',
    },
  });
  await db().account.updateMany({
    where: { caseId },
    data: { holder: '架空 太郎', passbookBalance: 12000, hasAccruedInterest: true, passbookYears: { '2024': true }, printOrder: 2 },
  });
  // 取引の無い口座（通帳有無一覧にだけ残っているもの）
  await db().account.create({
    data: { caseId, accountNumber: '9999999', bankName: '架空信金', branchName: '駅前', accountType: '定期', certificateBalance: 300000, inventoryRemarks: '証書のみ', printOrder: 1 },
  });
  return seeded;
}

describe('書き出し', () => {
  it('Django 版と同じ形（version 1.1）に案件固有のパターンを足して書き出す', async () => {
    const { caseId } = await seedFull();
    const { res, json } = await exportJson(caseId);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(decodeURIComponent(res.headers.get('Content-Disposition')!)).toMatch(/_ZZQ架空商会_バックアップ_預貯金分析\.json$/);

    expect(json.version).toBe('1.1');
    expect(json.case).toMatchObject({ name: 'ZZQ架空商会', reference_date: '2025-03-31', custom_patterns: { 生活費: ['ZZQ架空'] } });
    expect(json.transactions.map((t: Json) => t.description)).toEqual(['ZZQ架空出金', 'ZZQ架空入金', 'ZZQ日付なし']);
    expect(json.transactions[1]).toMatchObject({
      date: '2025-04-02', bank_name: '架空銀行', account_number: '1234567', amount_in: 2000, category: '生活費', memo: '架空メモ', holder: '架空 太郎',
    });
    expect(json.accounts.map((a: Json) => a.account_number)).toEqual(['9999999', '1234567']);
    expect(json.statistics).toEqual({ total_transactions: 3, total_in: 2000, total_out: 1005 });
  });

  it('取引が無ければ書き出さない', async () => {
    const { caseId } = await seedCase(db());
    const { res, json } = await exportJson(caseId);
    expect(res.status).toBe(400);
    expect(json.error).toBe('エクスポートするデータがありません。');
  });

  it('全案件を、取引0件の案件と設定を含む1つのJSONへ書き出す', async () => {
    await seedFull();
    await seedCase(db(), 'ZZQ空案件');
    await db().appSetting.create({ data: { key: 'GIFT_THRESHOLD', value: 123456 } });

    const { res, json } = await exportAllJson();
    expect(res.status).toBe(200);
    expect(decodeURIComponent(res.headers.get('Content-Disposition')!)).toMatch(/_全案件バックアップ_預貯金分析\.json$/);
    expect(json).toMatchObject({ format: 'bank-analyzer-all-cases', version: '1.0', case_count: 2 });
    expect(json.cases.map((c: Json) => c.case.name)).toEqual(['ZZQ架空商会', 'ZZQ空案件']);
    expect(json.cases[0].transactions).toHaveLength(3);
    expect(json.cases[1].transactions).toEqual([]);
    expect(json.cases.every((c: Json) => c.settings === undefined)).toBe(true);
    expect(json.settings.GIFT_THRESHOLD).toBe(123456);
  });
});

describe('読み込み', () => {
  it('書き出したものを読み戻すと、同じ名前があれば「_復元1」で作り、取引の無い口座と通帳有無も戻る', async () => {
    const { caseId } = await seedFull();
    const exported = (await exportJson(caseId)).json;

    const res = await importJson(exported);
    expect(res.json).toMatchObject({ success: true, name: 'ZZQ架空商会_復元1', count: 3, message: '「ZZQ架空商会_復元1」として3件の取引を復元しました。' });

    const restored = (await casesNamed('ZZQ架空商会_復元1'))[0]!;
    expect(restored.customPatterns).toEqual({ 生活費: ['ZZQ架空'] });
    expect([restored.assigneeStaffId, restored.assigneeName]).toEqual([7, '架空 担当']);
    const again = (await exportJson(restored.id)).json;
    expect(again.transactions).toEqual(exported.transactions);
    expect(again.accounts).toEqual(exported.accounts);
    expect(again.case.reference_date).toBe('2025-03-31');

    const second = await importJson(exported);
    expect(second.json.name).toBe('ZZQ架空商会_復元2');
  });

  it('口座の名義の区分（相続人と氏名）も書き出して読み戻す。区分の無い古いファイルは被相続人', async () => {
    const { caseId } = await seedFull();
    await db().account.updateMany({ where: { caseId, accountNumber: '9999999' }, data: { holderRole: 'heir', holder: '架空　花子' } });
    const exported = (await exportJson(caseId)).json;
    expect(exported.accounts.map((a: Json) => [a.account_number, a.holder_role])).toEqual([
      ['9999999', 'heir'],
      ['1234567', 'decedent'],
    ]);

    const res = await importJson(exported);
    const restored = (await casesNamed(res.json.name))[0]!;
    const accounts = await db().account.findMany({ where: { caseId: restored.id }, orderBy: { accountNumber: 'asc' } });
    expect(accounts.map((a) => [a.accountNumber, a.holderRole, a.holder])).toEqual([
      ['1234567', 'decedent', '架空 太郎'],
      ['9999999', 'heir', '架空　花子'],
    ]);

    // 以前の書き出し（holder_role が無い）は被相続人として戻す
    const old = { ...exported, case: { ...exported.case, name: 'ZZQ架空旧形式' }, accounts: exported.accounts.map(({ holder_role: _r, ...a }: Json) => a) };
    old.accounts[0].holder = '架空　花子';
    await importJson(old);
    const oldCase = (await casesNamed('ZZQ架空旧形式'))[0]!;
    expect(new Set((await db().account.findMany({ where: { caseId: oldCase.id } })).map((a) => a.holderRole))).toEqual(new Set(['decedent']));
  });

  it('名義の区分が読めない・相続人なのに氏名が無い口座は弾き、案件も作らない', async () => {
    const { caseId } = await seedFull();
    const exported = (await exportJson(caseId)).json;
    const withAccount = (patch: Json, name: string) => ({
      ...exported,
      case: { ...exported.case, name },
      accounts: exported.accounts.map((a: Json, i: number) => (i === 0 ? { ...a, ...patch } : a)),
    });
    const bad = await importJson(withAccount({ holder_role: 'xxx' }, 'ZZQ架空区分違い'));
    expect(bad.status).toBe(400);
    expect(bad.json.error).toContain('名義の区分が正しくありません');
    const noName = await importJson(withAccount({ holder_role: 'heir', holder: '' }, 'ZZQ架空氏名なし'));
    expect(noName.status).toBe(400);
    expect(noName.json.error).toContain('相続人の口座に名義人の氏名がありません');
    expect([...(await casesNamed('ZZQ架空区分違い')), ...(await casesNamed('ZZQ架空氏名なし'))]).toHaveLength(0);
  });

  it('Django 版の 1.0（口座一覧・設定なし）も読む。名前が無ければ「インポート案件」', async () => {
    const res = await importJson({
      version: '1.0',
      case: {},
      transactions: [{ date: '2025-05-01T00:00:00', description: 'ZZQ架空', amount_out: '1,500', account_number: '' }],
    });
    expect(res.json).toMatchObject({ name: 'インポート案件', count: 1 });
    expect((await casesNamed('インポート案件'))[0]!.assigneeStaffId).toBeNull();
    const rows = await db().transaction.findMany({ include: { account: true } });
    expect(rows.map((r) => [r.account?.accountNumber, r.amountOut, r.category, r.descriptionSearch])).toEqual([
      ['unknown', 1500, '未分類', 'zzq架空'],
    ]);
  });

  it('読めない行は何件目かを示して弾き、案件も作らない（Django 版は空の案件が残った）', async () => {
    const res = await importJson({
      case: { name: 'ZZQ架空壊れ' },
      transactions: [{ date: '2025-05-01', amount_out: 1 }, { date: '2025-02-30', amount_out: 1 }],
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe('取引2件目: 日付の形式が正しくありません（YYYY-MM-DD）');
    const badAmount = await importJson({ case: { name: 'ZZQ架空壊れ' }, transactions: [{ amount_in: 'x' }] });
    expect(badAmount.json.error).toBe('取引1件目: 入金額が不正な値です');
    expect(await casesNamed('ZZQ架空壊れ')).toHaveLength(0);
  });

  it('取引の無いファイルは弾く（Django 版はエラー応答の JSON まで空の「インポート案件」にした）', async () => {
    const before = await db().case.count();
    expect((await importJson({ success: false, error: 'エクスポートするデータがありません。' })).json.error).toBe(
      '取引データが含まれていません。書き出したバックアップファイルを選んでください',
    );
    expect((await importJson({ case: { name: 'ZZQ架空空' }, transactions: [] })).json.error).toBe('取引データが0件です');
    expect(await db().case.count()).toBe(before);
  });

  it('未対応のバージョン・JSON でないファイル・拡張子違いは弾く', async () => {
    expect((await importJson({ version: '2.0' })).json.error).toBe('未対応のバージョン: 2.0');
    expect((await importJson(null, { raw: '{壊れ' })).json.error).toBe('JSONファイルを読めませんでした');
    expect((await importJson({}, { name: '架空.csv' })).json.error).toBe('JSONファイル（.json）を選択してください');
    const none = await createApp(db()).request(`${BASE_PATH}/api/backups/import`, { method: 'POST', body: new FormData() });
    expect(none.status).toBe(400);
  });

  it('設定の復元は指定したときだけ。分類パターンの形が違えば案件ごと戻す', async () => {
    const settings = { LARGE_AMOUNT_THRESHOLD: 700000, CLASSIFICATION_PATTERNS: { 生活費: ['ZZQ架空'] } };
    await db().appSetting.create({ data: { key: 'GIFT_THRESHOLD', value: 1 } });
    const data = { case: { name: 'ZZQ架空設定' }, transactions: [{ date: '2025-05-01', amount_in: 1 }], settings };

    await importJson(data);
    expect(await db().appSetting.count({ where: { key: 'LARGE_AMOUNT_THRESHOLD' } })).toBe(0);

    await importJson(data, { restoreSettings: true });
    const stored = Object.fromEntries((await db().appSetting.findMany()).map((r) => [r.key, r.value]));
    expect(stored).toEqual(settings);

    const bad = await importJson({ ...data, case: { name: 'ZZQ架空設定違い' }, settings: { CLASSIFICATION_PATTERNS: { 生活費: 'x' } } }, { restoreSettings: true });
    expect(bad.json.error).toBe('設定データの分類パターンが正しくありません');
    expect(await casesNamed('ZZQ架空設定違い')).toHaveLength(0);
  });

  it('全案件JSONを一括復元し、既存案件は上書きせず、空案件も戻す', async () => {
    await seedFull();
    await seedCase(db(), 'ZZQ空案件');
    const exported = (await exportAllJson()).json;

    const res = await importJson(exported);
    expect(res.json).toMatchObject({ success: true, bulk: true, count: 3, message: '2件の案件・3件の取引を復元しました。' });
    expect(res.json.cases.map((c: Json) => [c.name, c.count])).toEqual([
      ['ZZQ架空商会_復元1', 3],
      ['ZZQ空案件_復元1', 0],
    ]);
    expect(await casesNamed('ZZQ架空商会')).toHaveLength(1);
    expect(await casesNamed('ZZQ架空商会_復元1')).toHaveLength(1);
    expect(await casesNamed('ZZQ空案件_復元1')).toHaveLength(1);
  });

  it('一括JSONは全案件を検証してから復元し、不正な案件があれば1件も作らない', async () => {
    const before = await db().case.count();
    const res = await importJson({
      format: 'bank-analyzer-all-cases',
      version: '1.0',
      cases: [
        { case: { name: 'ZZQ先頭' }, transactions: [{ date: '2025-01-01', amount_in: 1 }] },
        { case: { name: 'ZZQ不正' }, transactions: [{ date: '2025-02-30', amount_in: 1 }] },
      ],
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toBe('案件2: 取引1件目: 日付の形式が正しくありません（YYYY-MM-DD）');
    expect(await db().case.count()).toBe(before);
  });

  it('一括JSONの設定は指定した場合だけ復元する', async () => {
    const data = {
      format: 'bank-analyzer-all-cases',
      version: '1.0',
      cases: [{ case: { name: 'ZZQ一括設定' }, transactions: [] }],
      settings: { LARGE_AMOUNT_THRESHOLD: 654321 },
    };
    await importJson(data);
    expect(await db().appSetting.findUnique({ where: { key: 'LARGE_AMOUNT_THRESHOLD' } })).toBeNull();

    await importJson(data, { restoreSettings: true });
    expect((await db().appSetting.findUnique({ where: { key: 'LARGE_AMOUNT_THRESHOLD' } }))?.value).toBe(654321);
  });
});
