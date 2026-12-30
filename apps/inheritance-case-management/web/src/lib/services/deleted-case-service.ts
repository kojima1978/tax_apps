import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { withNumberAmounts } from '@/lib/prisma-includes';
import { findOpenDeletion, writeAuditLog } from './audit-service';
import { TABLE_DEFS, bumpCaseSequence, type Rec, type TableDef, type TxClient } from './backup-service';

/** 案件と一緒に消える表（外部キーが Cascade のもの）。控えの形は JSON バックアップの行と同じにし、復元の変換も共用する */
export const CASE_CHILD_TABLES = [
  'caseHeirs', 'caseRelatedParties', 'caseProgress', 'caseExpenses',
  'caseSpecialAdditions', 'caseAdministrativeFees', 'caseSchedules',
] as const;

type CaseCopy = { case: Rec } & Partial<Record<(typeof CASE_CHILD_TABLES)[number], Rec[]>>;

const tableDef = (key: string) => (TABLE_DEFS as unknown as TableDef[]).find(def => def.key === key)!;

/** 案件を消し、案件ごとに削除の履歴と、元に戻すための中身の控えを残す。行は呼ぶ側で押さえておく */
export async function removeCases(tx: TxClient, ids: number[], changedBy: string | null) {
  const inCases = { where: { caseId: { in: ids } }, orderBy: { id: 'asc' as const } };
  const cases = await tx.inheritanceCase.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
  const children = {
    caseHeirs: await tx.caseHeir.findMany(inCases),
    caseRelatedParties: await tx.caseRelatedParty.findMany(inCases),
    caseProgress: await tx.caseProgress.findMany(inCases),
    caseExpenses: await tx.caseExpense.findMany(inCases),
    caseSpecialAdditions: await tx.caseSpecialAddition.findMany(inCases),
    caseAdministrativeFees: await tx.caseAdministrativeFee.findMany(inCases),
    caseSchedules: await tx.caseSchedule.findMany(inCases),
  } satisfies Record<(typeof CASE_CHILD_TABLES)[number], { caseId: number }[]>;

  await tx.inheritanceCase.deleteMany({ where: { id: { in: ids } } });
  const logs = await tx.auditLog.createManyAndReturn({
    data: cases.map(({ id, deceasedName }) => ({
      entity: 'InheritanceCase', entityId: id, action: 'DELETE', changedBy,
      changes: [{ field: 'deceasedName', old: deceasedName, new: null }],
    })),
    select: { id: true, entityId: true },
  });
  const logIds = new Map(logs.map(log => [log.entityId, log.id]));
  await tx.deletedCase.createMany({
    data: cases.map(row => ({
      auditLogId: logIds.get(row.id)!,
      data: {
        case: withNumberAmounts(row),
        ...Object.fromEntries(Object.entries(children).map(([key, rows]) =>
          [key, (rows as { caseId: number }[]).filter(({ caseId }) => caseId === row.id)])),
      } as unknown as Prisma.InputJsonValue,
    })),
  });
}

