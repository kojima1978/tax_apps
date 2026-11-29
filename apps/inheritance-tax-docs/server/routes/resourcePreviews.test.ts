import express from 'express';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrategyWorkbook } from '../../src/utils/strategyTable';
import { STRATEGY_SAMPLE } from '../../src/constants/strategyTable';

let directory: string;
let uploads: string;
let db: typeof import('../db.js');
let appServer: Server;
let converterServer: Server;
let base: string;
let conversions: number;
let invalidPdf: boolean;
let onConvert: (() => void) | undefined;
const listen = (app: express.Express) => new Promise<Server>((resolve) => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
const url = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
function resource(filename: string, content: string | Uint8Array) {
  writeFileSync(join(uploads, filename), content);
  return Number(db.getDb().prepare('INSERT INTO resources (title, filename) VALUES (?, ?)').run('印刷資料', filename).lastInsertRowid);
}

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'resource-preview-test-'));
  uploads = join(directory, 'uploads'); mkdirSync(uploads);
  process.env.DATABASE_PATH = join(directory, 'test.sqlite');
  vi.resetModules();
  db = await import('../db.js');
  const converter = express();
  conversions = 0; invalidPdf = false; onConvert = undefined;
  converter.post('/forms/libreoffice/convert', (_req, res) => {
    conversions++; onConvert?.();
    res.type('application/pdf').send(invalidPdf ? 'broken' : '%PDF-1.7 converted');
  });
  converterServer = await listen(converter);
  const app = express();
  const { createResourcePreviewsRouter } = await import('./resourcePreviews.js');
  const { createResourceFilesRouter } = await import('./resourceFiles.js');
  app.use('/resources', createResourcePreviewsRouter(uploads, url(converterServer)));
  app.use('/files', createResourceFilesRouter(uploads));
  appServer = await listen(app); base = url(appServer);
});
afterEach(async () => {
  await Promise.all([appServer, converterServer].map((server) => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); })));
  db.closeDb(); delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

describe('参考資料の共通プレビュー', () => {
  it('PDF・画像をinlineで返し、元ファイルのDLを維持する', async () => {
    const id = resource('test.pdf', '%PDF-1.7 original');
    const response = await fetch(`${base}/resources/${id}/preview`);
    expect(response.headers.get('content-disposition')).toBe('inline');
    expect(response.headers.get('content-type')).toContain('application/pdf');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('%PDF-1.7 original');
    const imageId = resource('image.png', 'image');
    expect((await fetch(`${base}/resources/${imageId}/preview`)).headers.get('content-type')).toContain('image/png');
    expect((await fetch(`${base}/files/test.pdf`)).headers.get('content-disposition')).toContain('attachment');
    expect(conversions).toBe(0);
  });

  it('対策一覧表は変換せず全10行と備考を原稿として読み戻す', async () => {
    const rows = STRATEGY_SAMPLE.map((row) => [...row] as typeof row);
    rows[0][1] = 'Excelで変更した対策';
    const id = resource('strategies.xlsx', await createStrategyWorkbook({ title: '原稿の題名', rows, note: '補足' }));
    const response = await fetch(`${base}/resources/${id}/preview`);
    expect(await response.json()).toEqual({ kind: 'strategy', document: { title: '原稿の題名', rows, note: '補足' } });
    expect(conversions).toBe(0);
  });

  it('Office変換をキャッシュし、内容が変われば新しく生成する', async () => {
    const id = resource('reference.docx', 'first');
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(200);
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(200);
    expect(conversions).toBe(1);
    writeFileSync(join(uploads, 'reference.docx'), 'second');
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(200);
    expect(conversions).toBe(2);
    expect(readdirSync(join(uploads, '.preview-cache')).every((name) => name.endsWith('.pdf'))).toBe(true);
  });

  it('同じ原稿を同時に開いても変換は1回にまとめる', async () => {
    const id = resource('same.doc', 'same');
    const results = await Promise.all(Array.from({ length: 4 }, () => fetch(`${base}/resources/${id}/preview`)));
    expect(results.every((response) => response.status === 200)).toBe(true);
    expect(conversions).toBe(1);
  });

  it('変換に失敗した一時ファイルを残さず再試行できる', async () => {
    const id = resource('retry.xlsx', 'not-an-app-workbook');
    invalidPdf = true;
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(503);
    expect(readdirSync(join(uploads, '.preview-cache'))).toEqual([]);
    invalidPdf = false;
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(200);
    expect(conversions).toBe(2);
  });

  it('削除中の資料・パストラバーサル・キャッシュの直接取得を拒否する', async () => {
    const id = resource('deleted.docx', 'document');
    onConvert = () => { db.getDb().prepare("UPDATE resources SET deleted_at = datetime('now') WHERE id = ?").run(id); };
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(404);
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(404);
    const cached = readdirSync(join(uploads, '.preview-cache'))[0];
    expect((await fetch(`${base}/files/${encodeURIComponent(`.preview-cache/${cached}`)}`)).status).toBe(404);
    db.getDb().prepare('INSERT INTO resources (title, filename) VALUES (?, ?)').run('invalid', '../secret.pdf');
    const invalid = db.getDb().prepare("SELECT id FROM resources WHERE title = 'invalid'").get() as { id: number };
    expect((await fetch(`${base}/resources/${invalid.id}/preview`)).status).toBe(404);
  });

  it('未対応形式・外部リンク・存在しない資料にはファイルを返さない', async () => {
    const id = resource('archive.zip', 'zip');
    expect((await fetch(`${base}/resources/${id}/preview`)).status).toBe(415);
    expect((await fetch(`${base}/resources/9999/preview`)).status).toBe(404);
    const external = db.getDb().prepare('INSERT INTO resources (title, url) VALUES (?, ?)').run('external', 'https://example.invalid');
    expect((await fetch(`${base}/resources/${external.lastInsertRowid}/preview`)).status).toBe(404);
  });
});
