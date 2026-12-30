import express from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUIDELINE_DEFAULT, EMPTY_GUIDELINE_META, type GuidelineDocumentData } from '../../src/constants/guideline';

let directory: string;
let db: typeof import('../db.js');
let server: Server;
let base: string;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'guideline-test-'));
  process.env.DATABASE_PATH = join(directory, 'test.sqlite');
  vi.resetModules();
  db = await import('../db.js');
  const legacy = GUIDELINE_DEFAULT.map((block, index) => index === 0 ? { ...block, text: '保存済み標準版' } : block);
  db.getDb().prepare('INSERT INTO inheritance_guideline VALUES (1, ?, 3)').run(JSON.stringify(legacy));
  const app = express();
  app.use(express.json());
  const { createGuidelineRouter } = await import('./guideline.js');
  app.use('/guideline', createGuidelineRouter());
  server = await new Promise<Server>(resolve => { const listening = app.listen(0, '127.0.0.1', () => resolve(listening)); });
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/guideline';
});
afterEach(async () => {
  await new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); });
  db.closeDb(); delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});
const get = async (path: string) => (await fetch(base + path)).json();
const write = (path: string, body: unknown, method = 'POST') => fetch(base + path, {
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

describe('相続ガイドラインの文書管理', () => {
  it('既存標準版を移行し、原本と移行時点を履歴に保持する', async () => {
    const standard = await get('/');
    expect(standard.blocks[0].text).toBe('保存済み標準版');
    expect(standard.version).toBe(3);
    const history = await get('/documents/standard/history');
    expect(history.map((entry: { version: number }) => entry.version)).toEqual([3, 0]);
    expect(history[1].blocks).toEqual(GUIDELINE_DEFAULT);
  });

  it('テンプレートから顧客別文書を作り、追加・削除・並べ替えと復元を版管理する', async () => {
    const meta = { ...EMPTY_GUIDELINE_META, name: '相談用' };
    const template = await (await write('/documents', { kind: 'template', sourceId: 'standard', meta })).json() as GuidelineDocumentData;
    const customer = await (await write('/documents', {
      kind: 'customer', sourceId: template.id, meta: { ...meta, customer: 'テスト顧客', date: '2026-12-27', contact: '担当' },
    })).json() as GuidelineDocumentData;
    expect(customer.id).not.toBe(template.id);
    const blocks = [customer.blocks[0], customer.blocks[2], { kind: 'item', text: '追加項目' }, customer.blocks[1]];
    const path = '/documents/' + customer.id;
    expect((await write(path, { ...customer, blocks }, 'PUT')).status).toBe(200);
    expect((await write(path, { ...customer, blocks }, 'PUT')).status).toBe(409);
    expect((await get(path)).blocks).toEqual(blocks);
    expect((await get('/documents/' + template.id)).blocks).toEqual(template.blocks);
    const history = await get(path + '/history');
    expect(history.map((entry: { version: number }) => entry.version)).toEqual([2, 1]);
    expect((await write(path, { ...history[1], version: 2 }, 'PUT')).status).toBe(200);
    expect((await get(path)).blocks).toEqual(customer.blocks);
    expect((await get(path)).version).toBe(3);
    expect((await get('/')).version).toBe(3);
  });

  it('空欄・タイトルなし・顧客名なしの保存を拒否する', async () => {
    const current = await get('/');
    for (const blocks of [[], [{ kind: 'heading', text: '見出し' }], [{ kind: 'title', text: '' }]]) {
      expect((await write('/', { ...current, blocks }, 'PUT')).status).toBe(400);
    }
    expect((await write('/documents', { kind: 'customer', sourceId: 'standard', meta: { ...EMPTY_GUIDELINE_META, name: '顧客文書' } })).status).toBe(400);
  });
});
