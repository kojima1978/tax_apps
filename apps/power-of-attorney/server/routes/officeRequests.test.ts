import express from 'express';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyInstitution, emptyProcedure, type Institution } from '../../src/constants/financialProcedures.js';
import type { ImprovementChange, ImprovementRequest } from '../../src/constants/improvementRequests.js';

let server: Server;
let workDir: string;
let base: string;
let db: typeof import('../db.js');

beforeEach(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'office-requests-'));
  process.env.DATABASE_PATH = join(workDir, 'resources.sqlite');
  vi.resetModules();
  db = await import('../db.js');
  const { createFinancialProceduresRouter, seedFinancialInstitutions } = await import('./financialProcedures.js');
  const { createImprovementsRouter } = await import('./improvements.js');
  seedFinancialInstitutions();
  seedFinancialInstitutions();
  const app = express();
  app.use(express.json());
  app.use('/financial', createFinancialProceduresRouter());
  app.use('/requests', createImprovementsRouter());
  server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  db.closeDb();
  delete process.env.DATABASE_PATH;
  rmSync(workDir, { recursive: true, force: true });
});

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const operator = { 'x-operator-id': '42', 'x-operator-name': encodeURIComponent('架空 花子') };

it('金融機関の候補を重複なく登録し、確認情報・PDFを保存する', async () => {
  const seeded = await (await fetch(base + '/financial')).json() as Institution[];
  expect(seeded.filter((item) => item.name === '阿波銀行')).toHaveLength(1);
  expect(seeded.find((item) => item.name === '阿波銀行')?.procedures).toEqual({});

  const transactions = { ...emptyProcedure(), documents: '例の必要書類', checkedOn: '2026-12-17' };
  const institution = { ...emptyInstitution(), name: '試験銀行', procedures: { transactions } };
  expect((await fetch(base + '/financial', json('POST', institution))).status).toBe(400);
  transactions.sourceUrl = 'https://example.invalid/form';
  const response = await fetch(base + '/financial', json('POST', institution));
  expect(response.status).toBe(201);
  const created = await response.json() as Institution;
  expect(created.uuid).toMatch(/^[0-9a-f-]{36}$/);
  const procedure = created.procedureRefs.transactions;
  expect(await (await fetch(base + `/financial/procedures/${procedure.uuid}`)).json()).toMatchObject({
    id: procedure.id, institutionId: created.id, institutionUuid: created.uuid, documents: transactions.documents,
  });
  const path = `/financial/${created.id}`;
  expect((await fetch(base + path, json('PUT', { ...created, aliases: '別名' }))).status).toBe(200);
  expect(await (await fetch(base + `/financial/by-uuid/${created.uuid}`)).json()).toMatchObject({
    id: created.id, aliases: '別名', procedureRefs: { transactions: procedure },
  });
  expect((await fetch(base + path, json('PUT', created))).status).toBe(409);

  const form = new FormData();
  form.append('procedureType', 'transactions');
  form.append('pdf', new Blob(['%PDF-1.7\n']), 'example.pdf');
  form.append('category', 'document');
  form.append('displayName', '手続き書類');
  const saved = await (await fetch(base + path + '/pdfs', { method: 'POST', body: form })).json() as { id: number };
  const pdf = await fetch(base + path + `/pdfs/${saved.id}`);
  expect(pdf.headers.get('Content-Type')).toBe('application/pdf');
  expect(pdf.headers.get('Content-Disposition')).toBe('inline');
  expect(await pdf.text()).toBe('%PDF-1.7\n');
  expect((await fetch(base + `/financial/999/pdfs/${saved.id}`)).status).toBe(404);
  const example = new FormData();
  example.append('procedureType', 'transactions');
  example.append('category', 'example');
  example.append('pdf', new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' }), 'example.jpg');
  const uploaded = await fetch(base + path + '/pdfs', { method: 'POST', body: example });
  expect(uploaded.status).toBe(201);
  expect(saved).toMatchObject({ displayName: '手続き書類', version: 1 });
  const sample = await uploaded.json() as { id: number; category: string; mimeType: string };
  expect(sample).toMatchObject({ category: 'example', mimeType: 'image/jpeg' });
  expect(sample).toMatchObject({ displayName: '', version: 1 });
  const rename = { displayName: '記入案内', version: 1 };
  const renamed = await fetch(base + path + '/pdfs/' + sample.id, json('PUT', rename));
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toMatchObject({ id: sample.id, displayName: rename.displayName, version: 2 });
  expect((await fetch(base + path + '/pdfs/' + sample.id, json('PUT', rename))).status).toBe(409);
  const renameDocument = { displayName: '取引履歴の申請書', version: 1 };
  expect((await fetch(base + path + '/pdfs/' + saved.id, json('PUT', renameDocument))).status).toBe(200);
  expect((await fetch(base + path + '/pdfs/' + saved.id, json('PUT', renameDocument))).status).toBe(409);
  expect((await fetch(base + '/financial/999/pdfs/' + saved.id, json('PUT', { displayName: '', version: 2 }))).status).toBe(404);
  expect(await (await fetch(base + path + '/pdfs/' + saved.id)).text()).toBe('%PDF-1.7\n');
  const linked = await fetch(base + path + '/example-links', json('POST', { procedureType: 'transactions', url: 'https://example.invalid/sample.pdf' }));
  expect(linked.status).toBe(201);
  const link = await linked.json() as { id: number };
  expect(await (await fetch(base + path + '/example-links')).json()).toEqual([
    { id: link.id, procedureType: 'transactions', url: 'https://example.invalid/sample.pdf', displayName: '', version: 1, sortOrder: 2 },
  ]);
  const editLink = { url: 'https://example.invalid/updated.pdf', displayName: '記入例の案内', version: 1 };
  expect((await fetch(base + path + `/example-links/${link.id}`, json('PUT', editLink))).status).toBe(200);
  expect((await fetch(base + path + `/example-links/${link.id}`, json('PUT', editLink))).status).toBe(409);
  expect(await (await fetch(base + path + '/example-links')).json()).toEqual([
    { id: link.id, procedureType: 'transactions', url: editLink.url, displayName: editLink.displayName, version: 2, sortOrder: 2 },
  ]);
  expect((await fetch(base + path + '/example-links', json('POST', { procedureType: 'transactions', url: 'javascript:noop' }))).status).toBe(400);
  expect((await fetch(base + `/financial/999/example-links/${link.id}`, { method: 'DELETE' })).status).toBe(404);
  expect((await fetch(base + path + `/example-links/${link.id}`, { method: 'DELETE' })).status).toBe(204);
  const image = await fetch(base + path + '/pdfs/' + sample.id);
  expect(image.headers.get('Content-Type')).toBe('image/jpeg');
  expect(await (await fetch(base + path + '/pdfs')).json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: saved.id, category: 'document', mimeType: 'application/pdf', displayName: renameDocument.displayName, version: 2 }),
    expect.objectContaining({ id: sample.id, category: 'example', mimeType: 'image/jpeg', displayName: rename.displayName, version: 2 }),
  ]));
});

