import { describe, expect, it } from "vitest";
import { fullBackupSchema, householdBackupSchema, positionData, restoreAll } from "@/lib/backup";

// 評価方法は算式と科目から決まる派生値なので、復元経路にも既定の文字列を置けない。
// 以前は取り込みスキーマが `.default("手動入力")` を持っていて、ここだけが
// 「手動入力」を書き続ける抜け道になっていた。

/** 明細1件だけを持つ最小の顧客バックアップを、取り込みスキーマに通して返す。 */
const restoredPosition = (overrides: Record<string, unknown>) =>
  householdBackupSchema.parse({
    schemaVersion: 1,
    kind: "household",
    household: { clientCode: "TEST-1", name: "テスト" },
    snapshots: [{
      label: "現状",
      asOfDate: "2026-04-01",
      fiscalYear: 2026,
      positions: [{
        side: "ASSET",
        category: "DEPOSIT",
        name: "普通預金",
        originalAmount: "100",
        valueJpy: "100",
        ...overrides,
      }],
    }],
  }).snapshots[0].positions[0];

it("葬儀関連費用と、制度名が空の退職金をJSONから復元できる", () => {
  expect(positionData(restoredPosition({ side: "LIABILITY", category: "FUNERAL_EXPENSES", name: "葬儀費用", assetDetails: { paymentDueDate: "2026-12-20" } })).category).toBe("FUNERAL_EXPENSES");
  expect(positionData(restoredPosition({ category: "RETIREMENT_ALLOWANCE", name: "", institution: "勤務先" }))).toMatchObject({ name: "", institution: "勤務先" });
});

describe("バックアップの復元：評価方法", () => {
  it("不動産の方針・メモ・希望時期を復元時にも保持する", () => {
    const assetDetails = { propertyType: "LAND", propertyPlan: "KEEP", propertyPlanNote: "家族で保有", propertyPlanTiming: "相続後" };
    expect(positionData(restoredPosition({ category: "HOME_REAL_ESTATE", assetDetails })).assetDetails).toEqual(assetDetails);
  });
  it("列を持たない旧バックアップを、既定の文字列で埋めない", () => {
    expect(restoredPosition({}).valuationMethod).toBeUndefined();
  });

  it("列が無ければ科目と算式から引き直す（「手動入力」は入らない）", () => {
    expect(positionData(restoredPosition({})).valuationMethod).toBe("残高");
    expect(positionData(restoredPosition({ category: "INSURANCE_RIGHTS" })).valuationMethod).toBe("解約返戻金");
    expect(positionData(restoredPosition({ valuationFormula: "LAND_ROADSIDE" })).valuationMethod).toBe("路線価方式");
  });

  it("列を持つバックアップはその値をそのまま戻す", () => {
    // 復元は書き出した内容を再現するもの。ここで引き直すと、
    // バックアップと復元後で中身が変わり、リストア訓練の意味が無くなる。
    expect(positionData(restoredPosition({ valuationMethod: "倍率方式" })).valuationMethod).toBe("倍率方式");
  });
});

describe("バックアップの復元：日付", () => {
  /** 顧客バックアップ1件を組み立てる（日付だけを差し替える）。 */
  const backup = (overrides: { birthDate?: string | null; asOfDate?: string }) => ({
    schemaVersion: 1,
    kind: "household",
    household: { clientCode: "TEST-1", name: "テスト", birthDate: overrides.birthDate ?? null },
    snapshots: [{ label: "現状", asOfDate: overrides.asOfDate ?? "2026-04-01", fiscalYear: 2026, positions: [] }],
  });

  it("実在しない日付のファイルは取り込まない（3月3日として保存しない）", () => {
    // 通すと `new Date("2026-02-31T00:00:00.000Z")` が 3月3日 になり、
    // 取り込んだ時点で元のファイルと中身が違う（どこで変わったか後から辿れない）。
    expect(householdBackupSchema.safeParse(backup({ birthDate: "1974-02-31" })).success).toBe(false);
    expect(householdBackupSchema.safeParse(backup({ asOfDate: "2026-02-31" })).success).toBe(false);
    expect(householdBackupSchema.safeParse(backup({ asOfDate: "2026-13-01" })).success).toBe(false);
  });

  it("日時で書かれた旧いファイルは日付の部分だけ取り込む", () => {
    const parsed = householdBackupSchema.parse(backup({ birthDate: "1974-03-03T00:00:00.000Z", asOfDate: "2026-04-01T00:00:00.000Z" }));
    expect(parsed.household.birthDate).toBe("1974-03-03");
    expect(parsed.snapshots[0].asOfDate).toBe("2026-04-01");
  });
});

