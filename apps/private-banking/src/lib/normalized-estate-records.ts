import type { BenefitRecipient, GiftAssetRecord, GiftTaxRecord, Prisma } from "@prisma/client";
import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import type { AssetDetails } from "@/lib/portfolio-view";

export const recipientInclude = { benefitRecipients: { orderBy: { sortOrder: "asc" } } } as const;
export const giftRecordsInclude = {
  giftAssets: { orderBy: { sortOrder: "asc" } },
  giftTaxes: { orderBy: { sortOrder: "asc" } },
} as const;

export function assetDetailsWithRecipients(position: {
  assetDetails: Prisma.JsonValue;
  benefitRecipients?: BenefitRecipient[];
}): AssetDetails | null {
  const details = position.assetDetails as AssetDetails | null;
  if (!position.benefitRecipients?.length) return details;
  return { ...details, benefitAllocations: position.benefitRecipients.map(row => ({
    recipient: row.legacyName ?? "",
    ...(row.familyMemberId === null ? {} : { familyMemberId: row.familyMemberId }),
    numerator: row.numerator,
    denominator: row.denominator,
  })) };
}

export function giftRecordsOf(snapshot: {
  giftAdjustments: Prisma.JsonValue;
  giftAssets?: GiftAssetRecord[];
  giftTaxes?: GiftTaxRecord[];
}) {
  if (!snapshot.giftAssets || !snapshot.giftTaxes) return giftAdjustmentsOf(snapshot.giftAdjustments);
  return giftAdjustmentsOf({
    assets: snapshot.giftAssets.map(row => ({
      id: row.id, name: row.name, giftDate: row.giftDate.toISOString().slice(0, 10),
      familyMemberId: row.familyMemberId, regime: row.regime, note: row.note,
      giftValueJpy: Number(row.giftValueJpy), additionJpy: Number(row.additionJpy),
    })),
    taxes: snapshot.giftTaxes.map(row => ({
      id: row.id, familyMemberId: row.familyMemberId, year: row.year, regime: row.regime,
      taxCreditJpy: Number(row.taxCreditJpy), note: row.note,
    })),
  });
}