it('既存の書類URLを移行し、書類リンクを複数登録・編集できる', async () => {
  const seeded = await (await fetch(base + '/financial')).json() as Institution[];
  const institution = seeded[0];
  const procedure = institution.procedureRefs.balance;
  const legacyUrl = 'https://example.invalid/old.pdf';
  db.getDb().prepare('UPDATE financial_procedures SET form_url = ? WHERE id = ?').run(legacyUrl, procedure.id);
  db.closeDb();
  const path = `${base}/financial/${institution.id}/document-links`;
  const migrated = await (await fetch(path)).json() as { id: number; url: string; version: number }[];
  expect(migrated).toEqual([expect.objectContaining({ procedureType: 'balance', url: legacyUrl, displayName: '', version: 1 })]);
  const added = { procedureType: 'balance', url: 'https://example.invalid/second.pdf', displayName: '申請書' };
  const response = await fetch(path, json('POST', added));
  expect(response.status).toBe(201);
  const second = await response.json() as { id: number };
  expect((await fetch(path, json('POST', added))).status).toBe(409);
  const edited = { url: 'https://example.invalid/new.pdf', displayName: '残高証明書の申請書', version: 1 };
  expect((await fetch(`${path}/${migrated[0].id}`, json('PUT', edited))).status).toBe(200);
  expect((await fetch(`${path}/${migrated[0].id}`, json('PUT', edited))).status).toBe(409);
  expect((await fetch(`${path}/${second.id}`, json('PUT', { ...edited, version: 1 }))).status).toBe(409);
  expect((await fetch(`${path}/${second.id}`, json('PUT', { ...edited, url: 'javascript:noop' }))).status).toBe(400);
  expect(await (await fetch(path)).json()).toEqual([
    { id: migrated[0].id, procedureType: 'balance', url: edited.url, displayName: edited.displayName, version: 2, sortOrder: 0 },
    { id: second.id, ...added, version: 1, sortOrder: 1 },
  ]);
  expect(await (await fetch(`${base}/financial/procedures/${procedure.uuid}`)).json()).toMatchObject({ formUrl: edited.url });
  expect(await (await fetch(`${base}/financial/${institution.id}/example-links`)).json()).toEqual([]);
  expect((await fetch(`${path}/${migrated[0].id}`, { method: 'DELETE' })).status).toBe(204);
  db.closeDb();
  expect(await (await fetch(path)).json()).toEqual([{ id: second.id, ...added, version: 1, sortOrder: 1 }]);
});

