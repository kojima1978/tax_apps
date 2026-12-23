import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ snapshot: { updateMany: vi.fn() }, $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/portfolio", () => ({ getPortfolio: vi.fn() }));
vi.mock("@/lib/activity-log", () => ({ writeActivityLog: vi.fn() }));
import { POST } from "@/app/api/inheritance-tax-secondary/route";
import { getPortfolio } from "@/lib/portfolio";
import { writeActivityLog } from "@/lib/activity-log";
import { createInheritanceTaxRequest } from "@/lib/inheritance-tax-integration";
import type { Portfolio } from "@/lib/portfolio-view";

const portfolio = {
  household: { id: 3, name: "検証世帯", clientCode: "TEST" },
  planning: { hasSpouse: true, heirRank: "rank1", heirCount: 2 },
  familyMembers: [
    { id: 10, name: "架空 配偶者", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" },
    { id: 11, name: "架空 長男", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
    { id: 12, name: "架空 長女", relationship: "CHILD", acquisitionReason: "INHERITANCE" },
  ],
  // 1 が現在年度、2 が過去の年度。過去の年度を見て試算したらその年度の B/S で計算する。
  snapshots: [1, 2].map((id) => ({ id, fiscalYear: 2027 - id, asOfDate: "2026-12-31", isCurrent: id === 1, updatedAt: "2026-12-01T00:00:00.000Z", positions: [{ side: "ASSET", category: "DEPOSIT", valueJpy: id === 1 ? 300_000_000 : 200_000_000 }] })),
};
// 一次（配偶者あり）は配偶者の取得額を割合どおりに、二次（配偶者なし）は遺産額の1割を税額として返す。
const taxApi = vi.fn(async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  const primary = body.familyComposition.hasSpouse;
  const spouseAcquired = primary ? body.estateValueJpy * body.spouseAcquisition.value / 100 : 0;
  const total = primary ? Math.round((body.estateValueJpy - spouseAcquired) / 10) : Math.round(body.estateValueJpy / 10);
  return { ok: true, json: async () => ({
    schemaVersion: "1.0", calculationVersion: "test", taxRuleAsOf: "2026-01-01", calculatedAt: "2026-12-15T00:00:00.000Z", unit: "JPY", familyComposition: body.familyComposition, ...(body.registeredLegalHeirShares ? { registeredLegalHeirSharesApplied: true } : {}), legalHeirCount: 3,
    inputEstateValueJpy: body.estateValueJpy, estateValueJpy: body.estateValueJpy, insuranceSurrenderValueJpy: 0, insuranceDeathBenefitJpy: 0, insuranceNonTaxableLimitJpy: 0, insuranceNonTaxableAmountJpy: 0, insuranceTaxableDeathBenefitJpy: 0,
    basicDeductionJpy: 0, taxableEstateJpy: 0, totalTaxBeforeDeductionsJpy: total, totalInheritanceTaxJpy: total, effectiveTaxRateBeforeDeductions: 0, effectiveTaxRate: 0,
    heirs: primary ? [{ id: null, label: "配偶者", type: "spouse", legalShareRatio: 0.5, legalShareAmountJpy: 0, taxOnLegalShareJpy: 0, acquisitionAmountJpy: spouseAcquired, proportionalTaxJpy: 0, surchargeAmountJpy: 0, taxBeforeDeductionsJpy: 0, spouseDeductionJpy: 0, finalTaxJpy: 0 }] : [],
  }) };
});
const request = (body: Record<string, unknown>) => new Request("http://localhost/api/inheritance-tax-secondary", { method: "POST", body: JSON.stringify({ householdId: 3, snapshotId: 2, spouseOwnAssetsJpy: 50_000_000, ...body }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPortfolio).mockResolvedValue(structuredClone(portfolio) as never);
  db.snapshot.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (callback) => callback(db));
  vi.stubGlobal("fetch", taxApi);
});

