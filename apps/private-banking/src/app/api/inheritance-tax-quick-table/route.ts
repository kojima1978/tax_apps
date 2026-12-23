import { NextResponse } from "next/server";
import { z } from "zod";
import { createInheritanceTaxRequest, inheritanceTaxStaleness, LEGAL_SHARES_UNSUPPORTED_MESSAGE } from "@/lib/inheritance-tax-integration";
import { getPortfolio } from "@/lib/portfolio";
import type { Portfolio } from "@/lib/portfolio-view";
import { taxQuickTableApiSchema, taxQuickTableRange, taxTableApiUrl, type TaxQuickTable } from "@/lib/tax-quick-table";

const inputSchema = z.object({
  householdId: z.coerce.number().int().positive(),
  snapshotId: z.coerce.number().int().positive(),
});

/**
 * 印刷の「相続税の早見表」の行。保存済みの相続税の概算と同じ相続人の構成で、課税価格の合計額の前後を
 * シミュレーターの早見表 API に計算させる。読むだけで DB には書かない。
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const input = inputSchema.safeParse(params);
  if (!input.success) return NextResponse.json({ error: "入力値が正しくありません。" }, { status: 400 });
  const { householdId, snapshotId } = input.data;

  let portfolio;
  try {
    portfolio = await getPortfolio(householdId);
  } catch {
    return NextResponse.json({ error: "管理対象がありません。" }, { status: 404 });
  }
  const snapshot = portfolio.snapshots.find((row) => row.id === snapshotId);
  const calculation = snapshot?.inheritanceTaxCalculation;
  if (!snapshot || !calculation) return NextResponse.json({ error: "相続税の概算がまだありません。" }, { status: 404 });

  if (inheritanceTaxStaleness(portfolio, snapshot, calculation) !== "fresh") {
    return NextResponse.json({ error: "最新条件で相続税を再計算してください。" }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }

  // 概算が最新なので、今の登録から組んだ法定相続分は概算の計算に使ったものと同じ（代襲相続がなければ undefined）。
  const { registeredLegalHeirShares } = createInheritanceTaxRequest(
    { ...portfolio, snapshots: [{ ...snapshot, isCurrent: true }] } as Portfolio,
    { useRepresentativeShares: true },
  ).request;
  const range = taxQuickTableRange(calculation.estateValueJpy);
  const apiKey = process.env.INHERITANCE_TAX_API_KEY;
  let rows;
  try {
    const response = await fetch(taxTableApiUrl(process.env.INHERITANCE_TAX_API_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({ familyComposition: calculation.familyComposition, registeredLegalHeirShares, fromEstateValueJpy: range.fromEstateValueJpy, toEstateValueJpy: range.toEstateValueJpy }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const parsed = taxQuickTableApiSchema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !parsed.success) return NextResponse.json({ error: "早見表を計算できませんでした。" }, { status: 502 });
    if (registeredLegalHeirShares && !parsed.data.registeredLegalHeirSharesApplied) return NextResponse.json({ error: LEGAL_SHARES_UNSUPPORTED_MESSAGE }, { status: 502 });
    rows = parsed.data.rows;
  } catch {
    return NextResponse.json({ error: "相続税の計算サービスへ接続できませんでした。" }, { status: 502 });
  }

  const table: TaxQuickTable = {
    calculatedAt: calculation.calculatedAt,
    estateValueJpy: calculation.estateValueJpy,
    nearestJpy: range.nearestJpy,
    familyComposition: calculation.familyComposition,
    rows,
  };
  return NextResponse.json(table, { headers: { "Cache-Control": "no-store" } });
}
