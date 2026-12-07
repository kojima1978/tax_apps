import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ snapshot: { updateMany: vi.fn() }, $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/portfolio", () => ({ getPortfolio: vi.fn() }));
vi.mock("@/lib/activity-log", () => ({ writeActivityLog: vi.fn() }));
import { POST } from "@/app/api/inheritance-tax-calculate/route";
import { getPortfolio } from "@/lib/portfolio";
import { writeActivityLog } from "@/lib/activity-log";

const gifts = { assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 10, regime: "CALENDAR", giftValueJpy: 5000000, additionJpy: 4000000, note: "" }], taxes: [] };
const composition = { hasSpouse: false, selectedRank: "rank1", heirCount: 1 };
const calculation = {
  schemaVersion: "1.0", calculationVersion: "inheritance-tax-2026.3-gifts", taxRuleAsOf: "2026-01-01", calculatedAt: "2026-12-08T00:00:00.000Z", unit: "JPY", familyComposition: composition, legalHeirCount: 1,
  inputEstateValueJpy: 50000000, estateValueJpy: 54000000, insuranceSurrenderValueJpy: 0, insuranceDeathBenefitJpy: 0, insuranceNonTaxableLimitJpy: 0, insuranceNonTaxableAmountJpy: 0, insuranceTaxableDeathBenefitJpy: 0,
  basicDeductionJpy: 36000000, taxableEstateJpy: 18000000, totalTaxBeforeDeductionsJpy: 2200000, totalInheritanceTaxJpy: 2200000, effectiveTaxRateBeforeDeductions: 4, effectiveTaxRate: 4, heirs: [],
  giftAdjustmentsApplied: true, giftAdditionJpy: 4000000,
};
const request = (snapshotId = 2) => new Request("http://localhost/api/inheritance-tax-calculate", { method: "POST", body: JSON.stringify({ householdId: 3, snapshotId }) });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPortfolio).mockResolvedValue({ household: { id: 3, name: "検証世帯", clientCode: "TEST" }, planning: { hasSpouse: false, heirRank: "rank1", heirCount: 1 }, familyMembers: [{ id: 10, name: "受贈者", relationship: "CHILD", acquisitionReason: "INHERITANCE" }], snapshots: [1,2].map((id) => ({ id, fiscalYear: 2026-id+1, asOfDate: "2026-12-31", isCurrent: id === 1, updatedAt: "2026-12-01T00:00:00.000Z", giftAdjustments: id === 2 ? gifts : undefined, positions: [{ side: "ASSET", category: "DEPOSIT", valueJpy: 50000000 } ] })) } as never);
  db.snapshot.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (callback) => callback(db));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => calculation }));
});
it("表示年度の贈与を計算サービスへ渡し、同じ年度へだけ結果を保存する", async () => {
  expect((await POST(request())).status).toBe(200);
  const init = vi.mocked(fetch).mock.calls[0][1]!;
  expect(JSON.parse(String(init.body)).giftAdjustments).toEqual([{ recipient: { kind: "heir", index: 0 }, additionJpy: 4000000, calendarTaxCreditJpy: 0, settlementTaxCreditJpy: 0 }]);
  expect(db.snapshot.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2, updatedAt: new Date("2026-12-01T00:00:00.000Z") } }));
});
it("他顧客の年度と贈与未対応サービスには結果を保存しない", async () => {
  expect((await POST(request(999))).status).toBe(404);
  vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ...calculation, giftAdjustmentsApplied: false }) } as Response);
  expect((await POST(request())).status).toBe(502);
  expect(db.snapshot.updateMany).not.toHaveBeenCalled();
});
it("計算中に年度が変わったとき古い計算結果で上書きしない", async () => {
  db.snapshot.updateMany.mockResolvedValue({ count: 0 });
  expect((await POST(request())).status).toBe(409);
  expect(writeActivityLog).not.toHaveBeenCalled();
});
