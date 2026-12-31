import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as getClients } from "@/app/api/clients/route";
import { POST as bulkAssignStaff } from "@/app/api/clients/bulk-staff/route";
import { PATCH as savePositionAllocations } from "@/app/api/positions/allocations/route";
import { POST as createSnapshot } from "@/app/api/snapshots/route";
import { exportHousehold, householdBackupSchema, importHousehold } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

const runIntegrationTests = process.env.RUN_INTEGRATION_TESTS === "1";
const clientCode = "INTEGRATION-TEST";
let householdId = 0;
let staffId = 0;

const jsonRequest = (url: string, method: string, body: unknown) => new Request(url, {
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// 社員台帳へ届かない環境では、取り込み・復元のたびに台帳の応答待ち（3秒）が入る
vi.setConfig({ testTimeout: 30_000 });

describe.runIf(runIntegrationTests)("private-banking API integration", () => {
  beforeAll(async () => {
    await prisma.activityLog.deleteMany({ where: { clientCode: { startsWith: clientCode } } });
    await prisma.household.deleteMany({ where: { clientCode: { startsWith: clientCode } } });
    const household = await prisma.household.create({
      data: {
        clientCode,
        name: "統合テスト顧客",
        snapshots: {
          create: {
            label: "2026年度",
            fiscalYear: 2026,
            asOfDate: new Date("2026-01-01T00:00:00.000Z"),
            isCurrent: true,
          },
        },
      },
    });
    householdId = household.id;
  });

  afterAll(async () => {
    await prisma.activityLog.deleteMany({ where: { clientCode: { startsWith: clientCode } } });
    await prisma.household.deleteMany({ where: { clientCode: { startsWith: clientCode } } });
    if (staffId) await prisma.staff.deleteMany({ where: { id: staffId } });
  });

  it("実DBの顧客データから品質上の不備を判定する", async () => {
    const response = await getClients();
    expect(response.status).toBe(200);
    const clients = await response.json() as Array<{ id: number; qualityIssues: Array<{ code: string }> }>;
    const client = clients.find((item) => item.id === householdId);
    expect(client?.qualityIssues.map((issue) => issue.code)).toEqual(expect.arrayContaining([
      "staff-missing",
      "birth-date-missing",
      "family-missing",
      "assets-missing",
      "tax-not-calculated",
    ]));
  });

  it("顧客バックアップを別顧客へ復元する（旧ファイルのシナリオは読み飛ばす）", async () => {
    // 2026-11-17 に PlanningScenario を削除した。それより前のファイルに残る planningScenarios は取り込まない
    const exported = householdBackupSchema.parse({
      ...await exportHousehold(householdId),
      planningScenarios: [{ name: "旧シナリオ", assetChangePercent: "7.50", note: "読み飛ばす" }],
    });
    expect(exported).not.toHaveProperty("planningScenarios");
    expect(exported.activityLogs).toHaveLength(0);

    const imported = await importHousehold(exported);
    expect(imported.renamedClientCode).toBe(`${clientCode}-2`);
    expect(imported.counts).toEqual(expect.objectContaining({ activityLogs: 0 }));
    expect(imported.counts).not.toHaveProperty("planningScenarios");

    const restored = await prisma.household.findUniqueOrThrow({
      where: { id: imported.household.id },
      include: { activityLogs: { orderBy: { createdAt: "asc" } } },
    });
    expect(restored.activityLogs).toHaveLength(0);
    expect(restored.activityLogs.every((log) => log.clientCode === `${clientCode}-2`)).toBe(true);
  });

  it("前年度コピーと顧客の持ち出しで、明細の系統キーがつながったまま写る", async () => {
    const source = await prisma.snapshot.findFirstOrThrow({ where: { householdId, fiscalYear: 2026 } });
    const original = await prisma.position.create({ data: { snapshotId: source.id, side: "ASSET", category: "DEPOSIT", name: "系統テスト預金", originalAmount: 100, valueJpy: 100 } });
    expect(original.lineageKey).toMatch(/^[0-9a-f-]{36}$/);
    const response = await createSnapshot(jsonRequest("http://integration.test/api/snapshots", "POST", { sourceSnapshotId: source.id, fiscalYear: 2027, creationMode: "COPY" }));
    expect(response.status).toBe(201);
    const copied = await prisma.position.findFirstOrThrow({ where: { snapshot: { householdId, fiscalYear: 2027 }, name: "系統テスト預金" } });
    expect(copied.lineageKey).toBe(original.lineageKey);

    // 持ち出し → 取り込みは別の顧客になるのでキーを振り直し、2年のつながりは保つ
    const exported = householdBackupSchema.parse(await exportHousehold(householdId));
    const imported = await importHousehold(exported);
    const keys = await prisma.position.findMany({ where: { snapshot: { householdId: imported.household.id }, name: "系統テスト預金" }, select: { lineageKey: true } });
    expect(keys).toHaveLength(2);
    expect(new Set(keys.map((row) => row.lineageKey)).size).toBe(1);
    expect(keys[0].lineageKey).not.toBe(original.lineageKey);

    // キーの無い旧いファイルは、隣の年度で1件だけ一致する明細を結び直す
    const keyless = householdBackupSchema.parse({ ...exported, snapshots: exported.snapshots.map((snapshot) => ({ ...snapshot, positions: snapshot.positions.map((position) => ({ ...position, lineageKey: undefined })) })) });
    const legacy = await importHousehold(keyless);
    const legacyKeys = await prisma.position.findMany({ where: { snapshot: { householdId: legacy.household.id }, name: "系統テスト預金" }, select: { lineageKey: true } });
    expect(new Set(legacyKeys.map((row) => row.lineageKey)).size).toBe(1);
  });

  it("担当者未設定の顧客へ担当者を一括設定し、履歴も残す", async () => {
    const staff = await prisma.staff.create({ data: { staffCode: `IT-${Date.now()}`, name: `統合テスト担当-${Date.now()}`, nameKana: "トウゴウテスト", staffDirectoryId: 1_000_000_000 + (Date.now() % 1_000_000_000) } });
    staffId = staff.id;
    const response = await bulkAssignStaff(jsonRequest("http://integration.test/api/clients/bulk-staff", "POST", { householdIds: [householdId], staffId }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ count: 1, staffName: staff.name }));
    expect(await prisma.household.findUnique({ where: { id: householdId }, select: { staffId: true } })).toEqual({ staffId });
    expect(await prisma.activityLog.findFirst({ where: { householdId, summary: { contains: staff.name } } })).not.toBeNull();
  });

  it("一覧で入力した評価額を既約分数にして取得者へ保存する", async () => {
    const snapshot = await prisma.snapshot.findFirstOrThrow({ where: { householdId } });
    // 下で familyMemberId の昇順に読むので、ID の大小が決まるよう順に作る（並行だと入れ替わって時々落ちた）
    const first = await prisma.familyMember.create({ data: { householdId, name: "長女", relationship: "CHILD", sortOrder: 0 } });
    const second = await prisma.familyMember.create({ data: { householdId, name: "長男", relationship: "CHILD", sortOrder: 1 } });
    const position = await prisma.position.create({ data: {
      snapshotId: snapshot.id, side: "ASSET", category: "DEPOSIT", name: "割り振りテスト預金", originalAmount: 100, valueJpy: 100,
    } });
    const response = await savePositionAllocations(jsonRequest("http://integration.test/api/positions/allocations", "PATCH", {
      snapshotId: snapshot.id,
      positions: [{ positionId: position.id, amounts: [{ familyMemberId: first.id, amountJpy: 25 }, { familyMemberId: second.id, amountJpy: 75 }] }],
    }));
    expect(response.status).toBe(200);
    expect(await prisma.positionAllocation.findMany({ where: { positionId: position.id }, orderBy: { familyMemberId: "asc" }, select: { familyMemberId: true, numerator: true, denominator: true, role: true } })).toEqual([
      { familyMemberId: first.id, numerator: 1, denominator: 4, role: "ACQUIRER" },
      { familyMemberId: second.id, numerator: 3, denominator: 4, role: "ACQUIRER" },
    ]);
  });

  it("別の顧客の家族と決まった値でない区分は、DB が受け付けない", async () => {
    const other = await prisma.household.create({ data: { clientCode: `${clientCode}-OTHER`, name: "別の顧客", familyMembers: { create: { name: "別の家族", relationship: "CHILD" } } }, include: { familyMembers: true } });
    const position = await prisma.position.findFirstOrThrow({ where: { snapshot: { householdId }, name: "割り振りテスト預金" }, include: { allocations: true } });
    const outsider = { positionId: position.id, snapshotId: position.snapshotId, familyMemberId: other.familyMembers[0].id, role: "ACQUIRER", numerator: 1, denominator: 1 };
    // 顧客IDをどちらに合わせても、明細か家族のどちらかと食い違う
    await expect(prisma.positionAllocation.create({ data: { ...outsider, householdId } })).rejects.toThrow();
    await expect(prisma.positionAllocation.create({ data: { ...outsider, householdId: other.id } })).rejects.toThrow();
    await expect(prisma.position.update({ where: { id: position.id }, data: { liquidity: "VERY_HIGH" } })).rejects.toThrow();
    // 割り振りが残っている家族は消せない。顧客ごとなら消せる
    await expect(prisma.familyMember.delete({ where: { id: position.allocations[0].familyMemberId } })).rejects.toThrow();
    expect(await prisma.positionAllocation.count({ where: { positionId: position.id } })).toBe(2);
    await prisma.household.delete({ where: { id: other.id } });
  });

  it("年度コピーと顧客データの取り込みで、取得者の割り振りも顧客ごとに写る", async () => {
    const source = await prisma.snapshot.findFirstOrThrow({ where: { householdId }, orderBy: { fiscalYear: "asc" } });
    const copied = await createSnapshot(jsonRequest("http://integration.test/api/snapshots", "POST", { sourceSnapshotId: source.id, fiscalYear: 2035, creationMode: "COPY" }));
    expect(copied.status).toBe(201);
    const { snapshot } = await copied.json() as { snapshot: { id: number } };
    expect(await prisma.positionAllocation.count({ where: { snapshotId: snapshot.id, householdId } })).toBe(2);
    const imported = await importHousehold(householdBackupSchema.parse(JSON.parse(JSON.stringify(await exportHousehold(householdId)))));
    expect(await prisma.positionAllocation.count({ where: { householdId: imported.household.id } })).toBe(4);
    await prisma.household.delete({ where: { id: imported.household.id } });
    expect(await prisma.positionAllocation.count({ where: { householdId: imported.household.id } })).toBe(0);
  });
});
