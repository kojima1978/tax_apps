import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/positions/bulk/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    snapshot: { findUnique: vi.fn(), update: vi.fn() },
    position: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    activityLog: { create: vi.fn() },
  },
}));

const patch = (positions: unknown[], rowOrders?: unknown[]) => PATCH(new Request("http://test/api/positions/bulk", {
  method: "PATCH",
  body: JSON.stringify({ snapshotId: 9, positions, rowOrders }),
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

const orderRow = (id: number, sortOrder: number) => ({ id, sortOrder, side: "ASSET", includedInNetWorth: true });

it("並び順だけの変更は対象の位置を入れ替え、他の明細と金額は更新しない", async () => {
  vi.mocked(prisma.position.findMany).mockResolvedValue([orderRow(7, 0), orderRow(20, 1), orderRow(8, 2)] as never);
  const response = await patch([], [{ previousIds: [7, 8], rows: [{ id: 8 }, { id: 7 }] }]);
  expect(response.status).toBe(200);
  expect(prisma.position.create).not.toHaveBeenCalled();
  expect(vi.mocked(prisma.position.update).mock.calls.map(([args]) => args)).toEqual([
    { where: { id: 8 }, data: { sortOrder: 0 } }, { where: { id: 7 }, data: { sortOrder: 2 } },
  ]);
});

it("登録と並び順の変更をまとめ、新規行を既存行より前に置く", async () => {
  vi.mocked(prisma.position.findFirst).mockResolvedValue({ sortOrder: 1 } as never);
  vi.mocked(prisma.position.create).mockResolvedValue({ id: 9 } as never);
  vi.mocked(prisma.position.findMany).mockResolvedValue([orderRow(7, 0), orderRow(8, 1), orderRow(9, 2)] as never);
  const response = await patch([row("DEPOSIT", "ASSET")], [{ previousIds: [7, 8], rows: [{ id: 7 }, { newIndex: 0 }, { id: 8 }] }]);
  expect(response.status).toBe(200);
  expect(vi.mocked(prisma.position.update).mock.calls.map(([args]) => args)).toEqual([
    { where: { id: 9 }, data: { sortOrder: 1 } }, { where: { id: 8 }, data: { sortOrder: 2 } },
  ]);
});

it("表示時から登録済み明細の順が変わっている場合は上書きしない", async () => {
  vi.mocked(prisma.position.findMany).mockResolvedValue([orderRow(8, 0), orderRow(7, 1)] as never);
  expect((await patch([], [{ previousIds: [7, 8], rows: [{ id: 8 }, { id: 7 }] }])).status).toBe(409);
  expect(prisma.position.update).not.toHaveBeenCalled();
});
