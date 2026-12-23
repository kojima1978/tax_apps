import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/portfolio", () => ({ getPortfolio: vi.fn() }));
import { GET } from "@/app/api/inheritance-tax-quick-table/route";
import { getPortfolio } from "@/lib/portfolio";
import { createInheritanceTaxRequest } from "@/lib/inheritance-tax-integration";
import type { Portfolio } from "@/lib/portfolio-view";

const planning = { hasSpouse: true, heirRank: "rank1", heirCount: 2 } as const;
const position = { side: "ASSET", category: "DEPOSIT", valueJpy: 334_560_000, note: "" };
const savedYear = { id: 1, isCurrent: false, positions: [position] };
const currentYear = { id: 2, isCurrent: true, positions: [{ ...position, valueJpy: 800_000_000 }], inheritanceTaxCalculation: null };
const calculationFor = (year: typeof savedYear, calculatedAt: string) => {
  const { request, source } = createInheritanceTaxRequest({ planning, familyMembers: [], snapshots: [{ ...year, isCurrent: true }] } as unknown as Portfolio);
  return { calculatedAt, source, inputEstateValueJpy: request.estateValueJpy, estateValueJpy: request.estateValueJpy, familyComposition: request.familyComposition };
};
const calculation = calculationFor(savedYear, "2026-12-15T00:00:00.000Z");
const portfolioFor = (year = savedYear, savedCalculation = calculation) =>
  ({ planning, familyMembers: [], snapshots: [{ ...year, inheritanceTaxCalculation: savedCalculation }, currentYear] }) as unknown as Awaited<ReturnType<typeof getPortfolio>>;
const row = (estateValueJpy: number) => ({ estateValueJpy, totalTaxJpy: 1, effectiveTaxRate: 1, taxAfterSpouseDeductionJpy: 1, secondary: null });
const taxApi = vi.fn(async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  return { ok: true, json: async () => ({ stepJpy: 5_000_000, rows: [row(body.fromEstateValueJpy), row(body.toEstateValueJpy)] }) };
});
const request = (snapshotId: number) => new Request(`http://localhost/api/inheritance-tax-quick-table?householdId=3&snapshotId=${snapshotId}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPortfolio).mockResolvedValue(portfolioFor());
  vi.stubGlobal("fetch", taxApi);
});

it("保存済みの概算の相続人の構成で、課税価格の前後を早見表 API に頼む", async () => {
  const response = await GET(request(1));
  expect(response.status).toBe(200);
  const [url, init] = taxApi.mock.calls[0];
  expect(url).toMatch(/\/api\/tax-table$/);
  expect(JSON.parse(String(init.body))).toEqual({ familyComposition: calculation.familyComposition, fromEstateValueJpy: 285_000_000, toEstateValueJpy: 385_000_000 });
  const table = await response.json();
  expect(table).toMatchObject({ calculatedAt: calculation.calculatedAt, estateValueJpy: 334_560_000, nearestJpy: 335_000_000 });
  expect(table.rows).toHaveLength(2);
});

it("概算が無い年度は 404、計算サービスの応答が壊れていれば 502", async () => {
  expect((await GET(request(2))).status).toBe(404);
  expect(taxApi).not.toHaveBeenCalled();
  taxApi.mockResolvedValueOnce({ ok: true, json: async () => ({ rows: [] }) } as never);
  expect((await GET(request(1))).status).toBe(502);
  taxApi.mockRejectedValueOnce(new Error("down"));
  expect((await GET(request(1))).status).toBe(502);
});


it("別年度の資産額変更で古い早見表を拒否し、再計算後は新しい金額の行を返す", async () => {
  const editedYear = { ...savedYear, positions: [{ ...position, valueJpy: 344_560_000 }] };
  vi.mocked(getPortfolio).mockResolvedValueOnce(portfolioFor(editedYear));
  const stale = await GET(request(1));
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: "最新条件で相続税を再計算してください。" });
  expect(taxApi).not.toHaveBeenCalled();

  const recalculated = calculationFor(editedYear, "2026-12-16T00:00:00.000Z");
  vi.mocked(getPortfolio).mockResolvedValueOnce(portfolioFor(editedYear, recalculated));
  const fresh = await GET(request(1));
  expect(fresh.status).toBe(200);
  expect(await fresh.json()).toMatchObject({ calculatedAt: recalculated.calculatedAt, estateValueJpy: 344_560_000, nearestJpy: 345_000_000 });
});

it("代襲相続では登録した法定相続分も渡し、計算サービスが無視したら 502", async () => {
  const share = (taxShareNumerator: number, taxShareDenominator: number) => ({ taxShareNumerator, taxShareDenominator, acquisitionReason: "INHERITANCE" });
  const family = {
    planning: { hasSpouse: true, heirRank: "rank1", heirCount: 3 },
    familyMembers: [
      { id: 1, name: "架空 花子", relationship: "SPOUSE", ...share(1, 2) },
      { id: 2, name: "架空 一郎", relationship: "CHILD", ...share(1, 4) },
      { id: 3, name: "架空 孫一", relationship: "GRANDCHILD", ...share(1, 8) },
      { id: 4, name: "架空 孫二", relationship: "GRANDCHILD", ...share(1, 8) },
    ],
  };
  const { request: taxRequest, source } = createInheritanceTaxRequest({ ...family, snapshots: [{ ...savedYear, isCurrent: true }] } as unknown as Portfolio, { useRepresentativeShares: true });
  const saved = { ...calculation, source, familyComposition: taxRequest.familyComposition, registeredLegalHeirSharesApplied: true };
  vi.mocked(getPortfolio).mockResolvedValue({ ...family, snapshots: [{ ...savedYear, inheritanceTaxCalculation: saved }, currentYear] } as unknown as Awaited<ReturnType<typeof getPortfolio>>);

  expect((await GET(request(1))).status).toBe(502);
  expect(JSON.parse(String(taxApi.mock.calls[0][1].body)).registeredLegalHeirShares).toEqual([1 / 4, 1 / 8, 1 / 8]);
  taxApi.mockResolvedValueOnce({ ok: true, json: async () => ({ stepJpy: 5_000_000, registeredLegalHeirSharesApplied: true, rows: [row(335_000_000)] }) } as never);
  expect((await GET(request(1))).status).toBe(200);
});

it("メモだけの変更では再計算を求めない", async () => {
  vi.mocked(getPortfolio).mockResolvedValueOnce(portfolioFor({
    ...savedYear,
    positions: [{ ...position, note: "架空の確認メモ" }],
  }));
  expect((await GET(request(1))).status).toBe(200);
  expect(taxApi).toHaveBeenCalledTimes(1);
});
