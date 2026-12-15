import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/portfolio", () => ({ getPortfolio: vi.fn() }));
import { GET } from "@/app/api/inheritance-tax-quick-table/route";
import { getPortfolio } from "@/lib/portfolio";

const calculation = { calculatedAt: "2026-12-15T00:00:00.000Z", estateValueJpy: 334_560_000, familyComposition: { hasSpouse: true, selectedRank: "rank1", heirCount: 2 } };
const portfolio = { snapshots: [{ id: 1, inheritanceTaxCalculation: calculation }, { id: 2, inheritanceTaxCalculation: null }] };
const row = (estateValueJpy: number) => ({ estateValueJpy, totalTaxJpy: 1, effectiveTaxRate: 1, taxAfterSpouseDeductionJpy: 1, secondary: null });
const taxApi = vi.fn(async (_url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  return { ok: true, json: async () => ({ stepJpy: 5_000_000, rows: [row(body.fromEstateValueJpy), row(body.toEstateValueJpy)] }) };
});
const request = (snapshotId: number) => new Request(`http://localhost/api/inheritance-tax-quick-table?householdId=3&snapshotId=${snapshotId}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPortfolio).mockResolvedValue(structuredClone(portfolio) as never);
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
