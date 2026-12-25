import { Router, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import {
  INSTITUTION_TYPES, PROCEDURE_FIELDS, PROCEDURE_TYPES, REGIONS, emptyInstitution, emptyProcedure,
  type Institution, type InstitutionInput, type Procedure, type ProcedureRef, type ProcedureType,
} from '../../src/constants/financialProcedures.js';
import { findInstitutionError, isUrlOrEmpty } from '../../src/utils/powerOfAttorney/institutionForm.js';
import { getDb, writeAuditLog } from '../db.js';
import { INSTITUTION_SEEDS } from '../financialInstitutionSeeds.js';

type InstitutionRow = Omit<Institution, 'procedures' | 'procedureRefs'>;
type ProcedureRow = Procedure & ProcedureRef & { institutionId: number; type: ProcedureType };
const INSTITUTION_SELECT = `SELECT id, uuid, name, aliases, region, kind, website, version,
  name_checked_on AS nameCheckedOn, updated_at AS updatedAt FROM financial_institutions`;
const PROCEDURE_SELECT = `SELECT id, uuid, institution_id AS institutionId, procedure_type AS type,
  documents, submission, fees, notes, COALESCE((SELECT url FROM financial_procedure_document_links WHERE procedure_id = financial_procedures.id ORDER BY sort_order, id LIMIT 1), form_url) AS formUrl, source_url AS sourceUrl, contact, checked_on AS checkedOn FROM financial_procedures`;

const nameKey = (value: string) => value.normalize('NFKC').replace(/\s/g, '').toLowerCase();

function toInstitution(row: InstitutionRow, rows: ProcedureRow[]): Institution {
  const procedureRefs = {} as Institution['procedureRefs'];
  const procedures: Institution['procedures'] = {};
  for (const { id, uuid, type, institutionId: _institutionId, ...fields } of rows) {
    procedureRefs[type] = { id, uuid };
    if (Object.values(fields).some(Boolean)) procedures[type] = fields;
  }
  return { ...row, procedures, procedureRefs };
}

function readInstitution(row: InstitutionRow): Institution {
  const procedures = getDb().prepare(`${PROCEDURE_SELECT} WHERE institution_id = ?`).all(row.id) as ProcedureRow[];
  return toInstitution(row, procedures);
}

function insertInstitution(details: InstitutionInput): number {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO financial_institutions (uuid, name_key, name, aliases, region, kind, website, name_checked_on)
    VALUES (@uuid, @nameKey, @name, @aliases, @region, @kind, @website, @nameCheckedOn)
    ON CONFLICT(name_key) DO NOTHING
  `).run({ ...details, uuid: randomUUID(), nameKey: nameKey(details.name) });
  if (!result.changes) return 0;
  const id = Number(result.lastInsertRowid);
  const insert = db.prepare('INSERT INTO financial_procedures (uuid, institution_id, procedure_type) VALUES (?, ?, ?)');
  for (const type of PROCEDURE_TYPES) insert.run(randomUUID(), id, type.id);
  return id;
}

function saveProcedures(id: number, procedures: InstitutionInput['procedures']): void {
  const update = getDb().prepare(`
    UPDATE financial_procedures SET documents = @documents, submission = @submission, fees = @fees, notes = @notes,
      form_url = '', source_url = @sourceUrl, contact = @contact, checked_on = @checkedOn
    WHERE institution_id = @id AND procedure_type = @type
  `);
  const addLegacyLink = getDb().prepare(`INSERT OR IGNORE INTO financial_procedure_document_links (procedure_id, url)
    SELECT id, @formUrl FROM financial_procedures WHERE institution_id = @id AND procedure_type = @type`);
  for (const { id: type } of PROCEDURE_TYPES) {
    const values = { ...(procedures[type] ?? emptyProcedure()), id, type };
    update.run(values);
    if (values.formUrl) addLegacyLink.run(values);
  }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('入力の形式が正しくありません。');
  return value as Record<string, unknown>;
}

function text(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || value.length > max) throw new Error(`文字は${max}字以内で入力してください。`);
  return value.trim();
}

function parseDetails(body: Record<string, unknown>): InstitutionInput {
  const name = text(body.name, 120);
  const region = REGIONS.find((item) => item === body.region);
  const kind = INSTITUTION_TYPES.find((item) => item === body.kind);
  if (!name || !region || !kind) throw new Error('金融機関名・地域・業態を入力してください。');

  const procedures: InstitutionInput['procedures'] = {};
  const rawProcedures = record(body.procedures);
  for (const { id } of PROCEDURE_TYPES) {
    if (rawProcedures[id] === undefined) continue;
    const raw = record(rawProcedures[id]);
    const entry = emptyProcedure();
    for (const { key } of PROCEDURE_FIELDS) entry[key] = text(raw[key]);
    if (Object.values(entry).some(Boolean)) procedures[id] = entry;
  }
  const details: InstitutionInput = {
    name, region, kind, procedures, aliases: text(body.aliases, 300),
    website: text(body.website), nameCheckedOn: text(body.nameCheckedOn, 10),
  };
  const found = findInstitutionError(details);
  if (found) {
    const label = PROCEDURE_TYPES.find(({ id }) => id === found.procedureType)?.label;
    throw new Error(label ? `${label}: ${found.message}` : found.message);
  }
  return details;
}

export function seedFinancialInstitutions(): void {
  const db = getDb();
  const migration = 'financial-institution-candidates-v1';
  db.transaction(() => {
    if (db.prepare('SELECT 1 FROM app_migrations WHERE name = ?').get(migration)) return;
    for (const [region, kind, names] of INSTITUTION_SEEDS) {
      for (const candidate of names.split('、')) {
        const [name, aliases = ''] = candidate.split('|');
        const details = { ...emptyInstitution(), name, aliases, region, kind };
        insertInstitution(details);
      }
    }
    db.prepare('INSERT INTO app_migrations (name) VALUES (?)').run(migration);
  }).immediate();
}

function actorFrom(req: Request): string | undefined {
  const actor = req.header('x-operator-name');
  if (!actor) return undefined;
  try { return decodeURIComponent(actor); } catch { return actor; }
}

function save(req: Request, res: Response, id?: number): void {
  let details: InstitutionInput;
  let body: Record<string, unknown>;
  try {
    body = record(req.body);
    details = parseDetails(body);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }
  const db = getDb();
  const find = db.prepare(`${INSTITUTION_SELECT} WHERE id = ?`);
  const normalized = nameKey(details.name);
  const result = db.transaction(() => {
    const previous = id === undefined ? undefined : find.get(id) as InstitutionRow | undefined;
    if (id !== undefined && !previous) return { status: 404, error: '金融機関が見つかりません。' };
    if (previous && previous.version !== body.version) {
      return { status: 409, error: '別の利用者が更新しました。入力を控えてからキャンセルし、一覧を読み直してください。' };
    }
    const duplicate = db.prepare('SELECT id FROM financial_institutions WHERE name_key = ?').get(normalized) as { id: number } | undefined;
    if (duplicate && duplicate.id !== id) return { status: 409, error: '同じ名前の金融機関が登録されています。' };

    const before = previous ? readInstitution(previous) : undefined;
    const savedId = id ?? insertInstitution(details);
    if (previous) {
      db.prepare(`
        UPDATE financial_institutions SET name_key = @nameKey, name = @name, aliases = @aliases, region = @region, kind = @kind,
          website = @website, name_checked_on = @nameCheckedOn, version = version + 1, updated_at = datetime('now') WHERE id = @id
      `).run({ ...details, nameKey: normalized, id: savedId });
    }
    saveProcedures(savedId, details.procedures);
    const saved = readInstitution(find.get(savedId) as InstitutionRow);
    writeAuditLog({
      targetType: 'financial_institution', targetId: savedId, targetName: saved.name,
      action: previous ? 'update' : 'create', actor: actorFrom(req),
      before, after: saved,
    });
    return { status: previous ? 200 : 201, saved };
  }).immediate();
  res.status(result.status).json(result.saved ?? { error: result.error });
}

type ResourceCategory = 'document' | 'example';
type ResourceKey = { kind: 'file' | 'link'; id: number };

function resourceOrder(procedureId: number, category: ResourceCategory): ResourceKey[] {
  return getDb().prepare(`
    SELECT kind, id FROM (
      SELECT 'file' AS kind, id, sort_order FROM financial_procedure_pdfs WHERE procedure_id = ? AND category = ?
      UNION ALL
      SELECT 'link' AS kind, id, sort_order FROM financial_procedure_${category}_links WHERE procedure_id = ?
    ) ORDER BY sort_order, kind, id
  `).all(procedureId, category, procedureId) as ResourceKey[];
}

function nextResourceOrder(procedureId: number, category: ResourceCategory): number {
  return getDb().prepare(`
    SELECT COALESCE(MAX(sort_order), 0) + 1 FROM (
      SELECT sort_order FROM financial_procedure_pdfs WHERE procedure_id = ? AND category = ?
      UNION ALL
      SELECT sort_order FROM financial_procedure_${category}_links WHERE procedure_id = ?
    )
  `).pluck().get(procedureId, category, procedureId) as number;
}

function resourceKeys(value: unknown): ResourceKey[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const keys: ResourceKey[] = [];
  for (const item of value) {
    if (!item || (item.kind !== 'file' && item.kind !== 'link') || !Number.isSafeInteger(item.id) || item.id < 1) return undefined;
    keys.push({ kind: item.kind, id: item.id });
  }
  return keys;
}
export function createFinancialProceduresRouter(): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 1, fields: 3 } }).single('pdf');
  router.get('/', (_req, res) => {
    const db = getDb();
    const rows = db.prepare(`${INSTITUTION_SELECT} ORDER BY id`).all() as InstitutionRow[];
    const groups = new Map<number, ProcedureRow[]>();
    for (const item of db.prepare(PROCEDURE_SELECT).all() as ProcedureRow[]) {
      const group = groups.get(item.institutionId) ?? [];
      group.push(item);
      groups.set(item.institutionId, group);
    }
    res.json(rows.map((row) => toInstitution(row, groups.get(row.id) ?? [])));
  });
  router.get('/by-uuid/:uuid', (req, res) => {
    const row = getDb().prepare(`${INSTITUTION_SELECT} WHERE uuid = ?`).get(req.params.uuid) as InstitutionRow | undefined;
    if (!row) { res.sendStatus(404); return; }
    res.json(readInstitution(row));
  });
  router.get('/procedures/:uuid', (req, res) => {
    const db = getDb();
    const procedure = db.prepare(`${PROCEDURE_SELECT} WHERE uuid = ?`).get(req.params.uuid) as ProcedureRow | undefined;
    if (!procedure) { res.sendStatus(404); return; }
    const institutionUuid = db.prepare('SELECT uuid FROM financial_institutions WHERE id = ?').pluck().get(procedure.institutionId);
    res.json({ ...procedure, institutionUuid });
  });
  router.post('/', (req, res) => save(req, res));
  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(404).json({ error: '金融機関が見つかりません。' });
      return;
    }
    save(req, res, id);
  });
  for (const category of ['document', 'example'] as const) {
    const table = `financial_procedure_${category}_links`;
    const route = `/:id/${category}-links`;
    const itemRoute = `${route}/:linkId`;
    router.get(route, (req, res) => {
      res.json(getDb().prepare(`
        SELECT l.id, p.procedure_type AS procedureType, l.url, l.display_name AS displayName, l.version, l.sort_order AS sortOrder
        FROM ${table} AS l JOIN financial_procedures AS p ON p.id = l.procedure_id
        WHERE p.institution_id = ? ORDER BY l.sort_order, l.id
      `).all(req.params.id));
    });
    router.post(route, (req, res) => {
      const type = PROCEDURE_TYPES.find(({ id }) => id === req.body?.procedureType);
      let link: string;
      let displayName: string;
      try { link = text(req.body?.url, 2000); displayName = text(req.body?.displayName ?? '', 120); }
      catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
      if (!type || !link) { res.status(400).json({ error: '手続きとURLを入力してください。' }); return; }
      if (!isUrlOrEmpty(link)) { res.status(400).json({ error: 'URLは http:// または https:// から始まる形で入力してください。' }); return; }
      const db = getDb();
      const procedureId = db.prepare('SELECT id FROM financial_procedures WHERE institution_id = ? AND procedure_type = ?').pluck().get(req.params.id, type.id);
      if (!procedureId) { res.status(404).json({ error: '金融機関が見つかりません。' }); return; }
      const { saved, sortOrder } = db.transaction(() => {
        const sortOrder = nextResourceOrder(Number(procedureId), category);
        const saved = db.prepare(`INSERT INTO ${table} (procedure_id, url, display_name, sort_order) VALUES (?, ?, ?, ?) ON CONFLICT(procedure_id, url) DO NOTHING`).run(procedureId, link, displayName, sortOrder);
        return { saved, sortOrder };
      }).immediate();
      if (!saved.changes) { res.status(409).json({ error: 'このリンクは登録済みです。' }); return; }
      res.status(201).json({ id: Number(saved.lastInsertRowid), procedureType: type.id, url: link, displayName, version: 1, sortOrder });
    });
    router.put(itemRoute, (req, res) => {
      let link: string;
      let displayName: string;
      try { link = text(req.body?.url, 2000); displayName = text(req.body?.displayName ?? '', 120); }
      catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
      const version = req.body?.version;
      if (!link || !isUrlOrEmpty(link) || !Number.isSafeInteger(version) || version < 1) {
        res.status(400).json({ error: 'URLと版番号を確認してください。' }); return;
      }
      const db = getDb();
      const result = db.transaction(() => {
        const row = db.prepare(`
          SELECT l.id, l.procedure_id, p.procedure_type AS procedureType, l.version, l.sort_order AS sortOrder
          FROM ${table} AS l JOIN financial_procedures AS p ON p.id = l.procedure_id
          WHERE p.institution_id = ? AND l.id = ?
        `).get(req.params.id, req.params.linkId) as { id: number; procedure_id: number; procedureType: ProcedureType; version: number; sortOrder: number } | undefined;
        if (!row) return { status: 404, error: 'リンクが見つかりません。' };
        if (row.version !== version) return { status: 409, error: '他の利用者が更新しました。画面を読み直してください。' };
        if (db.prepare(`SELECT 1 FROM ${table} WHERE procedure_id = ? AND url = ? AND id <> ?`).get(row.procedure_id, link, row.id)) {
          return { status: 409, error: 'このリンクは登録済みです。' };
        }
        db.prepare(`UPDATE ${table} SET url = ?, display_name = ?, version = version + 1 WHERE id = ?`).run(link, displayName, row.id);
        return { status: 200, item: { id: row.id, procedureType: row.procedureType, url: link, displayName, version: row.version + 1, sortOrder: row.sortOrder } };
      }).immediate();
      res.status(result.status).json(result.item ?? { error: result.error });
    });
    router.delete(itemRoute, (req, res) => {
      const result = getDb().prepare(`
        DELETE FROM ${table} WHERE procedure_id IN (SELECT id FROM financial_procedures WHERE institution_id = ?) AND id = ?
      `).run(req.params.id, req.params.linkId);
      res.sendStatus(result.changes ? 204 : 404);
    });
  }
  router.post('/:id/resources/delete', (req, res) => {
    const { category, procedureType } = req.body ?? {};
    const items = resourceKeys(req.body?.items);
    if ((category !== 'document' && category !== 'example') || !PROCEDURE_TYPES.some(({ id }) => id === procedureType) || !items?.length) {
      res.status(400).json({ error: '削除する資料を選んでください。' });
      return;
    }
    const key = ({ kind, id }: ResourceKey) => `${kind}:${id}`;
    if (new Set(items.map(key)).size !== items.length) {
      res.status(400).json({ error: '削除する資料を確認してください。' });
      return;
    }
    const db = getDb();
    const result = db.transaction(() => {
      const procedureId = db.prepare('SELECT id FROM financial_procedures WHERE institution_id = ? AND procedure_type = ?').pluck().get(req.params.id, procedureType) as number | undefined;
      if (!procedureId) return 404;
      const current = new Set(resourceOrder(procedureId, category).map(key));
      if (items.some((item) => !current.has(key(item)))) return 409;
      const deleteFile = db.prepare('DELETE FROM financial_procedure_pdfs WHERE id = ? AND procedure_id = ? AND category = ?');
      const deleteLink = db.prepare(`DELETE FROM financial_procedure_${category}_links WHERE id = ? AND procedure_id = ?`);
      for (const item of items) {
        if (item.kind === 'file') deleteFile.run(item.id, procedureId, category);
        else deleteLink.run(item.id, procedureId);
      }
      return 204;
    }).immediate();
    if (result === 204) res.sendStatus(204);
    else res.status(result).json({ error: result === 409 ? '一部の資料が見つかりません。画面を読み直してください。' : '手続きが見つかりません。' });
  });
  router.put('/:id/resource-order', (req, res) => {
    const { category, procedureType } = req.body ?? {};
    const previous = resourceKeys(req.body?.previous);
    const order = resourceKeys(req.body?.order);
    if ((category !== 'document' && category !== 'example') || !PROCEDURE_TYPES.some(({ id }) => id === procedureType) || !previous || !order) {
      res.status(400).json({ error: '表示順の指定を確認してください。' });
      return;
    }
    const key = ({ kind, id }: ResourceKey) => `${kind}:${id}`;
    const expectedKeys = previous.map(key);
    const orderedKeys = order.map(key);
    if (new Set(orderedKeys).size !== orderedKeys.length || orderedKeys.length !== expectedKeys.length || orderedKeys.some((item) => !expectedKeys.includes(item))) {
      res.status(400).json({ error: '表示順の指定を確認してください。' });
      return;
    }
    const db = getDb();
    const result = db.transaction(() => {
      const procedureId = db.prepare('SELECT id FROM financial_procedures WHERE institution_id = ? AND procedure_type = ?').pluck().get(req.params.id, procedureType) as number | undefined;
      if (!procedureId) return 404;
      const current = resourceOrder(procedureId, category).map(key);
      if (JSON.stringify(current) !== JSON.stringify(expectedKeys)) return 409;
      const updateFile = db.prepare('UPDATE financial_procedure_pdfs SET sort_order = ? WHERE id = ? AND procedure_id = ? AND category = ?');
      const updateLink = db.prepare(`UPDATE financial_procedure_${category}_links SET sort_order = ? WHERE id = ? AND procedure_id = ?`);
      order.forEach((item, index) => {
        if (item.kind === 'file') updateFile.run(index + 1, item.id, procedureId, category);
        else updateLink.run(index + 1, item.id, procedureId);
      });
      return 204;
    }).immediate();
    if (result === 204) res.sendStatus(204);
    else res.status(result).json({ error: result === 409 ? '別の利用者が表示順や資料を変更しました。画面を読み直してください。' : '手続きが見つかりません。' });
  });
  router.get('/:id/pdfs', (req, res) => {
    res.json(getDb().prepare(`
      SELECT pdf.id, p.procedure_type AS procedureType, pdf.filename, pdf.category, pdf.mime_type AS mimeType, pdf.display_name AS displayName, pdf.version, pdf.sort_order AS sortOrder
      FROM financial_procedure_pdfs AS pdf JOIN financial_procedures AS p ON p.id = pdf.procedure_id
      WHERE p.institution_id = ? ORDER BY pdf.sort_order, pdf.id
    `).all(req.params.id));
  });
  router.post('/:id/pdfs', (req, res) => {
    upload(req, res, (error: unknown) => {
      const file = req.file;
      const category = req.body?.category ?? 'document';
      if (category !== 'document' && category !== 'example') {
        res.status(400).json({ error: '添付の種類が正しくありません。' });
        return;
      }
      let displayName: string;
      try { displayName = text(req.body?.displayName ?? '', 120); }
      catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
      const bytes = file?.buffer;
      const mimeType = bytes?.subarray(0, 5).toString('ascii') === '%PDF-' ? 'application/pdf'
        : category === 'example' && bytes?.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg'
        : category === 'example' && bytes?.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
        : category === 'example' && bytes?.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
        : null;
      if (error || !file || !mimeType) {
        res.status(400).json({ error: category === 'example' ? '12MB以内のPDF・JPEG・PNG・WebPを1つ選んでください。' : '12MB以内のPDFを1つ選んでください。' });
        return;
      }
      const type = PROCEDURE_TYPES.find(({ id }) => id === req.body.procedureType);
      if (!type) {
        res.status(400).json({ error: '手続きを選んでください。' });
        return;
      }
      const db = getDb();
      const procedureId = db.prepare('SELECT id FROM financial_procedures WHERE institution_id = ? AND procedure_type = ?').pluck().get(req.params.id, type.id);
      if (!procedureId) {
        res.status(404).json({ error: '金融機関が見つかりません。' });
        return;
      }
      const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const filename = (original.includes('\uFFFD') ? file.originalname : original).replace(/[\u0000-\u001f]/g, '').slice(0, 180);
      const storedName = filename || '添付資料';
      const { saved, sortOrder } = db.transaction(() => {
        const sortOrder = nextResourceOrder(Number(procedureId), category);
        const saved = db.prepare('INSERT INTO financial_procedure_pdfs (procedure_id, filename, content, category, mime_type, display_name, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(procedureId, storedName, file.buffer, category, mimeType, displayName, sortOrder);
        return { saved, sortOrder };
      }).immediate();
      res.status(201).json({ id: Number(saved.lastInsertRowid), procedureType: type.id, filename: storedName, category, mimeType, displayName, version: 1, sortOrder });
    });
  });
  router.put('/:id/pdfs/:pdfId', (req, res) => {
    let displayName: string;
    try { displayName = text(req.body?.displayName, 120); }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
    const version = req.body?.version;
    if (!Number.isSafeInteger(version) || version < 1) {
      res.status(400).json({ error: '版番号を確認してください。' }); return;
    }
    const db = getDb();
    const result = db.transaction(() => {
      const find = db.prepare(`
        SELECT pdf.id, p.procedure_type AS procedureType, pdf.filename, pdf.category, pdf.mime_type AS mimeType, pdf.display_name AS displayName, pdf.version, pdf.sort_order AS sortOrder
        FROM financial_procedure_pdfs AS pdf JOIN financial_procedures AS p ON pdf.procedure_id = p.id
        WHERE p.institution_id = ? AND pdf.id = ?
      `);
      const row = find.get(req.params.id, req.params.pdfId) as { id: number; version: number; displayName: string } | undefined;
      if (!row) return { status: 404, error: '添付ファイルが見つかりません。' };
      if (row.version !== version) return { status: 409, error: '他の利用者が更新しました。画面を読み直してください。' };
      if (row.displayName !== displayName) db.prepare('UPDATE financial_procedure_pdfs SET display_name = ?, version = version + 1 WHERE id = ?').run(displayName, row.id);
      return { status: 200, item: find.get(req.params.id, req.params.pdfId) };
    }).immediate();
    res.status(result.status).json(result.item ?? { error: result.error });
  });
  router.get('/:id/pdfs/:pdfId', (req, res) => {
    const pdf = getDb().prepare(`
      SELECT pdf.content, pdf.mime_type FROM financial_procedure_pdfs AS pdf
      JOIN financial_procedures AS p ON p.id = pdf.procedure_id WHERE p.institution_id = ? AND pdf.id = ?
    `)
      .get(req.params.id, req.params.pdfId) as { content: Buffer; mime_type: string } | undefined;
    if (!pdf) { res.sendStatus(404); return; }
    res.set({ 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).type(pdf.mime_type).send(pdf.content);
  });
  router.delete('/:id/pdfs/:pdfId', (req, res) => {
    const result = getDb().prepare(`
      DELETE FROM financial_procedure_pdfs WHERE procedure_id IN (SELECT id FROM financial_procedures WHERE institution_id = ?) AND id = ?
    `).run(req.params.id, req.params.pdfId);
    res.sendStatus(result.changes ? 204 : 404);
  });
  return router;
}
