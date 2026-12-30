import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { getDb } from '../db.js';
import {
  GUIDELINE_DEFAULT, EMPTY_GUIDELINE_META, validGuidelineBlocks, validGuidelineMeta,
  type GuidelineContent, type GuidelineKind, type GuidelineDocumentData, type GuidelineRevision,
} from '../../src/constants/guideline.js';
import { createGuidelineWord } from '../../src/utils/guidelineWord.js';

type Row = { id: string; kind: GuidelineKind; payload_json: string; version: number; updated_at: string | null };
type RevisionRow = Pick<Row, 'payload_json' | 'version' | 'updated_at'>;
const initial = { blocks: GUIDELINE_DEFAULT, meta: { ...EMPTY_GUIDELINE_META, name: '標準版' } };

function revision(row: RevisionRow): GuidelineRevision {
  return { ...JSON.parse(row.payload_json), version: row.version, updatedAt: row.updated_at };
}
function document(row: Row): GuidelineDocumentData {
  return { ...revision(row), id: row.id, kind: row.kind };
}
function read(id: string) {
  return getDb().prepare('SELECT * FROM guideline_documents WHERE id = ?').get(id) as Row | undefined;
}
function insertRevision(id: string, version: number, payload: string, updatedAt: string | null) {
  getDb().prepare('INSERT INTO guideline_revisions VALUES (?, ?, ?, ?)').run(id, version, payload, updatedAt);
}

function initializeStandard() {
  const db = getDb();
  db.transaction(() => {
    if (read('standard')) return;
    const legacy = db.prepare('SELECT payload_json, version FROM inheritance_guideline WHERE id = 1').get() as { payload_json: string; version: number } | undefined;
    const current = legacy ? { ...initial, blocks: JSON.parse(legacy.payload_json) } : initial;
    db.prepare('INSERT INTO guideline_documents VALUES (?, ?, ?, ?, NULL)').run('standard', 'standard', JSON.stringify(current), legacy?.version ?? 0);
    insertRevision('standard', 0, JSON.stringify(initial), null);
    if (legacy && legacy.version > 0) insertRevision('standard', legacy.version, JSON.stringify(current), null);
  })();
}

function cleanContent(body: unknown, kind: GuidelineKind): GuidelineContent | null {
  if (!body || typeof body !== 'object') return null;
  const { blocks, meta } = body as GuidelineContent;
  if (!validGuidelineBlocks(blocks) || !validGuidelineMeta(meta) || !meta.name.trim() ||
      (kind === 'customer' && !meta.customer.trim())) return null;
  return {
    blocks: blocks.map(({ kind, text }) => ({ kind, text })),
    meta: { name: meta.name.trim(), customer: meta.customer.trim(), date: meta.date, contact: meta.contact.trim() },
  };
}

export function createGuidelineRouter(converterUrl = process.env.PREVIEW_CONVERTER_URL ?? 'http://document-converter:3000'): Router {
  const router = Router();
  router.use((_req, _res, next) => { initializeStandard(); next(); });

  router.get('/documents', (_req, res) => {
    const rows = getDb().prepare('SELECT * FROM guideline_documents ORDER BY CASE kind WHEN \'standard\' THEN 0 WHEN \'template\' THEN 1 ELSE 2 END, updated_at DESC, id').all() as Row[];
    res.json(rows.map(row => { const { blocks: _blocks, ...summary } = document(row); return summary; }));
  });

  router.post('/documents', (req, res) => {
    const { kind, sourceId, meta } = req.body ?? {};
    const source = typeof sourceId === 'string' ? read(sourceId) : undefined;
    if (!source || source.kind === 'customer' || (kind !== 'template' && kind !== 'customer')) {
      res.status(400).json({ error: '作成元のテンプレートを選択してください。' }); return;
    }
    const content = cleanContent({ blocks: document(source).blocks, meta }, kind);
    if (!content) { res.status(400).json({ error: '文書名・顧客名などの入力を確認してください。' }); return; }
    const id = randomUUID();
    const updatedAt = new Date().toISOString();
    const payload = JSON.stringify(content);
    getDb().transaction(() => {
      getDb().prepare('INSERT INTO guideline_documents VALUES (?, ?, ?, 1, ?)').run(id, kind, payload, updatedAt);
      insertRevision(id, 1, payload, updatedAt);
    })();
    res.status(201).json(document(read(id)!));
  });

  router.post('/pdf', async (req, res) => {
    const content = cleanContent(req.body, 'standard');
    const scale = req.body?.scale;
    if (!content || typeof scale !== 'number' || !Number.isFinite(scale) || scale < 0.77 || scale > 1) {
      res.status(400).json({ error: '出力する内容を確認してください。' }); return;
    }
    try {
      const form = new FormData();
      form.append('files', await createGuidelineWord(content.blocks, content.meta, scale), 'guideline.docx');
      const result = await fetch(converterUrl + '/forms/libreoffice/convert', { method: 'POST', body: form, signal: AbortSignal.timeout(65000) });
      if (!result.ok || !result.headers.get('content-type')?.includes('application/pdf')) throw new Error('PDF conversion failed');
      const pdf = Buffer.from(await result.arrayBuffer());
      if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid PDF');
      res.set('Cache-Control', 'private, no-store').type('application/pdf').send(pdf);
    } catch {
      res.status(502).json({ error: 'PDFの作成に失敗しました。時間をおいて再試行してください。' });
    }
  });

  router.get('/documents/:id/history', (req, res) => {
    if (!read(req.params.id)) { res.status(404).json({ error: '文書が見つかりません。' }); return; }
    const rows = getDb().prepare('SELECT * FROM guideline_revisions WHERE document_id = ? ORDER BY version DESC').all(req.params.id) as RevisionRow[];
    res.json(rows.map(revision));
  });

  router.get(['/', '/documents/:id'], (req, res) => {
    const row = read(String(req.params.id ?? 'standard'));
    if (!row) { res.status(404).json({ error: '文書が見つかりません。' }); return; }
    res.json(document(row));
  });
  router.put(['/', '/documents/:id'], (req, res) => {
    const id = String(req.params.id ?? 'standard');
    const row = read(id);
    if (!row) { res.status(404).json({ error: '文書が見つかりません。' }); return; }
    const content = cleanContent({ blocks: req.body?.blocks, meta: req.body?.meta ?? (req.params.id ? undefined : document(row).meta) }, row.kind);
    if (!content || !Number.isInteger(req.body?.version)) {
      res.status(400).json({ error: '文書名・顧客名・本文の入力を確認してください（各欄3000文字以内）。' }); return;
    }
    const version = req.body.version + 1;
    const payload = JSON.stringify(content);
    const updatedAt = new Date().toISOString();
    const saved = getDb().transaction(() => {
      if (!getDb().prepare('UPDATE guideline_documents SET payload_json = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?')
        .run(payload, version, updatedAt, id, req.body.version).changes) return false;
      insertRevision(id, version, payload, updatedAt);
      return true;
    })();
    if (!saved) { res.status(409).json({ error: '別の画面で更新されています。編集内容を控えてから、ページを再読み込みしてください。' }); return; }
    res.json(document(read(id)!));
  });
  return router;
}
