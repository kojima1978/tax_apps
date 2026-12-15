import { Prisma, type BenefitRecipient, type FamilyMember, type Position as PositionRecord, type PositionAllocation as PositionAllocationRecord } from "@prisma/client";
import { familyComposition, type AcquisitionReason, type DisabilityCategory, type FamilyMember as FamilyMemberView, type Relationship } from "@/lib/family";
import { parseFxRates, positionCurrencies } from "@/lib/fx-rates";
import { parseInheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { parseSecondaryInheritanceSimulation } from "@/lib/secondary-inheritance";
import type { Position, ValuationFormula } from "@/lib/portfolio-view";
import { assetDetailsWithRecipients, giftRecordsInclude, giftRecordsOf, recipientInclude } from "@/lib/normalized-estate-records";
import { prisma } from "@/lib/prisma";
import { migrateLegacyBenefitDetails, resolveBenefitDetails } from "@/lib/benefit-recipients";

const toNumber = (value: Prisma.Decimal) => Number(value.toString());
const toOptionalNumber = (value: Prisma.Decimal | null) => value === null ? null : toNumber(value);

/**
 * DB の明細を画面・API で扱う形（Decimal は number、日時は文字列）へ直す。
 * 顧客1件のポートフォリオと不動産一覧の両方がこの変換を通るので、
 * 片方だけ Decimal のままになって金額の計算が文字列連結になる事故を防ぐ。
 */
type PositionWithAllocations = PositionRecord & { benefitRecipients?: BenefitRecipient[]; allocations?: Array<PositionAllocationRecord & { familyMember: Pick<FamilyMember, "name"> }> };
export function toPositionView(position: PositionWithAllocations): Position & { snapshotId: number; sortOrder: number; createdAt: string; updatedAt: string } {
  const { benefitRecipients, ...record } = position;
  return {
    ...record,
    side: position.side as Position["side"],
    valuationFormula: position.valuationFormula as ValuationFormula,
    assetDetails: assetDetailsWithRecipients({ assetDetails: position.assetDetails, benefitRecipients }),
    originalAmount: toNumber(position.originalAmount),
    fxRate: toNumber(position.fxRate),
    valueJpy: toNumber(position.valueJpy),
    valuationQuantity: toOptionalNumber(position.valuationQuantity),
    valuationUnitPrice: toOptionalNumber(position.valuationUnitPrice),
    adjustmentRate: toOptionalNumber(position.adjustmentRate),
    landArea: toOptionalNumber(position.landArea),
    roadsideValue: toOptionalNumber(position.roadsideValue),
    fixedAssetTaxValue: toOptionalNumber(position.fixedAssetTaxValue),
    valuationMultiplier: toOptionalNumber(position.valuationMultiplier),
    ownershipShare: toOptionalNumber(position.ownershipShare),
    allocations: (position.allocations ?? []).map((allocation) => ({
      id: allocation.id,
      familyMemberId: allocation.familyMemberId,
      familyMemberName: allocation.familyMember.name,
      role: allocation.role as "ACQUIRER" | "DEBT_BEARER",
      numerator: allocation.numerator,
      denominator: allocation.denominator,
    })),
    createdAt: position.createdAt.toISOString(),
    updatedAt: position.updatedAt.toISOString(),
  };
}

/** 明細・贈与記録を年度の表示形へ直すときに一緒に読む関連。顧客1件の画面と顧客一覧の判定で同じものを読む。 */
export const snapshotViewInclude = {
  ...giftRecordsInclude,
  positions: { include: { ...recipientInclude, allocations: { include: { familyMember: { select: { name: true } } }, orderBy: { id: "asc" } } }, orderBy: [{ side: "asc" }, { sortOrder: "asc" }, { id: "asc" }] },
} satisfies Prisma.SnapshotInclude;
/** 親族の並び。受取人・取得者の順番がこれで決まり、相続税の計算の入力にもなる。 */
export const familyMemberOrder = [{ sortOrder: "asc" }, { id: "asc" }] satisfies Prisma.FamilyMemberOrderByWithRelationInput[];
type SnapshotRecord = Prisma.SnapshotGetPayload<{ include: typeof snapshotViewInclude }>;
type HouseholdComposition = { hasSpouse: boolean; heirRank: string; heirCount: number };

/**
 * 家族構成は親族関係タブの明細を唯一の真実の源とする。
 * 明細が1件でもあれば明細から導出し、明細が空のときだけ household に保存した簡易入力値を使う。
 */
export function planningOf(household: HouseholdComposition, familyMembers: FamilyMember[]) {
  const composition = familyMembers.length > 0
    ? familyComposition(familyMembers.map((member) => ({
      relationship: member.relationship as Relationship,
      acquisitionReason: member.acquisitionReason as AcquisitionReason,
    })))
    : { hasSpouse: household.hasSpouse, heirRank: household.heirRank as "none" | "rank1" | "rank2" | "rank3", heirCount: household.heirCount };
  return { hasSpouse: composition.hasSpouse, heirRank: composition.heirRank, heirCount: composition.heirCount };
}

export const toFamilyMemberView = (member: FamilyMember): FamilyMemberView => ({
  id: member.id,
  name: member.name,
  nameKana: member.nameKana,
  relationship: member.relationship as Relationship,
  acquisitionReason: member.acquisitionReason as AcquisitionReason,
  civilShareNumerator: member.civilShareNumerator,
  civilShareDenominator: member.civilShareDenominator,
  taxShareNumerator: member.taxShareNumerator,
  taxShareDenominator: member.taxShareDenominator,
  specialTaxAddition: member.specialTaxAddition,
  disabilityCategory: member.disabilityCategory as DisabilityCategory,
  birthDate: member.birthDate?.toISOString().slice(0, 10) ?? null,
  note: member.note,
  sortOrder: member.sortOrder,
});

export const toSnapshotView = (snapshot: SnapshotRecord, familyMembers: FamilyMember[]) => ({
  id: snapshot.id,
  label: snapshot.label,
  asOfDate: snapshot.asOfDate.toISOString().slice(0, 10),
  fiscalYear: snapshot.fiscalYear,
  isCurrent: snapshot.isCurrent,
  estimatedInheritanceTax: toNumber(snapshot.estimatedInheritanceTax),
  inheritanceTaxCalculation: parseInheritanceTaxCalculation(snapshot.inheritanceTaxCalculation),
  secondaryInheritanceSimulation: parseSecondaryInheritanceSimulation(snapshot.secondaryInheritanceSimulation),
  otherTaxes: toNumber(snapshot.otherTaxes),
  successionCosts: toNumber(snapshot.successionCosts),
  inheritanceTaxUpdatedAt: snapshot.inheritanceTaxUpdatedAt?.toISOString() ?? null,
  giftAdjustments: giftRecordsOf(snapshot),
  fxRates: parseFxRates(snapshot.fxRates),
  updatedAt: snapshot.updatedAt.toISOString(),
  positions: snapshot.positions.map((position) => {
    const view = toPositionView(position);
    return { ...view, assetDetails: view.assetDetails ? resolveBenefitDetails(migrateLegacyBenefitDetails(view.assetDetails, view.category, familyMembers), view.category, familyMembers) : null };
  }),
});

export async function getPortfolio(householdId?: number) {
  // 顧客は画面から作成する。ここでテストデータを自動生成すると、
  // 顧客を全件削除したあとにテスト顧客が復活してしまう。
  // 担当者は台帳（Staff）にあるので、名前を出すには毎回ここで引く。
  const staffInclude = { include: { staff: { select: { name: true } } } } as const;
  const household = householdId === undefined
    ? await prisma.household.findFirst({ orderBy: { id: "asc" }, ...staffInclude })
    : await prisma.household.findUnique({ where: { id: householdId }, ...staffInclude });
  if (!household) throw new Error("HOUSEHOLD_NOT_FOUND");
  const snapshots = await prisma.snapshot.findMany({
    where: { householdId: household.id },
    include: snapshotViewInclude,
    orderBy: [{ isCurrent: "desc" }, { fiscalYear: "desc" }],
  });
  const familyMembers = await prisma.familyMember.findMany({
    where: { householdId: household.id },
    orderBy: familyMemberOrder,
  });

  const extraCurrencies = await prisma.appCurrency.findMany({ orderBy: { code: "asc" }, select: { code: true } });
  return {
    currencies: [...positionCurrencies, ...extraCurrencies.map((item) => item.code)],
    household: {
      id: household.id,
      clientCode: household.clientCode,
      name: household.name,
      nameKana: household.nameKana,
      birthDate: household.birthDate?.toISOString().slice(0, 10) ?? null,
      staffId: household.staffId,
      assignedStaff: household.staff?.name ?? "",
      relatedCompany: household.relatedCompany,
      currency: household.currency,
    },
    // 税金・費用は年度（snapshots）が持つ。ここには家族構成だけを置く。
    planning: planningOf(household, familyMembers),
    familyMembers: familyMembers.map(toFamilyMemberView),
    snapshots: snapshots.map((snapshot) => toSnapshotView(snapshot, familyMembers)),
  };
}