/** 消したあとに無くなった担当者・紹介元・料金表の項目は空にする（案件が残っていたときの SetNull と同じ結果）。無くなった相続人・関係者は紐付けを外す */
async function clearMissingReferences(tx: TxClient, copy: CaseCopy) {
  const { assigneeId, internalReferrerId, referrerId } = copy.case;
  const idsOf = (values: unknown[]) => ({ where: { id: { in: values.filter(v => typeof v === 'number') } }, select: { id: true } });
  const fees = copy.caseAdministrativeFees ?? [];
  const heirs = copy.caseHeirs ?? [];
  const parties = copy.caseRelatedParties ?? [];
  const assignees = new Set<unknown>((await tx.assignee.findMany(idsOf([assigneeId, internalReferrerId]))).map(({ id }) => id));
  const referrers = new Set<unknown>((await tx.referrer.findMany(idsOf([referrerId]))).map(({ id }) => id));
  const feeItems = new Set<unknown>((await tx.administrativeFeeItem.findMany(idsOf(fees.map(fee => fee.feeItemId)))).map(({ id }) => id));
  const heirPersons = new Set<unknown>((await tx.heirPerson.findMany(idsOf(heirs.map(link => link.personId)))).map(({ id }) => id));
  const partyPersons = new Set<unknown>((await tx.relatedPartyPerson.findMany(idsOf(parties.map(link => link.personId)))).map(({ id }) => id));
  return {
    ...copy,
    caseHeirs: heirs.filter(link => heirPersons.has(link.personId)),
    caseRelatedParties: parties.filter(link => partyPersons.has(link.personId)),
    case: {
      ...copy.case,
      assigneeId: assignees.has(assigneeId) ? assigneeId : null,
      internalReferrerId: assignees.has(internalReferrerId) ? internalReferrerId : null,
      referrerId: referrers.has(referrerId) ? referrerId : null,
    },
    caseAdministrativeFees: fees.map(fee => ({ ...fee, feeItemId: feeItems.has(fee.feeItemId) ? fee.feeItemId : null })),
  };
}

/**
 * 削除した案件を元に戻し、案件の番号を返す。控えが無い（もう戻した・控えを残す前に消した）なら null。
 * 番号は消す前と同じにする。その番号が後から別の案件に使われていたら、新しい番号にして履歴も移す。
 */
export async function restoreDeletedCase(logId: number, changedBy: string | null): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    const deletion = await findOpenDeletion(tx, logId);
    if (!deletion) return null;
    // 控えを先に消す。同時に2回押されても、後の方は控えが見つからず二重に作られない
    const saved = await tx.deletedCase.findUnique({ where: { auditLogId: logId } });
    if (!saved || (await tx.deletedCase.deleteMany({ where: { id: saved.id } })).count === 0) return null;
    const copy = await clearMissingReferences(tx, saved.data as unknown as CaseCopy);

    const { entityId, logWhere } = deletion;
    const isReused = await tx.inheritanceCase.count({ where: { id: entityId } })
      + await tx.auditLog.count({ where: { entity: 'InheritanceCase', entityId, id: { gt: logId } } }) > 0;
    await bumpCaseSequence(tx);
    const { id: originalId, ...row } = tableDef('cases').map(copy.case);
    const { id } = await tx.inheritanceCase.create({
      data: { ...row, ...(isReused ? {} : { id: originalId }) } as Prisma.InheritanceCaseUncheckedCreateInput,
      select: { id: true },
    });
    for (const key of CASE_CHILD_TABLES) {
      const rows = copy[key] ?? [];
      if (rows.length === 0) continue;
      const def = tableDef(key);
      await def.model(tx).createMany({ data: rows.map(source => ({ ...def.map(source), id: undefined, caseId: id })) });
    }
    if (isReused) await tx.auditLog.updateMany({ where: logWhere, data: { entityId: id } });
    await writeAuditLog(tx, 'InheritanceCase', id, 'RESTORE', changedBy);
    return id;
  });
}

/**
 * 削除した案件の控えと変更履歴を完全に消す。元に戻せない。対象が無い（もう戻した・もう消した）なら false。
 * 誰がいつ消したかは、氏名も金額も入らない1行（entity は DeletedCase）だけを残す。
 */
export async function purgeDeletedCase(logId: number, changedBy: string | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // 控えを先に消して、同時の「元に戻す」と順番を付ける。戻した方が先なら、次の findOpenDeletion で見つからず履歴も残る
    await tx.deletedCase.deleteMany({ where: { auditLogId: logId } });
    const deletion = await findOpenDeletion(tx, logId);
    if (!deletion || (await tx.auditLog.deleteMany({ where: deletion.logWhere })).count === 0) return false;
    await writeAuditLog(tx, 'DeletedCase', deletion.entityId, 'PURGE', changedBy);
    return true;
  });
}