it("表示中の年度の B/S で8パターン試算し、固有財産と結果をその年度へ保存する", async () => {
  const response = await POST(request({}));
  expect(response.status).toBe(200);
  const { simulation } = await response.json();
  expect(simulation.spouseOwnAssetsJpy).toBe(50_000_000);
  expect(simulation.result.primaryEstateValueJpy).toBe(200_000_000);
  expect(simulation.result.scenarios.map((row: { spouseSharePercent: number }) => row.spouseSharePercent)).toEqual([0, 10, 20, 30, 40, 50, 75, 100]);
  expect(simulation.result.scenarios).toContainEqual(expect.objectContaining({ spouseSharePercent: 50, spouseAcquiredJpy: 100_000_000, secondaryEstateJpy: 150_000_000, primaryTaxJpy: 10_000_000, secondaryTaxJpy: 15_000_000, combinedTaxJpy: 25_000_000 }));
  const past = { ...portfolio, snapshots: portfolio.snapshots.map((row) => ({ ...row, isCurrent: row.id === 2 })) };
  expect(simulation.result.requestSignature).toBe(createInheritanceTaxRequest(past as unknown as Portfolio).source.requestSignature);
  expect(db.snapshot.updateMany).toHaveBeenCalledWith({ where: { id: 2, updatedAt: new Date("2026-12-01T00:00:00.000Z") }, data: { secondaryInheritanceSimulation: simulation } });
  expect(writeActivityLog).toHaveBeenCalledWith(db, expect.objectContaining({ action: "CALCULATE", entityType: "TAX", entityId: 2 }));
});

it("他の顧客の年度・配偶者のいない家族・計算の失敗では保存しない", async () => {
  expect((await POST(request({ snapshotId: 999 }))).status).toBe(404);
  vi.mocked(getPortfolio).mockResolvedValue({ ...structuredClone(portfolio), planning: { hasSpouse: false, heirRank: "rank1", heirCount: 2 }, familyMembers: portfolio.familyMembers.slice(1) } as never);
  expect((await POST(request({}))).status).toBe(422);
  vi.mocked(getPortfolio).mockResolvedValue(structuredClone(portfolio) as never);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
  expect((await POST(request({}))).status).toBe(502);
  expect((await POST(request({ spouseOwnAssetsJpy: -1 }))).status).toBe(400);
  expect(db.snapshot.updateMany).not.toHaveBeenCalled();
});

const share = (taxShareNumerator: number, taxShareDenominator: number) => ({ taxShareNumerator, taxShareDenominator });
const representativeFamily = [
  { ...portfolio.familyMembers[0], ...share(1, 2) },
  { ...portfolio.familyMembers[1], ...share(1, 4) },
  { id: 13, name: "架空 孫一", relationship: "GRANDCHILD", acquisitionReason: "INHERITANCE", ...share(1, 8) },
  { id: 14, name: "架空 孫二", relationship: "GRANDCHILD", acquisitionReason: "INHERITANCE", ...share(1, 8) },
];
const representative = (familyMembers: unknown[] = representativeFamily) => ({ ...structuredClone(portfolio), planning: { hasSpouse: true, heirRank: "rank1", heirCount: 3 }, familyMembers }) as never;

it("代襲相続では登録した法定相続分を一次へ、配偶者を除いて合計1に直した割合を二次へ渡す", async () => {
  vi.mocked(getPortfolio).mockResolvedValue(representative());
  expect((await POST(request({}))).status).toBe(200);
  const bodies = taxApi.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
  for (const body of bodies) expect(body.registeredLegalHeirShares).toEqual(body.familyComposition.hasSpouse ? [1 / 4, 1 / 8, 1 / 8] : [1 / 2, 1 / 4, 1 / 4]);
});

it("代襲相続がなければ法定相続分は渡さない", async () => {
  await POST(request({}));
  for (const [, init] of taxApi.mock.calls) expect(JSON.parse(String(init.body))).not.toHaveProperty("registeredLegalHeirShares");
});

it("代襲相続の法定相続分が未登録なら登録を求め、計算サービスが持分を無視したら保存しない", async () => {
  vi.mocked(getPortfolio).mockResolvedValue(representative(representativeFamily.map((member) => ({ ...member, taxShareNumerator: null, taxShareDenominator: null }))));
  const missing = await POST(request({}));
  expect(missing.status).toBe(422);
  expect((await missing.json()).error).toContain("法定相続分を登録");
  expect(taxApi).not.toHaveBeenCalled();

  vi.mocked(getPortfolio).mockResolvedValue(representative());
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = { ...await (await taxApi(url, init)).json(), registeredLegalHeirSharesApplied: undefined };
    return { ok: true, json: async () => body };
  }));
  const outdated = await POST(request({}));
  expect(outdated.status).toBe(502);
  expect((await outdated.json()).error).toContain("サービスを更新");
  expect(db.snapshot.updateMany).not.toHaveBeenCalled();
});

it("試算中に年度が変わったとき古い結果で上書きしない", async () => {
  db.snapshot.updateMany.mockResolvedValue({ count: 0 });
  expect((await POST(request({}))).status).toBe(409);
  expect(writeActivityLog).not.toHaveBeenCalled();
});