describe("バックアップの復元：追加データ", () => {
  it("旧い顧客バックアップでは操作履歴を空配列として扱う", () => {
    const parsed = householdBackupSchema.parse({
      schemaVersion: 1,
      kind: "household",
      household: { clientCode: "TEST-1", name: "テスト" },
      snapshots: [{ label: "現状", asOfDate: "2026-04-01", fiscalYear: 2026 }],
    });

    expect(parsed.activityLogs).toEqual([]);
  });

  it("顧客バックアップの操作履歴を検証して保持し、削除済みのシナリオは読み飛ばす", () => {
    const parsed = householdBackupSchema.parse({
      schemaVersion: 1,
      kind: "household",
      household: { clientCode: "TEST-1", name: "テスト" },
      snapshots: [{ label: "現状", asOfDate: "2026-04-01", fiscalYear: 2026 }],
      planningScenarios: [{ name: "承継案", assetChangePercent: "5.50", inheritanceTaxJpy: "1000000" }],
      activityLogs: [{ action: "CREATE", entityType: "SCENARIO", summary: "承継案を登録", createdAt: "2026-04-02T03:00:00.000Z" }],
    });

    expect(parsed).not.toHaveProperty("planningScenarios");
    expect(parsed.activityLogs[0]).toEqual(expect.objectContaining({ action: "CREATE", summary: "承継案を登録" }));
  });

  it("旧い全体バックアップでも追加テーブルを空配列として扱う", () => {
    const parsed = fullBackupSchema.parse({
      schemaVersion: 1,
      kind: "full",
      data: { households: [], snapshots: [], positions: [], familyMembers: [], planningScenarios: [{ id: 1, householdId: 1, name: "旧シナリオ" }] },
    });

    expect(parsed.data.activityLogs).toEqual([]);
    // 削除済みのシナリオ（2026-11-17）は読み飛ばす
    expect(parsed.data).not.toHaveProperty("planningScenarios");
  });
});

describe("バックアップの復元：取得者・負担者と区分", () => {
  const at = "2026-04-01T00:00:00.000Z";
  const stamps = { createdAt: at, updatedAt: at };
  const twoClients = (familyMemberId: number, memberExtra: Record<string, unknown> = {}) => ({
    schemaVersion: 2,
    kind: "full",
    data: {
      households: [1, 2].map((id) => ({ id, clientCode: `TEST-${id}`, name: `検証${id}`, ...stamps })),
      snapshots: [1, 2].map((id) => ({ id, householdId: id, label: "現在", asOfDate: "2026-04-01", fiscalYear: 2026, isCurrent: true, ...stamps })),
      positions: [{ id: 1, snapshotId: 1, side: "ASSET", category: "DEPOSIT", name: "普通預金", originalAmount: "100", valueJpy: "100", ...stamps }],
      familyMembers: [1, 2].map((id) => ({ id, householdId: id, name: `家族${id}`, relationship: "CHILD", ...stamps, ...memberExtra })),
      positionAllocations: [{ id: 5, positionId: 1, familyMemberId, role: "ACQUIRER", numerator: 1, denominator: 1, ...stamps }],
    },
  });

  it("別の顧客の家族が取得者になっている全体バックアップは、何も消さずに断る", async () => {
    // 確認は DB へ触る前に終わる（テスト環境に DB は無いので、触っていれば別のエラーになる）
    await expect(restoreAll(fullBackupSchema.parse(twoClients(2)))).rejects.toThrow("別の顧客の家族");
  });

  it("決まった値でない区分は読み込まず、以前の「本人」は読み込める", () => {
    expect(fullBackupSchema.safeParse(twoClients(1)).success).toBe(true);
    expect(fullBackupSchema.safeParse(twoClients(1, { relationship: "SELF" })).success).toBe(true);
    for (const extra of [{ relationship: "COUSIN" }, { acquisitionReason: "" }, { disabilityCategory: "一般" }]) {
      expect(fullBackupSchema.safeParse(twoClients(1, extra)).success).toBe(false);
    }
    expect(() => restoredPosition({ liquidity: "VERY_HIGH" })).toThrow();
    expect(() => restoredPosition({ valuationFormula: "OTHER" })).toThrow();
  });
});

describe("バックアップの復元：系統キー", () => {
  it("持っているキーは取り込み、無い旧いバックアップでも読める", () => {
    expect(restoredPosition({ lineageKey: "8b1f2c1e-0000-4000-8000-000000000001" }).lineageKey).toBe("8b1f2c1e-0000-4000-8000-000000000001");
    expect(restoredPosition({}).lineageKey).toBeUndefined();
    expect(() => restoredPosition({ lineageKey: "壊れた値" })).toThrow();
  });
});

it("旧住所のバックアップも復元時に5項目へ移行し、原文を再保存しない", () => {
  const saved = positionData(restoredPosition({ category: "HOME_REAL_ESTATE", assetDetails: { propertyType: "LAND", propertyAddress: "東京都港区大字テスト字サンプル1番2", propertyPlan: "KEEP" } }));
  expect(saved.assetDetails).toEqual({ propertyType: "LAND", prefectureName: "東京都", municipalityName: "港区", municipalityCode: "13103", townName: "大字テスト", aza: "字サンプル", lotNumber: "1番2", propertyPlan: "KEEP" });
});

describe("バックアップの復元：二次相続の試算", () => {
  const snapshotOf = (extra: Record<string, unknown>) => householdBackupSchema.parse({
    schemaVersion: 1,
    kind: "household",
    household: { clientCode: "TEST-1", name: "テスト" },
    snapshots: [{ label: "現状", asOfDate: "2026-04-01", fiscalYear: 2026, positions: [], ...extra }],
  }).snapshots[0];

  it("項目の無い旧バックアップも取り込める（未試算として戻す）", () => {
    expect(snapshotOf({}).secondaryInheritanceSimulation).toBeUndefined();
  });

  it("保存した固有財産と結果をそのまま持ち運ぶ", () => {
    const simulation = { spouseOwnAssetsJpy: 50_000_000, result: null };
    expect(snapshotOf({ secondaryInheritanceSimulation: simulation }).secondaryInheritanceSimulation).toEqual(simulation);
  });
});