it('書類と記入例を種類ごとに並べ替え、別の種類や新規登録を維持する', async () => {
  const seeded = await (await fetch(base + '/financial')).json() as Institution[];
  const institution = seeded[0];
  const path = `${base}/financial/${institution.id}`;
  for (const category of ['document', 'example'] as const) {
    const form = new FormData();
    form.append('procedureType', 'balance');
    form.append('category', category);
    form.append('pdf', new Blob(['%PDF-1.7\n']), 'sample.pdf');
    const file = await (await fetch(`${path}/pdfs`, { method: 'POST', body: form })).json() as { id: number; sortOrder: number };
    expect(file.sortOrder).toBe(1);
    const linkPath = `${path}/${category}-links`;
    const link = await (await fetch(linkPath, json('POST', { procedureType: 'balance', url: 'https://example.invalid/first' }))).json() as { id: number; sortOrder: number };
    expect(link.sortOrder).toBe(2);
    const previous = [{ kind: 'file', id: file.id }, { kind: 'link', id: link.id }];
    const order = [...previous].reverse();
    const payload = { procedureType: 'balance', category, previous, order };
    expect((await fetch(`${path}/resource-order`, json('PUT', { ...payload, order: [order[0], order[0]] }))).status).toBe(400);
    expect((await fetch(`${path}/resource-order`, json('PUT', payload))).status).toBe(204);
    expect((await fetch(`${path}/resource-order`, json('PUT', payload))).status).toBe(409);
    const added = await (await fetch(linkPath, json('POST', { procedureType: 'balance', url: 'https://example.invalid/next' }))).json() as { id: number; sortOrder: number };
    expect(added.sortOrder).toBe(3);
    db.closeDb();
    expect(await (await fetch(linkPath)).json()).toEqual([
      expect.objectContaining({ id: link.id, sortOrder: 1 }),
      expect.objectContaining({ id: added.id, sortOrder: 3 }),
    ]);
    expect(await (await fetch(`${path}/pdfs`)).json()).toContainEqual(expect.objectContaining({ id: file.id, category, sortOrder: 2 }));
  }
});

