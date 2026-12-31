import { prisma } from '@/lib/prisma';

type TxClient = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

export interface MergeResult {
  sourceCompany: string;
  targetCompany: string;
  branchesMoved: number;
  branchesMerged: number;
  referrersMoved: number;
  casesReassigned: number;
}

/** まとめられない理由（画面へそのまま返してよい文言）。通信や DB の失敗とは分ける。 */
export class MergeError extends Error {}

export async function mergeCompanies(sourceId: number, targetId: number): Promise<MergeResult> {
  if (sourceId === targetId) {
    throw new MergeError('同じ会社にはまとめられません');
  }

  return prisma.$transaction(async (tx: TxClient) => {
    const source = await tx.company.findUnique({ where: { id: sourceId } });
    const target = await tx.company.findUnique({ where: { id: targetId } });
    if (!source) throw new MergeError('まとめる会社が見つかりません');
    if (!target) throw new MergeError('まとめる先の会社が見つかりません');

    const sourceBranches = await tx.companyBranch.findMany({ where: { companyId: sourceId } });
    const targetBranches = await tx.companyBranch.findMany({ where: { companyId: targetId } });

    // 部門を移すと紹介者の会社も DB が一緒に移すので、移す前に読む
    const sourceReferrers = await tx.referrer.findMany({ where: { companyId: sourceId } });
    const targetReferrers = await tx.referrer.findMany({ where: { companyId: targetId } });

    const branchIdMap = new Map<number, number>();
    let branchesMerged = 0;

    for (const sb of sourceBranches) {
      // 部門名は会社の中で一意なので、無効な部門でも同じ名前ならそこへまとめる
      const existing = targetBranches.find(tb => tb.name === sb.name);
      if (existing) {
        if (sb.active && !existing.active) {
          await tx.companyBranch.update({ where: { id: existing.id }, data: { active: true } });
        }
        branchIdMap.set(sb.id, existing.id);
        branchesMerged++;
      } else {
        await tx.companyBranch.update({
          where: { id: sb.id },
          data: { companyId: targetId },
        });
      }
    }

    let casesReassigned = 0;
    let referrersMoved = 0;

    for (const sr of sourceReferrers) {
      const newBranchId = sr.branchId !== null ? (branchIdMap.get(sr.branchId) ?? sr.branchId) : null;

      const existingTarget = targetReferrers.find(tr =>
        (newBranchId === null && tr.branchId === null) ||
        (newBranchId !== null && tr.branchId === newBranchId)
      );

      if (existingTarget) {
        if (sr.active && !existingTarget.active) {
          await tx.referrer.update({ where: { id: existingTarget.id }, data: { active: true } });
        }
        const result = await tx.inheritanceCase.updateMany({
          where: { referrerId: sr.id },
          data: { referrerId: existingTarget.id },
        });
        casesReassigned += result.count;
        // 削除した案件の控えも付け替える（元に戻したときに紹介元が空にならないように）
        await tx.$executeRaw`UPDATE "DeletedCase" SET "data" = jsonb_set("data", '{case,referrerId}', to_jsonb(${existingTarget.id}::int))
          WHERE "data"->'case'->'referrerId' = to_jsonb(${sr.id}::int)`;
        await tx.referrer.delete({ where: { id: sr.id } });
      } else {
        await tx.referrer.update({
          where: { id: sr.id },
          data: { companyId: targetId, branchId: newBranchId },
        });
      }
      referrersMoved++;
    }

    for (const [sourceBranchId] of branchIdMap) {
      await tx.companyBranch.delete({ where: { id: sourceBranchId } });
    }

    await tx.company.update({
      where: { id: sourceId },
      data: { active: false },
    });

    return {
      sourceCompany: source.name,
      targetCompany: target.name,
      branchesMoved: sourceBranches.length - branchesMerged,
      branchesMerged,
      referrersMoved,
      casesReassigned,
    };
  });
}
