import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/positions/bulk/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    snapshot: { findUnique: vi.fn(), update: vi.fn() },
    position: { findFirst: vi.fn(), create: vi.fn() },
    activityLog: { create: vi.fn() },
  },
}));

const patch = (positions: unknown[]) => PATCH(new Request("http://test/api/positions/bulk", {
  method: "PATCH",
  body: JSON.stringify({ snapshotId: 9, positions }),
}));

const row = (category: string, side: "ASSET" | "LIABILITY") => ({ data: { category, side, name: category, originalAmount: 120000 } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async (callback) => (callback as (tx: typeof prisma) => unknown)(prisma) as never);
  vi.mocked(prisma.snapshot.findUnique).mockResolvedValue({ id: 9, fxRates: {}, household: { id: 3, name: "テスト", clientCode: "003" } } as never);
});

it("資産・負債・個人保証を1回の保存で登録し、区分ごとの末尾に追加する", async () => {
  vi.mocked(prisma.position.findFirst)
    .mockResolvedValueOnce({ sortOrder: 4 } as never)
    .mockResolvedValueOnce({ sortOrder: 8 } as never)
    .mockResolvedValueOnce(null);
  vi.mocked(prisma.position.create).mockResolvedValue({ id: 10 } as never);
  const response = await patch([
    row("PERSONAL_ANNUITY", "ASSET"), row("FUNERAL_EXPENSES", "LIABILITY"),
    row("GUARANTEE", "LIABILITY"), row("ACCOUNTS_PAYABLE", "LIABILITY"),
  ]);
  expect(response.status).toBe(200);
  expect(vi.mocked(prisma.position.create).mock.calls.map(([{ data }]) =>
    [data.category, data.side, data.includedInNetWorth, data.sortOrder],
  )).toEqual([
    ["PERSONAL_ANNUITY", "ASSET", true, 5],
    ["FUNERAL_EXPENSES", "LIABILITY", true, 9],
    ["GUARANTEE", "LIABILITY", false, 0],
    ["ACCOUNTS_PAYABLE", "LIABILITY", true, 10],
  ]);
});

it("科目に合わない資産・負債の区分を保存前に拒否する", async () => {
  expect((await patch([row("GUARANTEE", "ASSET")])).status).toBe(400);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});