it('書類と記入例の選択したファイルとリンクを一括削除する', async () => {
  const institutions = await (await fetch(base + '/financial')).json() as Institution[];
  const path = `${base}/financial/${institutions[0].id}`;
  const createFile = async (category: 'document' | 'example', procedureType = 'balance') => {
    const form = new FormData();
    form.append('procedureType', procedureType);
    form.append('category', category);
    if (category === 'example') form.append('pdf', new Blob([new Uint8Array([255, 216, 255, 224])]), 'sample.jpg');
    else form.append('pdf', new Blob(['%PDF-1.7\n']), 'sample.pdf');
    const response = await fetch(`${path}/pdfs`, { method: 'POST', body: form });
    expect(response.status).toBe(201);
    return await response.json() as { id: number };
  };
  const docFile = await createFile('document');
  const exampleFile = await createFile('example');
  const otherProcedureFile = await createFile('document', 'transfer');
  for (const [category, file] of [['document', docFile], ['example', exampleFile]] as const) {
    const linkPath = `${path}/${category}-links`;
    const linkResponse = await fetch(linkPath, json('POST', { procedureType: 'balance', url: 'https://example.invalid/delete' }));
    const link = await linkResponse.json() as { id: number };
    const keepResponse = await fetch(linkPath, json('POST', { procedureType: 'balance', url: 'https://example.invalid/keep' }));
    const keep = await keepResponse.json() as { id: number };
    const items = [{ kind: 'file', id: file.id }, { kind: 'link', id: link.id }];
    const payload = { procedureType: 'balance', category, items };
    expect((await fetch(`${path}/resources/delete`, json('POST', { ...payload, items: [] }))).status).toBe(400);
    expect((await fetch(`${path}/resources/delete`, json('POST', { ...payload, items: [items[0], items[0]] }))).status).toBe(400);
    expect((await fetch(`${path}/resources/delete`, json('POST', { ...payload, items: [...items, { kind: 'file', id: otherProcedureFile.id }] }))).status).toBe(409);
    expect((await fetch(`${path}/pdfs/${file.id}`)).status).toBe(200);
    expect(await (await fetch(linkPath)).json()).toContainEqual(expect.objectContaining({ id: link.id }));
    expect((await fetch(`${path}/resources/delete`, json('POST', payload))).status).toBe(204);
    expect((await fetch(`${path}/pdfs/${file.id}`)).status).toBe(404);
    expect(await (await fetch(linkPath)).json()).toEqual([expect.objectContaining({ id: keep.id })]);
    expect((await fetch(`${path}/resources/delete`, json('POST', payload))).status).toBe(409);
    expect((await fetch(`${path}/pdfs/${otherProcedureFile.id}`)).status).toBe(200);
    if (category === 'document') expect((await fetch(`${path}/pdfs/${exampleFile.id}`)).status).toBe(200);
  }
});

it('改善依頼の本文と画像を編集し、操作者と前後の内容を版ごとに保存する', async () => {
  const form = new FormData();
  form.append('title', '表示の改善');
  form.append('description', 'テスト依頼');
  form.append('links', 'https://example.invalid/old');
  form.append('images', new Blob(['<svg/>']), 'invalid.svg');
  expect((await fetch(base + '/requests', { method: 'POST', body: form })).status).toBe(400);
  expect((await fetch(base + '/requests', { method: 'POST', headers: operator, body: form })).status).toBe(400);
  expect(await (await fetch(base + '/requests')).json()).toEqual([]);
  const imageBlob = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]);
  form.set('images', imageBlob, 'example.png');
  const submitted = await fetch(base + '/requests', { method: 'POST', headers: operator, body: form });
  expect(submitted.status).toBe(201);
  const item = await submitted.json() as ImprovementRequest;
  expect(item.app).toBe('委任状作成');
  expect(item.status).toBe('未対応');
  expect(item.reporterId).toBe(42);
  expect(item.links).toEqual(['https://example.invalid/old']);
  expect(item.uuid).toMatch(/^[0-9a-f-]{36}$/);
  const image = await fetch(base + `/requests/${item.id}/images/${item.images[0]}`);
  expect(image.headers.get('Content-Type')).toBe('image/png');
  const path = `/requests/${item.id}`;
  expect((await fetch(base + path, {
    method: 'PUT',
    headers: { ...operator, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: item.status, response: item.response, version: item.version, links: ['javascript:noop'] }),
  })).status).toBe(400);
  const edit = new FormData();
  for (const [key, value] of Object.entries({ title: '更新した件名', description: '更新した内容', status: '対応中', response: '調査中', version: String(item.version), retainedImageIds: '[]' })) edit.set(key, value);
  edit.set('images', imageBlob, 'new.png');
  edit.set('links', 'https://example.invalid/new');
  const editor = { 'x-operator-id': '86', 'x-operator-name': encodeURIComponent('架空 太郎') };
  const updated = await fetch(base + path, { method: 'PUT', headers: editor, body: edit });
  expect(updated.status).toBe(200);
  const after = await updated.json() as ImprovementRequest;
  expect(after).toMatchObject({ uuid: item.uuid, title: '更新した件名', description: '更新した内容', status: '対応中', reporterId: 42, version: item.version + 1 });
  expect(after.images).toHaveLength(1);
  expect(after.links).toEqual(['https://example.invalid/new']);
  expect(after.images[0]).not.toBe(item.images[0]);
  expect((await fetch(base + path + `/images/${item.images[0]}`)).status).toBe(200);
  expect((await fetch(base + path, { method: 'PUT', headers: editor, body: edit })).status).toBe(409);
  const history = await (await fetch(base + path + '/history')).json() as ImprovementChange[];
  expect(history).toHaveLength(2);
  expect(history[0]).toMatchObject({
    operatorId: 86, operatorName: '架空 太郎', action: 'update',
    before: { title: item.title, images: item.images, links: item.links }, after: { title: after.title, images: after.images, links: after.links },
  });
  expect(history[1]).toMatchObject({ operatorId: 42, action: 'create', before: null });
});

