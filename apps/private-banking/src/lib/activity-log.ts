import { Prisma, PrismaClient } from "@prisma/client";
import type { ActivityAction, ActivityEntityType } from "./activity-labels";

type ActivityDb = PrismaClient | Prisma.TransactionClient;

export type ActivityInput = {
  householdId: number | null;
  householdName: string;
  clientCode: string;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId?: string | number | null;
  summary: string;
  details?: Prisma.InputJsonValue;
};

/** 業務データの更新と同じトランザクションで呼び出せる監査ログ。 */
export function writeActivityLog(db: ActivityDb, input: ActivityInput) {
  return db.activityLog.create({
    data: {
      ...input,
      entityId: input.entityId == null ? null : String(input.entityId),
      details: input.details ?? Prisma.DbNull,
    },
  });
}
