import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { INITIAL_SCHEDULE_WORKS, type ScheduleStandard, type ScheduleWork } from '@/lib/schedule-plan';
import type { SaveScheduleStandardInput } from '@/types/validation';

const serialize = (row: { works: Prisma.JsonValue; updatedAt: Date }): ScheduleStandard => ({
  works: row.works as unknown as ScheduleWork[],
  updatedAt: row.updatedAt.toISOString(),
});

/** 会社の標準工程。まだ保存していなければ初期の内容を返す */
export async function getScheduleStandard(): Promise<ScheduleStandard> {
  const row = await prisma.scheduleStandard.findFirst({ orderBy: { id: 'asc' } });
  return row ? serialize(row) : { works: [...INITIAL_SCHEDULE_WORKS], updatedAt: null };
}

/** 標準工程を保存する。開いたときの版（updatedAt。未保存なら null）から変わっていたら、上書きせずに CONFLICT を返す */
export async function saveScheduleStandard({ works, updatedAt }: SaveScheduleStandardInput): Promise<ScheduleStandard | 'CONFLICT'> {
  return prisma.$transaction(async (tx) => {
    // 1行しか持たない表なので、表ごと押さえて保存を1つずつにする（初めての保存が重なっても2行にならない。読む側は待たない）
    await tx.$executeRaw`LOCK TABLE "ScheduleStandard" IN SHARE ROW EXCLUSIVE MODE`;
    const before = await tx.scheduleStandard.findFirst({ orderBy: { id: 'asc' } });
    if ((before?.updatedAt.toISOString() ?? null) !== updatedAt) return 'CONFLICT';

    const data = { works: works as unknown as Prisma.InputJsonValue };
    return serialize(before
      ? await tx.scheduleStandard.update({ where: { id: before.id }, data })
      : await tx.scheduleStandard.create({ data }));
  });
}
