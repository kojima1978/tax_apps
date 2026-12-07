import { prisma } from "./prisma";
import { benefitRows, invalidBenefitMember, resolveBenefitDetails } from "./benefit-recipients";
import type { AssetDetails } from "./portfolio-view";

/** 単件・一括の全保存経路で、他世帯のID・氏名だけの指定を拒否する。 */
export async function bindBenefitRecipients<T extends { category: string; assetDetails: AssetDetails }>(positions: T[], householdId: number) {
  const targets = positions.filter((position) => position.category === "INSURANCE" || position.category === "RETIREMENT_ALLOWANCE");
  if (!targets.length) return null;
  const members = await prisma.familyMember.findMany({ where: { householdId }, select: { id: true, name: true } });
  if (targets.some((position) => invalidBenefitMember(position.assetDetails, position.category, members))) {
    return "受取人に別の顧客または削除済みの親族が含まれています。受取人を選び直してください。";
  }
  if (targets.some((position) => benefitRows(position.assetDetails, position.category).some((row) => row.familyMemberId === undefined))) {
    return "受取人を親族関係に登録し、一覧から選び直してください。";
  }
  for (const position of targets) position.assetDetails = resolveBenefitDetails(position.assetDetails, position.category, members);
  return null;
}
