import { beforeEach, expect, it, vi } from "vitest";
import { DELETE } from "@/app/api/positions/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    snapshot: { update: vi.fn() },
    position: { findMany: vi.fn(), deleteMany: vi.fn() },
    activityLog: { create: vi.fn() },
  },
}));

const remove = (body: unknown) => DELETE(new Request("http://test/api/positions", { method: "DELETE", body: JSON.stringify(body) }));
const stored = (id: number, snapshotId = 9) => ({ id, snapshotId, name: `明細${id}`, category: "DEPOSIT", valueJpy: 100, snapshot: { id: snapshotId, household: { id: 3, name: "テスト", clientCode: "003" } } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) => (callback as (tx: typeof prisma) => unknown)(prisma) as never);
});

it("選んだ明細を1回でまとめて削除し、記録は1件ずつ残す", async () => {
  vi.mocked(prisma.position.findMany).mockResolvedValue([stored(1), stored(2)] as never);
  expect((await remove({ ids: [1, 2] })).status).toBe(204);
  expect(prisma.position.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: { in: [1, 2] } } });
  expect(prisma.activityLog.create).toHaveBeenCalledTimes(2);
});

it("別の年度が混ざる・見つからない・指定が無いときは、何も消さない", async () => {
  vi.mocked(prisma.position.findMany).mockResolvedValueOnce([stored(1), stored(2, 10)] as never).mockResolvedValueOnce([]);
  expect((await remove({ ids: [1, 2] })).status).toBe(400);
  expect((await remove({ ids: [1] })).status).toBe(404);
  expect((await remove({ ids: [] })).status).toBe(400);
  expect(prisma.position.deleteMany).not.toHaveBeenCalled();
});
