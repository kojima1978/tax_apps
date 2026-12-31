import { z } from "zod";

/**
 * 決まった値しか取らない列の値の一覧。DB の CHECK（migration `guard_allocations_and_codes`）と同じもの。
 * 増やすときは CHECK を作り直す migration も要る（coded-columns.test.ts が食い違いで落ちる）。
 * 科目（category）は増えやすいので CHECK を置かず、入力の検証（position-input.ts）だけで守る。
 */
export const codedColumns = {
  "Position.side": ["ASSET", "LIABILITY"],
  "Position.liquidity": ["HIGH", "MEDIUM", "LOW"],
  "Position.valuationFormula": ["MANUAL", "STOCK", "UNIT_RATE", "LAND_ROADSIDE", "LAND_MULTIPLIER", "BUILDING"],
  "PositionAllocation.role": ["ACQUIRER", "DEBT_BEARER"],
  // SELF（本人）は画面からは登録しない。以前のバックアップに残っていても戻せるよう認める
  "FamilyMember.relationship": ["SELF", "SPOUSE", "CHILD", "GRANDCHILD", "PARENT", "GRANDPARENT", "SIBLING", "NIECE_NEPHEW", "OTHER"],
  "FamilyMember.acquisitionReason": ["INHERITANCE", "BEQUEST", "GIFT", "OTHER"],
  "FamilyMember.disabilityCategory": ["NONE", "GENERAL", "SPECIAL"],
  "Household.heirRank": ["none", "rank1", "rank2", "rank3"],
} as const;

export const positionSideSchema = z.enum(codedColumns["Position.side"]);
export const liquiditySchema = z.enum(codedColumns["Position.liquidity"]);
export const valuationFormulaSchema = z.enum(codedColumns["Position.valuationFormula"]);
export const allocationRoleSchema = z.enum(codedColumns["PositionAllocation.role"]);
export const relationshipSchema = z.enum(codedColumns["FamilyMember.relationship"]);
export const acquisitionReasonSchema = z.enum(codedColumns["FamilyMember.acquisitionReason"]);
export const disabilityCategorySchema = z.enum(codedColumns["FamilyMember.disabilityCategory"]);
export const heirRankSchema = z.enum(codedColumns["Household.heirRank"]);
