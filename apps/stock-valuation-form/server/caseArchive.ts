import { Hono } from 'hono';
import { Prisma, type PrismaClient } from '@prisma/client';
import { parseExpectedUpdatedAt } from './cases.js';
import { asArray, asInt, asRecord, ValidationError, toErrorResponse } from './validation.js';

export function parseArchiveTargets(raw: unknown) {
  const body = asRecord(raw, '削除対象');
  const rows = asArray(body.cases, 'cases');
  if (rows.length === 0 || rows.length > 500) throw new ValidationError('削除する案件を1〜500件選んでください');
  const targets = rows.map((raw, index) => {
    const row = asRecord(raw, `cases[${index}]`);
    const id = asInt(row.id, '案件ID');
    if (id <= 0) throw new ValidationError('案件IDが不正です');
    const expectedUpdatedAt = parseExpectedUpdatedAt(row);
    if (!expectedUpdatedAt) throw new ValidationError('確認した時点の更新日時が必要です');
    return { id, expectedUpdatedAt };
  });
  if (new Set(targets.map(t => t.id)).size !== targets.length) throw new ValidationError('削除対象が重複しています');
  return targets;
}

/** 選択した年分だけを一括でゴミ箱へ移す。競合時は1件も移動しない。 */
export function createCaseArchiveRouter(db: PrismaClient) {
  const router = new Hono();
  router.post('/cases/archive', async c => {
    try {
      const targets = parseArchiveTargets(await c.req.json());
      const archivedAt = new Date();
      await db.$transaction(async tx => {
        for (const target of targets) {
          const { count } = await tx.valuationCase.updateMany({
            where: { id: target.id, archivedAt: null, updatedAt: target.expectedUpdatedAt },
            data: { archivedAt },
          });
          if (count !== 1) throw new ArchiveConflict();
        }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
      return c.json({ archived: targets.length, ids: targets.map(t => t.id), archivedAt: archivedAt.toISOString() });
    } catch (error) {
      if (error instanceof ArchiveConflict || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) return c.json({ error: '対象の案件が更新・削除されています。一覧を更新して、削除する年分を選び直してください' }, 409);
      if (error instanceof SyntaxError) return c.json({ error: '削除対象をJSONで指定してください' }, 400);
      const { body, status } = toErrorResponse(error); return c.json(body, status);
    }
  });
  return router;
}
class ArchiveConflict extends Error {}