it('旧アプリのPDF・依頼画像・操作履歴を保持して一度だけ移す', async () => {
  const { importOfficeData } = await import('../importOfficeData.js');
  const { migrateOfficeSchema } = await import('../officeSchema.js');
  const source = new Database(':memory:');
  const target = new Database(':memory:');
  db.initSchema(source);
  db.initSchema(target);
  try {
    const bankId = 37;
    const details = { ...emptyInstitution(), name: '旧銀行', procedures: { transactions: { ...emptyProcedure(), notes: '旧注意事項' } } };
    source.prepare('INSERT INTO financial_institutions (id, name_key, version, details_json) VALUES (?, ?, 3, ?)').run(bankId, '旧銀行', JSON.stringify(details));
    const pdf = Buffer.from('%PDF-1.7');
    source.prepare('INSERT INTO financial_procedure_pdfs (id, institution_id, procedure_type, filename, content) VALUES (54, ?, ?, ?, ?)').run(bankId, 'balance', 'test.pdf', pdf);
    const request = source.prepare("INSERT INTO improvement_requests (id, app, title, description, reporter, status) VALUES (91, '委任状作成', '依頼', '内容', '旧登録者', '対応中')").run();
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    source.prepare('INSERT INTO improvement_images (request_id, mime_type, content) VALUES (?, ?, ?)').run(request.lastInsertRowid, 'image/png', bytes);
    source.prepare("INSERT INTO audit_logs (target_type, target_id, target_name, action) VALUES ('financial_institution', ?, '金融機関', 'update')").run(String(bankId));
    expect(importOfficeData(source, target)).toMatchObject({
      financial_procedure_pdfs: 1, improvement_requests: 1, improvement_images: 1, financialInstitutionAudits: 1,
    });
    migrateOfficeSchema(target);
    expect(importOfficeData(source, target)).toEqual({ alreadyImported: true });
    expect(target.prepare('SELECT content FROM financial_procedure_pdfs').pluck().get()).toEqual(pdf);
    expect(target.prepare('SELECT content FROM improvement_images').pluck().get()).toEqual(bytes);
    expect(target.prepare('SELECT status FROM improvement_requests').pluck().get()).toBe('対応中');
    expect(target.prepare('SELECT id, uuid, name, version FROM financial_institutions').get()).toMatchObject({ id: bankId, name: '旧銀行', version: 3, uuid: expect.any(String) });
    const uuid = target.prepare('SELECT uuid FROM financial_procedures WHERE procedure_type = ?').pluck().get('transactions');
    migrateOfficeSchema(target);
    expect(target.prepare('SELECT id, uuid, notes FROM financial_procedures WHERE procedure_type = ?').get('transactions')).toMatchObject({ uuid, notes: '旧注意事項' });
    expect(target.prepare('SELECT id FROM financial_procedure_pdfs').pluck().get()).toBe(54);
    expect(target.prepare('SELECT id, reporter, reporter_id FROM improvement_requests').get()).toEqual({ id: 91, reporter: '旧登録者', reporter_id: null });
    expect(target.prepare('SELECT request_id, action, operator_id FROM improvement_request_history').get()).toEqual({ request_id: 91, action: 'baseline', operator_id: null });
    expect(target.pragma('foreign_key_check')).toEqual([]);
  } finally {
    source.close();
    target.close();
  }
});
