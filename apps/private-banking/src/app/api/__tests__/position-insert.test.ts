import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/positions/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    household: { findUnique: vi.fn() },
    snapshot: { findUnique: vi.fn(), update: vi.fn() },
    position: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    activityLog: { create: vi.fn() },
  },
}));

const post = (extra: object) => POST(new Request("http://test/api/positions", {
  method: "POST",
  body: JSON.stringify({ snapshotId: 9, category: "DEPOSIT", side: "ASSET", name: "預金", originalAmount: 1000, ...extra }),
}));
const createdOrder = () => vi.mocked(prisma.position.create).mock.calls[0][0].data.sortOrder;
const renumbered = () => vi.mocked(prisma.position.update).mock.calls.map(([{ where, data }]) => [where.id, data.sortOrder]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) => (callback as (tx: typeof prisma) => unknown)(prisma) as never);
  vi.mocked(prisma.snapshot.findUnique).mockResolvedValue({ id: 9, householdId: 3, fxRates: {} } as never);
  vi.mocked(prisma.household.findUnique).mockResolvedValue({ id: 3, name: "テスト", clientCode: "003" } as never);
  vi.mocked(prisma.position.create).mockResolvedValue({ id: 10 } as never);
  vi.mocked(prisma.position.findMany).mockResolvedValue([{ id: 1, sortOrder: 0 }, { id: 2, sortOrder: 1 }, { id: 3, sortOrder: 2 }] as never);
});

it("位置の指定が無ければ末尾に追加し、ほかの明細は動かさない", async () => {
  expect((await post({})).status).toBe(201);
  expect(createdOrder()).toBe(3);
  expect(renumbered()).toEqual([]);
});

it("指定した明細のすぐ下に入れ、後ろの明細だけを1つずつ送る", async () => {
  expect((await post({ insertAfterId: 1 })).status).toBe(201);
  expect(createdOrder()).toBe(1);
  expect(renumbered()).toEqual([[2, 2], [3, 3]]);
});

it("指定した明細が同じ区分に無ければ末尾に追加する", async () => {
  expect((await post({ insertAfterId: 99 })).status).toBe(201);
  expect(createdOrder()).toBe(3);
  expect(renumbered()).toEqual([]);
});

it("位置の指定が数でなければ受け付けない", async () => {
  expect((await post({ insertAfterId: "x" })).status).toBe(400);
  expect(prisma.position.create).not.toHaveBeenCalled();
});
