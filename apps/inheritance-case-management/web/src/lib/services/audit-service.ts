import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAuditFieldLabel, type FieldChange } from '@/types/audit-fields';
import type { DeletedCase } from '@/types/shared';

type TxClient = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

export type { FieldChange };
export { getAuditFieldLabel as getFieldLabel };
export { diffScalar } from './audit-diff';

export async function writeAuditLog(
  tx: TxClient,
  entity: string,
  entityId: number,
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'PURGE',
  /** 変更した人の氏名。社員台帳から消えても読めるよう、ID ではなく氏名で残す（未選択は null） */
  changedBy: string | null,
  changes?: FieldChange[],
) {
  await tx.auditLog.create({
    data: {
      entity,
      entityId,
      action,
      changedBy,
      changes: changes && changes.length > 0 ? (changes as unknown as Prisma.InputJsonValue) : undefined,
    },
  });
}

export async function getAuditLogs(entity: string, entityId: number, limit = 50) {
  return prisma.auditLog.findMany({
    where: { entity, entityId },
    orderBy: { changedAt: 'desc' },
    take: limit,
  });
}

const CASE_ENTITY = 'InheritanceCase';

/** 元に戻していない削除の履歴（古い順）。RESTORE は、同じ番号の直前の削除を打ち消す */
async function getOpenDeletions(tx: TxClient, entityId?: number) {
  const logs = await tx.auditLog.findMany({
    where: { entity: CASE_ENTITY, action: { in: ['DELETE', 'RESTORE'] }, entityId },
    orderBy: { id: 'asc' },
  });
  const open = new Map<number, typeof logs>();
  for (const log of logs) {
    const deletions = open.get(log.entityId) ?? [];
    if (log.action === 'DELETE') deletions.push(log);
    else deletions.pop();
    open.set(log.entityId, deletions);
  }
  return [...open.values()].flat();
}

/** 削除した案件の一覧（新しい順）。元に戻した案件は出さない */
export async function getDeletedCases(): Promise<DeletedCase[]> {
  const [logs, copies] = await Promise.all([
    getOpenDeletions(prisma),
    prisma.deletedCase.findMany({ select: { auditLogId: true } }),
  ]);
  const restorable = new Set(copies.map(({ auditLogId }) => auditLogId));
  return logs.sort((a, b) => b.id - a.id).map(({ id, changes, changedBy, changedAt }) => {
    const name = Array.isArray(changes)
      ? (changes as unknown as FieldChange[]).find(({ field }) => field === 'deceasedName')?.old
      : null;
    return {
      logId: id,
      deceasedName: typeof name === 'string' && name ? name : null,
      deletedBy: changedBy,
      deletedAt: changedAt.toISOString(),
      canRestore: restorable.has(id),
    };
  });
}

/**
 * 元に戻していない削除1件と、その案件の履歴の範囲。無ければ null。
 * バックアップから戻したあとは、消した案件の番号が別の案件に使われることがある。
 * 番号だけで引くと混ざるので、1つ前の削除より後・この削除までに区切る。
 */
export async function findOpenDeletion(tx: TxClient, logId: number) {
  const target = await tx.auditLog.findFirst({ where: { id: logId, entity: CASE_ENTITY, action: 'DELETE' }, select: { entityId: true } });
  if (!target) return null;
  const { entityId } = target;
  const deletions = await getOpenDeletions(tx, entityId);
  const index = deletions.findIndex(({ id }) => id === logId);
  if (index < 0) return null;
  return { entityId, logWhere: { entity: CASE_ENTITY, entityId, id: { gt: deletions[index - 1]?.id ?? 0, lte: logId } } };
}

/** 削除した案件1件ぶんの履歴（新しい順）。削除の履歴が無い・もう元に戻したなら null */
export async function getDeletedCaseLogs(logId: number) {
  const deletion = await findOpenDeletion(prisma, logId);
  return deletion && prisma.auditLog.findMany({ where: deletion.logWhere, orderBy: { id: 'desc' } });
}
