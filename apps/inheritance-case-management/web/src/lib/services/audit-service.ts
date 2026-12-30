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
  action: 'CREATE' | 'UPDATE' | 'DELETE',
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

const DELETED_CASE = { entity: 'InheritanceCase', action: 'DELETE' };

/** 削除した案件の一覧（新しい順）。案件の行はもう無いので、削除の履歴だけから作る */
export async function getDeletedCases(): Promise<DeletedCase[]> {
  const logs = await prisma.auditLog.findMany({ where: DELETED_CASE, orderBy: { id: 'desc' } });
  return logs.map(({ id, changes, changedBy, changedAt }) => {
    const name = Array.isArray(changes)
      ? (changes as unknown as FieldChange[]).find(({ field }) => field === 'deceasedName')?.old
      : null;
    return {
      logId: id,
      deceasedName: typeof name === 'string' && name ? name : null,
      deletedBy: changedBy,
      deletedAt: changedAt.toISOString(),
    };
  });
}

/**
 * 削除した案件1件ぶんの履歴（新しい順）。削除の履歴が無ければ null。
 * バックアップから戻したあとは、消した案件の番号が別の案件に使われることがある。
 * 番号だけで引くと混ざるので、1つ前の削除より後・この削除までに区切る。
 */
export async function getDeletedCaseLogs(logId: number) {
  const deletion = await prisma.auditLog.findFirst({ where: { ...DELETED_CASE, id: logId } });
  if (!deletion) return null;
  const { entityId } = deletion;
  const previous = await prisma.auditLog.findFirst({
    where: { ...DELETED_CASE, entityId, id: { lt: logId } },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  return prisma.auditLog.findMany({
    where: { entity: DELETED_CASE.entity, entityId, id: { gt: previous?.id ?? 0, lte: logId } },
    orderBy: { id: 'desc' },
  });
}
