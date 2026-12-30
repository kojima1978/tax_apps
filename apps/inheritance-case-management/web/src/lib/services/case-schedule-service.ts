import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { SavedSchedule, ScheduleStep } from '@/lib/schedule-plan';
import type { SaveCaseScheduleInput } from '@/types/validation';
import { writeAuditLog } from './audit-service';

const SCHEDULE_SELECT = {
  addressee: true, startMonth: true, currentStepId: true, steps: true, updatedAt: true,
} satisfies Prisma.CaseScheduleSelect;

type ScheduleRow = Prisma.CaseScheduleGetPayload<{ select: typeof SCHEDULE_SELECT }>;

const serialize = (row: ScheduleRow): SavedSchedule => ({
  ...row,
  steps: row.steps as unknown as ScheduleStep[],
  updatedAt: row.updatedAt.toISOString(),
});

export async function getCaseSchedule(caseId: number): Promise<SavedSchedule | null> {
  const row = await prisma.caseSchedule.findUnique({ where: { caseId }, select: SCHEDULE_SELECT });
  return row && serialize(row);
}

export type SaveScheduleResult = SavedSchedule | 'NOT_FOUND' | 'CONFLICT';

/** 工程表を保存する。開いたときの版（updatedAt。未保存なら null）から変わっていたら、上書きせずに CONFLICT を返す */
export async function saveCaseSchedule(caseId: number, input: SaveCaseScheduleInput, changedBy: string | null): Promise<SaveScheduleResult> {
  const { updatedAt, ...content } = input;
  return prisma.$transaction(async (tx) => {
    // 案件の行を押さえ、同じ案件の工程表の保存を1つずつにする
    const locked = await tx.$queryRaw<unknown[]>`SELECT "id" FROM "InheritanceCase" WHERE "id" = ${caseId} FOR UPDATE`;
    if (locked.length === 0) return 'NOT_FOUND';

    const before = await tx.caseSchedule.findUnique({ where: { caseId }, select: SCHEDULE_SELECT });
    if ((before?.updatedAt.toISOString() ?? null) !== updatedAt) return 'CONFLICT';

    const data = { ...content, steps: content.steps as unknown as Prisma.InputJsonValue };
    const saved = await tx.caseSchedule.upsert({
      where: { caseId }, create: { caseId, ...data }, update: data, select: SCHEDULE_SELECT,
    });
    await writeAuditLog(tx, 'InheritanceCase', caseId, 'UPDATE', changedBy, [
      { field: 'schedule', old: before ? (before.steps as unknown[]).length : null, new: content.steps.length },
    ]);
    return serialize(saved);
  });
}
