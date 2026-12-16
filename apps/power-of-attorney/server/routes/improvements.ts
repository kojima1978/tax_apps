import { randomUUID } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import multer from 'multer';
import {
  IMPROVEMENT_APP, IMPROVEMENT_STATUSES, MAX_IMPROVEMENT_IMAGES, MAX_IMPROVEMENT_IMAGE_BYTES, MAX_IMPROVEMENT_LINKS,
  type ImprovementChange, type ImprovementRequest, type ImprovementSnapshot,
} from '../../src/constants/improvementRequests.js';
import { getDb } from '../db.js';

type RequestRow = Omit<ImprovementRequest, 'images' | 'links'>;
const SELECT = `SELECT id, uuid, app, title, description, reporter, reporter_id AS reporterId, status, response,
  version, created_at AS createdAt, updated_at AS updatedAt FROM improvement_requests`;

function imageType(bytes: Buffer): string | undefined {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

function operatorFrom(req: Request): { id: number; name: string } | null {
  const value = req.header('x-operator-name') ?? '';
  const rawId = req.header('x-operator-id') ?? '';
  if (!/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  let name: string;
  try { name = decodeURIComponent(value); } catch { name = value; }
  return name.trim() ? { id, name: name.trim().slice(0, 120) } : null;
}

function withAttachments(row: RequestRow): ImprovementRequest {
  const images = getDb().prepare('SELECT id FROM improvement_images WHERE request_id = ? AND removed_at IS NULL ORDER BY id').all(row.id) as { id: number }[];
  const links = getDb().prepare('SELECT url FROM improvement_links WHERE request_id = ? ORDER BY position').pluck().all(row.id) as string[];
  return { ...row, images: images.map(({ id }) => id), links };
}

function snapshot({ title, description, status, response, images, links }: ImprovementRequest): ImprovementSnapshot {
  return { title, description, status, response, images, links };
}

function parseLinks(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  const entries: unknown = typeof value === 'string' ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : value;
  if (!Array.isArray(entries) || entries.length > MAX_IMPROVEMENT_LINKS) throw new Error('関連リンクは5件まで登録できます。');
  return [...new Set(entries.map((entry: unknown) => {
    if (typeof entry !== 'string' || entry.length > 2000 || !/^https?:\/\//i.test(entry) || !URL.canParse(entry)) {
      throw new Error('関連リンクはhttp://またはhttps://で始まるURLを1行に1件入力してください。');
    }
    const url = new URL(entry);
    if (url.username || url.password || url.href.length > 2000) throw new Error('関連リンクのURLを確認してください。');
    return url.href;
  }))];
}

function replaceLinks(id: number | bigint, links: string[]): void {
  const db = getDb();
  db.prepare('DELETE FROM improvement_links WHERE request_id = ?').run(id);
  const insert = db.prepare('INSERT INTO improvement_links (request_id, position, url) VALUES (?, ?, ?)');
  links.forEach((url, position) => insert.run(id, position, url));
}

function saveHistory(item: ImprovementRequest, actor: { id: number; name: string }, previous?: ImprovementRequest): void {
  getDb().prepare(`
    INSERT INTO improvement_request_history (request_id, version, action, operator_id, operator_name, before_json, after_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(item.id, item.version, previous ? 'update' : 'create', actor.id, actor.name,
    previous ? JSON.stringify(snapshot(previous)) : null, JSON.stringify(snapshot(item)));
}

function readImages(req: Request) {
  const images = (req.files as Express.Multer.File[] | undefined ?? []).map(({ buffer }) => ({ buffer, mimeType: imageType(buffer) }));
  return images.some(({ mimeType }) => !mimeType) ? null : images;
}

function insertImages(id: number | bigint, images: NonNullable<ReturnType<typeof readImages>>): void {
  const insert = getDb().prepare('INSERT INTO improvement_images (request_id, mime_type, content) VALUES (?, ?, ?)');
  for (const { buffer, mimeType } of images) insert.run(id, mimeType, buffer);
}

function parseRetained(raw: unknown): number[] | undefined {
  if (raw === undefined) return undefined;
  const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!Array.isArray(value) || !value.every((id) => Number.isSafeInteger(id) && id > 0) || new Set(value).size !== value.length) {
    throw new Error('残す画像の指定が正しくありません。');
  }
  return value;
}

function readText(value: unknown, max: number): string | null {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) return null;
  return value.trim();
}

export function createImprovementsRouter(): Router {
  const router = Router();
  const parseUpload = multer({ storage: multer.memoryStorage(), limits: {
    fileSize: MAX_IMPROVEMENT_IMAGE_BYTES, files: MAX_IMPROVEMENT_IMAGES, fields: 7, fieldSize: 16000,
  } }).array('images', MAX_IMPROVEMENT_IMAGES);
  const upload: RequestHandler = (req, res, next) => {
    if (!operatorFrom(req)) {
      res.status(400).json({ error: '社員台帳から操作者を選んでください。' });
      return;
    }
    parseUpload(req, res, (error: unknown) => {
      if (error) res.status(400).json({ error: '画像は1枚5MB以内、3枚まで登録できます。' });
      else next();
    });
  };

  router.get('/', (_req, res) => {
    const rows = getDb().prepare(`${SELECT} ORDER BY updated_at DESC, id DESC`).all() as RequestRow[];
    res.json(rows.map(withAttachments));
  });
  router.get('/by-uuid/:uuid', (req, res) => {
    const row = getDb().prepare(`${SELECT} WHERE uuid = ?`).get(req.params.uuid) as RequestRow | undefined;
    if (!row) { res.sendStatus(404); return; }
    res.json(withAttachments(row));
  });
  router.post('/', upload, (req, res) => {
    const actor = operatorFrom(req)!;
    const title = readText(req.body?.title, 120);
    const description = readText(req.body?.description, 4000);
    if (!title || !description) {
      res.status(400).json({ error: '件名120字以内・依頼内容4000字以内を入力してください。' });
      return;
    }
    const images = readImages(req);
    if (!images) {
      res.status(400).json({ error: '画像はPNG・JPEG・WebP形式を選んでください。' });
      return;
    }
    const db = getDb();
    let links: string[];
    try { links = parseLinks(req.body?.links) ?? []; }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
    const saved = db.transaction(() => {
      const result = db.prepare('INSERT INTO improvement_requests (uuid, app, title, description, reporter, reporter_id) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), IMPROVEMENT_APP, title, description, actor.name, actor.id);
      insertImages(result.lastInsertRowid, images);
      replaceLinks(result.lastInsertRowid, links);
      const item = withAttachments(db.prepare(`${SELECT} WHERE id = ?`).get(result.lastInsertRowid) as RequestRow);
      saveHistory(item, actor);
      return item;
    })();
    res.status(201).json(saved);
  });
  router.put('/:id', upload, (req, res) => {
    const actor = operatorFrom(req)!;
    const status = IMPROVEMENT_STATUSES.find((item) => item === req.body?.status);
    const response = req.body?.response;
    const version = Number(req.body?.version);
    const title = req.body?.title === undefined ? undefined : readText(req.body.title, 120);
    const description = req.body?.description === undefined ? undefined : readText(req.body.description, 4000);
    if (!status || typeof response !== 'string' || response.length > 4000 || !Number.isSafeInteger(version) || version < 1) {
      res.status(400).json({ error: '対応状況と、4000字以内の対応メモを入力してください。' });
      return;
    }
    if (title === null || description === null) {
      res.status(400).json({ error: '件名120字以内・依頼内容4000字以内を入力してください。' });
      return;
    }
    let retained: number[] | undefined;
    try { retained = parseRetained(req.body?.retainedImageIds); }
    catch { res.status(400).json({ error: '残す画像の指定が正しくありません。' }); return; }
    let links: string[] | undefined;
    try { links = parseLinks(req.body?.links); }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
    const images = readImages(req);
    if (!images) {
      res.status(400).json({ error: '画像はPNG・JPEG・WebP形式を選んでください。' });
      return;
    }
    const db = getDb();
    const result = db.transaction(() => {
      const find = db.prepare(`${SELECT} WHERE id = ?`);
      const row = find.get(req.params.id) as RequestRow | undefined;
      if (!row) return { status: 404, error: '改善依頼が見つかりません。' };
      if (row.version !== version) return { status: 409, error: '他の利用者が更新しました。入力を控えてから一覧を読み直してください。' };
      const previous = withAttachments(row);
      const linksChanged = links !== undefined && (links.length !== previous.links.length || links.some((url, index) => url !== previous.links[index]));
      const keep = retained ?? previous.images;
      if (keep.some((id) => !previous.images.includes(id)) || keep.length + images.length > MAX_IMPROVEMENT_IMAGES) {
        return { status: 400, error: 'この依頼の画像だけを残せます。追加分を含めて3枚までにしてください。' };
      }
      const nextTitle = title ?? row.title;
      const nextDescription = description ?? row.description;
      const nextResponse = response.trim();
      if (nextTitle === row.title && nextDescription === row.description && nextResponse === row.response &&
        status === row.status && keep.length === previous.images.length && images.length === 0 && !linksChanged) {
        return { status: 200, item: previous };
      }
      const remove = db.prepare("UPDATE improvement_images SET removed_at = datetime('now') WHERE request_id = ? AND id = ?");
      for (const id of previous.images) if (!keep.includes(id)) remove.run(row.id, id);
      insertImages(row.id, images);
      if (linksChanged && links) replaceLinks(row.id, links);
      db.prepare(`
        UPDATE improvement_requests SET title = ?, description = ?, status = ?, response = ?, version = version + 1, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextTitle, nextDescription, status, nextResponse, row.id);
      const item = withAttachments(find.get(row.id) as RequestRow);
      saveHistory(item, actor, previous);
      return { status: 200, item };
    }).immediate();
    res.status(result.status).json(result.item ?? { error: result.error });
  });
  router.get('/:id/history', (req, res) => {
    if (!getDb().prepare('SELECT 1 FROM improvement_requests WHERE id = ?').get(req.params.id)) {
      res.sendStatus(404);
      return;
    }
    type HistoryRow = Omit<ImprovementChange, 'before' | 'after'> & { beforeJson: string | null; afterJson: string };
    const rows = getDb().prepare(`
      SELECT id, version, action, operator_id AS operatorId, operator_name AS operatorName, created_at AS createdAt,
        before_json AS beforeJson, after_json AS afterJson FROM improvement_request_history WHERE request_id = ? ORDER BY version DESC
    `).all(req.params.id) as HistoryRow[];
    res.json(rows.map(({ beforeJson, afterJson, ...row }) => ({
      ...row, before: beforeJson === null ? null : JSON.parse(beforeJson), after: JSON.parse(afterJson),
    })));
  });
  router.get('/:id/images/:imageId', (req, res) => {
    const image = getDb().prepare('SELECT mime_type, content FROM improvement_images WHERE request_id = ? AND id = ?')
      .get(req.params.id, req.params.imageId) as { mime_type: string; content: Buffer } | undefined;
    if (!image) { res.sendStatus(404); return; }
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).type(image.mime_type).send(image.content);
  });
  return router;
}
