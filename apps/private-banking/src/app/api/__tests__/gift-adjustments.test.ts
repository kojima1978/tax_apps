import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ snapshot: { findUnique: vi.fn(), updateMany: vi.fn() }, familyMember: { findMany: vi.fn() }, $executeRaw: vi.fn(), $transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/activity-log", () => ({ writeActivityLog: vi.fn() }));
import { PUT } from "@/app/api/gift-adjustments/route";
import { writeActivityLog } from "@/lib/activity-log";
const adjustments = { assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 10, regime: "CALENDAR", giftValueJpy: 1000000, additionJpy: 1000000, note: "" }], taxes: [] };
const request = (value: unknown = adjustments) => new Request("http://localhost/api/gift-adjustments", { method: "PUT", body: JSON.stringify({ snapshotId: 7, expectedUpdatedAt: "2026-12-01T00:00:00.000Z", adjustments: value }) });
beforeEach(() => {
  vi.clearAllMocks();
  db.snapshot.findUnique.mockResolvedValue({ id: 7, householdId: 3, household: { name: "検証世帯", clientCode: "TEST" } });
  db.familyMember.findMany.mockResolvedValue([{ id: 10 }]);
  db.snapshot.updateMany.mockResolvedValue({ count: 1 });
  db.$transaction.mockImplementation(async (callback) => callback(db));
});
it("年度へ保存して旧計算を無効化し、B/S明細には触れない", async () => {
  expect((await PUT(request())).status).toBe(200);
  expect(db.familyMember.findMany).toHaveBeenCalledWith({ where: { householdId: 3, id: { in: [10] } }, select: { id: true } });
  expect(db.snapshot.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7, updatedAt: new Date("2026-12-01T00:00:00.000Z") }, data: expect.objectContaining({ giftAdjustments: adjustments, estimatedInheritanceTax: 0, inheritanceTaxUpdatedAt: null }) }));
  expect(writeActivityLog).toHaveBeenCalledOnce();
});
it("中身の変わらない保存では計算結果を残す", async () => {
  db.snapshot.findUnique.mockResolvedValue({ id: 7, householdId: 3, household: { name: "検証世帯", clientCode: "TEST" }, giftAdjustments: adjustments });
  expect((await PUT(request())).status).toBe(200);
  const data = db.snapshot.updateMany.mock.calls[0][0].data;
  expect(data.giftAdjustments).toEqual(adjustments);
  expect(data).not.toHaveProperty("inheritanceTaxCalculation");
  expect(data).not.toHaveProperty("estimatedInheritanceTax");
});
it("他顧客の親族IDと同時更新を保存しない", async () => {
  db.familyMember.findMany.mockResolvedValue([]);
  expect((await PUT(request())).status).toBe(409);
  expect(db.snapshot.updateMany).not.toHaveBeenCalled();
  db.familyMember.findMany.mockResolvedValue([{ id: 10 }]); db.snapshot.updateMany.mockResolvedValue({ count: 0 });
  expect((await PUT(request())).status).toBe(409);
  expect(writeActivityLog).not.toHaveBeenCalled();
});
it("加算対象額が贈与額を超える入力と存在しない年度を拒否する", async () => {
  expect((await PUT(request({ ...adjustments, assets: [{ ...adjustments.assets[0], additionJpy: 2000000 }] }))).status).toBe(400);
  db.snapshot.findUnique.mockResolvedValue(null);
  expect((await PUT(request())).status).toBe(404);
});

it("暦年課税で加算対象額が0円でも、対応する贈与額と贈与税額控除を保存する", async () => {
  const verified = {
    assets: [{ ...adjustments.assets[0], giftDate: "2024-01-20", giftValueJpy: 200_000, additionJpy: 0 }],
    taxes: [{ id: "00000000-0000-4000-8000-000000000002", familyMemberId: 10, year: 2024, regime: "CALENDAR", taxCreditJpy: 9_000, note: "" }],
  };
  expect((await PUT(request(verified))).status).toBe(200);
  expect(db.snapshot.updateMany.mock.calls[0][0].data.giftAdjustments).toEqual(verified);
});
