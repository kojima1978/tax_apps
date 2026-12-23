import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeActivityLog } from "@/lib/activity-log";
import { inheritanceTaxApiCalculationSchema } from "@/lib/inheritance-tax-calculation";
import { createInheritanceTaxRequest, InvalidRepresentativeSharesError, LEGAL_SHARES_UNSUPPORTED_MESSAGE } from "@/lib/inheritance-tax-integration";
import { getPortfolio } from "@/lib/portfolio";
import type { Portfolio } from "@/lib/portfolio-view";
import { prisma } from "@/lib/prisma";
import {
  MAX_SPOUSE_OWN_ASSETS_JPY,
  SPOUSE_SHARE_PERCENTS,
  canSimulateSecondaryInheritance,
  recommendedScenario,
  secondaryEstateJpy,
  secondaryLegalHeirShares,
  type SecondaryInheritanceSimulation,
  type SecondaryScenario,
} from "@/lib/secondary-inheritance";

const inputSchema = z.object({
  householdId: z.coerce.number().int().positive(),
  snapshotId: z.coerce.number().int().positive(),
  spouseOwnAssetsJpy: z.coerce.number().int().min(0).max(MAX_SPOUSE_OWN_ASSETS_JPY),
});

/**
 * 二次相続の試算。表示中の年度の B/S で一次相続を取得割合ごと（`SPOUSE_SHARE_PERCENTS`）に計算し、結果を配偶者の固有財産と一緒に
 * その年度へ保存する（相続税の概算と同じく、計算中に年度が変わったら保存しない）。
 */
export async function POST(request: Request) {
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "入力値が正しくありません。" }, { status: 400 });
  const { householdId, snapshotId, spouseOwnAssetsJpy } = input.data;

  let portfolio;
  try {
    portfolio = await getPortfolio(householdId);
  } catch {
    return NextResponse.json({ error: "管理対象がありません。" }, { status: 404 });
  }

  const snapshot = portfolio.snapshots.find((row) => row.id === snapshotId);
  if (!snapshot) return NextResponse.json({ error: "対象年度がこの顧客に見つかりません。" }, { status: 404 });

  if (!canSimulateSecondaryInheritance(portfolio.planning as Portfolio["planning"])) {
    return NextResponse.json({ error: "二次相続の試算は、配偶者と第1順位（子）がいる場合に利用できます。" }, { status: 422 });
  }

  let integration;
  try {
    integration = createInheritanceTaxRequest({ ...portfolio, snapshots: portfolio.snapshots.map((row) => ({ ...row, isCurrent: row.id === snapshotId })) } as Portfolio, { useRepresentativeShares: true });
  } catch (error) {
    if (error instanceof InvalidRepresentativeSharesError) return NextResponse.json({ error: error.message }, { status: 422 });
    return NextResponse.json({ error: "対象年度のB/Sがありません。" }, { status: 404 });
  }

  const { familyComposition, registeredLegalHeirShares } = integration.request;

  const apiUrl = process.env.INHERITANCE_TAX_API_URL
    ?? "http://inheritance-tax-app:3004/inheritance-tax-app/api/calculate";
  const apiKey = process.env.INHERITANCE_TAX_API_KEY;

  async function callTaxApi(body: unknown) {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const parsed = inheritanceTaxApiCalculationSchema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !parsed.success) return null;
    return parsed.data;
  }

  const scenarios: SecondaryScenario[] = [];
  try {
    for (const percent of SPOUSE_SHARE_PERCENTS) {
      // 一次相続：配偶者取得割合を percent% に固定して計算。
      const primary = await callTaxApi({
        ...integration.request,
        spouseAcquisition: { mode: "custom", value: percent, unit: "percent" },
      });
      if (!primary) return NextResponse.json({ error: "相続税を計算できませんでした。" }, { status: 502 });
      if (registeredLegalHeirShares && !primary.registeredLegalHeirSharesApplied) return NextResponse.json({ error: LEGAL_SHARES_UNSUPPORTED_MESSAGE }, { status: 502 });
      const spouseAcquiredJpy = primary.heirs.find((heir) => heir.type === "spouse")?.acquisitionAmountJpy ?? 0;

      // 二次相続：配偶者の固有財産 ＋ 一次で取得した財産を、第1順位（子・代襲相続の孫）のみで相続すると仮定。
      const estate = secondaryEstateJpy(spouseOwnAssetsJpy, spouseAcquiredJpy);
      const secondary = await callTaxApi({
        estateValueJpy: estate,
        familyComposition: { hasSpouse: false, selectedRank: "rank1", heirCount: familyComposition.heirCount },
        ...(registeredLegalHeirShares ? { registeredLegalHeirShares: secondaryLegalHeirShares(registeredLegalHeirShares) } : {}),
        spouseAcquisition: { mode: "legal" },
      });
      if (!secondary) return NextResponse.json({ error: "相続税を計算できませんでした。" }, { status: 502 });

      scenarios.push({
        spouseSharePercent: percent,
        spouseAcquiredJpy,
        primaryTaxJpy: primary.totalInheritanceTaxJpy,
        secondaryEstateJpy: estate,
        secondaryTaxJpy: secondary.totalInheritanceTaxJpy,
        combinedTaxJpy: primary.totalInheritanceTaxJpy + secondary.totalInheritanceTaxJpy,
      });
    }
  } catch {
    return NextResponse.json({ error: "相続税の計算サービスへ接続できませんでした。" }, { status: 502 });
  }

  const recommended = recommendedScenario(scenarios);
  const simulation: SecondaryInheritanceSimulation = {
    spouseOwnAssetsJpy,
    result: {
      calculatedAt: new Date().toISOString(),
      requestSignature: integration.source.requestSignature,
      heirCount: familyComposition.heirCount,
      primaryEstateValueJpy: integration.request.estateValueJpy,
      recommendedPercent: recommended.spouseSharePercent,
      scenarios,
    },
  };

  const saved = await prisma.$transaction(async (tx) => {
    const update = await tx.snapshot.updateMany({
      where: { id: snapshotId, updatedAt: new Date(snapshot.updatedAt) },
      data: { secondaryInheritanceSimulation: simulation as Prisma.InputJsonValue },
    });
    if (!update.count) return false;
    await writeActivityLog(tx, {
      householdId: portfolio.household.id,
      householdName: portfolio.household.name,
      clientCode: portfolio.household.clientCode,
      action: "CALCULATE",
      entityType: "TAX",
      entityId: snapshotId,
      summary: `二次相続を試算（${snapshot.fiscalYear}年度・合計最小 ${recommended.spouseSharePercent}% ${recommended.combinedTaxJpy.toLocaleString("ja-JP")}円）`,
    });
    return true;
  });
  if (!saved) return NextResponse.json({ error: "試算中に年度の情報が変更されました。最新の内容で試算し直してください。" }, { status: 409 });

  return NextResponse.json({ simulation });
}
