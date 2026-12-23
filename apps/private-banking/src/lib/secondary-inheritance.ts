import { z } from "zod";
import { createInheritanceTaxRequest } from "@/lib/inheritance-tax-integration";
import type { Portfolio, Snapshot } from "@/lib/portfolio-view";

/**
 * 二次相続の試算。一次相続で配偶者が取得する割合を振って、一次＋二次の相続税合計を比べる。
 *
 * 年度（Snapshot.secondaryInheritanceSimulation）に「配偶者の固有財産」と「最後の試算結果」を保存する。
 * 結果には一次相続の計算入力の控え（requestSignature）を持たせ、今の登録内容から組み直した入力と
 * 比べて前提が変わったか判定する（相続税の概算の再計算の要否と同じ仕組み）。
 */

const JPY_PER_MAN_YEN = 10_000;
/** 一次相続で配偶者が取得する割合の試算パターン。 */
export const SPOUSE_SHARE_PERCENTS = [0, 10, 20, 30, 40, 50, 75, 100] as const;
/** 配偶者の固有財産の上限（1千億円）。入力欄は万円で7桁まで。 */
export const MAX_SPOUSE_OWN_ASSETS_JPY = 100_000_000_000;

const jpy = z.number().finite().int().min(0);

const scenarioSchema = z.object({
  spouseSharePercent: z.number().int().min(0).max(100),
  spouseAcquiredJpy: jpy,
  primaryTaxJpy: jpy,
  secondaryEstateJpy: jpy,
  secondaryTaxJpy: jpy,
  combinedTaxJpy: jpy,
});

const resultSchema = z.object({
  calculatedAt: z.string().datetime(),
  /** 試算したときの一次相続の計算入力（inheritanceTaxRequestSignature）。 */
  requestSignature: z.string(),
  heirCount: z.number().int().min(1).max(20),
  primaryEstateValueJpy: jpy,
  recommendedPercent: z.number().int().min(0).max(100),
  scenarios: z.array(scenarioSchema).min(1),
});

export const secondaryInheritanceSimulationSchema = z.object({
  spouseOwnAssetsJpy: jpy.max(MAX_SPOUSE_OWN_ASSETS_JPY),
  /** 翌期更新で固有財産だけ写した年度は、まだ試算していないので null。 */
  result: resultSchema.nullable(),
});

export type SecondaryScenario = z.infer<typeof scenarioSchema>;
export type SecondaryInheritanceResult = z.infer<typeof resultSchema>;
export type SecondaryInheritanceSimulation = z.infer<typeof secondaryInheritanceSimulationSchema>;

/** 保存値を読む。形が合わないもの（手で壊した値など）は保存されていない扱いにする。 */
export function parseSecondaryInheritanceSimulation(value: unknown): SecondaryInheritanceSimulation | null {
  const parsed = secondaryInheritanceSimulationSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** 二次相続の遺産額は「配偶者の固有財産 ＋ 一次で配偶者が取得した財産」を1万円単位へ丸めた額。 */
export function secondaryEstateJpy(spouseOwnAssetsJpy: number, spouseAcquiredJpy: number) {
  return Math.round(Math.max(0, spouseOwnAssetsJpy + spouseAcquiredJpy) / JPY_PER_MAN_YEN) * JPY_PER_MAN_YEN;
}

/** 二次相続の法定相続分。一次の配偶者以外の割合を、配偶者を除いて合計1に直す（代襲相続の割合を保つ）。 */
export function secondaryLegalHeirShares(primaryShares: readonly number[]) {
  const total = primaryShares.reduce((sum, ratio) => sum + ratio, 0);
  return primaryShares.map((ratio) => ratio / total);
}

/** 合計税額が最小のパターン。同額なら配偶者の取得割合が小さい方（先に並ぶ方）。 */
export function recommendedScenario(scenarios: readonly SecondaryScenario[]) {
  return scenarios.reduce((best, scenario) => scenario.combinedTaxJpy < best.combinedTaxJpy ? scenario : best, scenarios[0]!);
}

/** 合計税額の最小と最大の差。 */
export function combinedTaxSpread(scenarios: readonly SecondaryScenario[]) {
  const totals = scenarios.map((scenario) => scenario.combinedTaxJpy);
  return Math.max(...totals) - Math.min(...totals);
}

/** 翌期更新で次の年度へ写す分。固有財産は引き継ぎ、結果は前提が違うので写さない。 */
export function carryOverSecondaryInheritanceSimulation(value: unknown): SecondaryInheritanceSimulation | null {
  const simulation = parseSecondaryInheritanceSimulation(value);
  return simulation ? { spouseOwnAssetsJpy: simulation.spouseOwnAssetsJpy, result: null } : null;
}

/** 試算できる家族構成か（配偶者と第1順位の子がいる）。 */
export function canSimulateSecondaryInheritance(planning: Portfolio["planning"]) {
  return planning.hasSpouse && planning.heirRank === "rank1" && planning.heirCount >= 1;
}

/**
 * 保存済みの試算が今の登録内容と合っているか。画面の注意と印刷の選択肢の両方がこれ1本を見る。
 * - unavailable: 配偶者と子がいない（試算できない家族構成）
 * - none: まだ試算していない
 * - fresh: 試算時と一次相続の計算入力が同じ
 * - changed: B/S・家族・贈与のどれかが一次相続の計算入力を変えた
 */
export type SecondaryInheritanceState = "unavailable" | "none" | "fresh" | "changed";
export function secondaryInheritanceState(
  portfolio: Pick<Portfolio, "planning" | "familyMembers">,
  snapshot: Snapshot,
): SecondaryInheritanceState {
  if (!canSimulateSecondaryInheritance(portfolio.planning)) return "unavailable";
  const result = snapshot.secondaryInheritanceSimulation?.result;
  if (!result) return "none";
  try {
    const integration = createInheritanceTaxRequest({ ...portfolio, snapshots: [{ ...snapshot, isCurrent: true }] } as Portfolio, { useRepresentativeShares: true });
    return integration.source.requestSignature === result.requestSignature ? "fresh" : "changed";
  } catch {
    // 贈与の受取人が親族から外れた、代襲相続の法定相続分が未登録など、今の内容では計算の入力を組めない。試算時から変わっている。
    return "changed";
  }
}
