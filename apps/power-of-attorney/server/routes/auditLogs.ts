import { Router } from 'express';
import { getDb, type AuditTargetType } from '../db.js';

const AUDIT_TARGETS = ['poa_matter', 'poa_principal', 'poa_deceased', 'financial_institution'];
const TARGET_PLACEHOLDERS = AUDIT_TARGETS.map(() => '?').join(', ');

type AuditLogRow = {
  id: number;
  target_type: AuditTargetType;
  target_id: string;
  target_name: string;
  action: 'create' | 'update' | 'delete' | 'reorder' | 'publish' | 'restore';
  actor: string;
  before_json: string | null;
  after_json: string | null;
  created_at: string;
};

const toResponse = (row: AuditLogRow) => ({
  id: row.id,
  targetType: row.target_type,
  targetId: row.target_id,
  targetName: row.target_name,
  action: row.action,
  actor: row.actor,
  before: row.before_json ? JSON.parse(row.before_json) : null,
  after: row.after_json ? JSON.parse(row.after_json) : null,
  createdAt: row.created_at,
});

export function createAuditLogsRouter(): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const targetType = req.query.targetType;
    const action = req.query.action;
    const clauses = [`target_type IN (${TARGET_PLACEHOLDERS})`];
    const params = [...AUDIT_TARGETS];

    if (typeof targetType === 'string' && AUDIT_TARGETS.includes(targetType)) {
      clauses.push('target_type = ?');
      params.push(targetType);
    }
    if (typeof action === 'string' && ['create', 'update', 'delete', 'reorder', 'publish', 'restore'].includes(action)) {
      clauses.push('action = ?');
      params.push(action);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = getDb().prepare(`
      SELECT * FROM audit_logs ${where}
      ORDER BY created_at DESC, id DESC LIMIT 500
    `).all(...params) as AuditLogRow[];
    res.json(rows.map(toResponse));
  });

  router.get('/:id', (req, res) => {
    const row = getDb().prepare(`SELECT * FROM audit_logs WHERE id = ? AND target_type IN (${TARGET_PLACEHOLDERS})`).get(req.params.id, ...AUDIT_TARGETS) as AuditLogRow | undefined;
    if (!row) {
      res.status(404).json({ error: '操作履歴が見つかりません' });
      return;
    }
    res.json(toResponse(row));
  });

  return router;
}
