import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock は import より上に巻き上げられるため、モック本体も hoisted で用意する。
const prismaMock = vi.hoisted(() => ({
  household: { findFirst: vi.fn(), findUnique: vi.fn() },
  snapshot: { findMany: vi.fn() },
  familyMember: { findMany: vi.fn() },
  appCurrency: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { getPortfolio } = await import("@/lib/portfolio");

it("印刷と画面に渡す受取人名はDBに保存したIDから取得し、改名が全年度へ反映される", async () => {
  prismaMock.household.findUnique.mockResolvedValue(household);
  prismaMock.familyMember.findMany.mockResolvedValue([{ id: 11, name: "改名後", relationship: "SPOUSE", acquisitionReason: "INHERITANCE", birthDate: null }]);
  prismaMock.appCurrency.findMany.mockResolvedValue([]);
  const insurance = { ...snapshot.positions[0], category: "INSURANCE", assetDetails: { benefitAllocations: [{ familyMemberId: 11, numerator: 1, denominator: 1 }] } };
  prismaMock.snapshot.findMany.mockResolvedValue([{ ...snapshot, positions: [insurance] }, { ...snapshot, id: 19, fiscalYear: 2024, isCurrent: false, positions: [insurance] }]);
  const result = await getPortfolio(7);
  expect(result.snapshots.map((item) => item.positions[0].assetDetails?.beneficiary)).toEqual(["改名後", "改名後"]);
});

/** Decimal は toString() しか使わないので、テストでは同じ振る舞いの値で代用する。 */
const decimal = (value: number) => ({ toString: () => String(value) }) as unknown as Prisma.Decimal;

/** 担当者は台帳から名前だけを引く。問い合わせの形まで含めて確かめる。 */
const staffInclude = { include: { staff: { select: { name: true } } } };

const household = {
  id: 7,
  clientCode: "PB-000007",
  name: "山田 太郎",
  nameKana: "ヤマダ タロウ",
  birthDate: new Date("1970-05-10T00:00:00.000Z"),
  staffId: 3,
  staff: { name: "佐藤" },
  currency: "JPY",
  hasSpouse: true,
  heirRank: 1,
  heirCount: 3,
};

const snapshot = {
  id: 18,
  label: "現在",
  asOfDate: new Date("2025-12-31T00:00:00.000Z"),
  fiscalYear: 2025,
  isCurrent: true,
  estimatedInheritanceTax: decimal(12000000),
  otherTaxes: decimal(500000),
  successionCosts: decimal(3000000),
  inheritanceTaxUpdatedAt: new Date("2026-04-01T00:00:00.000Z"),
  updatedAt: new Date("2026-04-01T09:00:00.000Z"),
  positions: [
    {
      id: 101,
      side: "ASSET",
      category: "REAL_ESTATE",
      name: "賃貸土地",
      originalAmount: decimal(27000000),
      fxRate: decimal(1),
      valueJpy: decimal(27000000),
      valuationQuantity: null,
      valuationUnitPrice: null,
      adjustmentRate: decimal(0.9),
      landArea: decimal(200),
      roadsideValue: decimal(300000),
      fixedAssetTaxValue: null,
      valuationMultiplier: null,
      ownershipShare: decimal(0.5),
      ownershipNumerator: 1,
      ownershipDenominator: 2,
      createdAt: new Date("2026-01-10T00:00:00.000Z"),
      updatedAt: new Date("2026-01-10T00:00:00.000Z"),
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.snapshot.findMany.mockResolvedValue([snapshot]);
  prismaMock.familyMember.findMany.mockResolvedValue([]);
  prismaMock.appCurrency.findMany.mockResolvedValue([]);
});

describe("getPortfolio", () => {
  it("顧客がいなければテストデータを作らずエラーにする", async () => {
    prismaMock.household.findFirst.mockResolvedValue(null);
    await expect(getPortfolio()).rejects.toThrow("HOUSEHOLD_NOT_FOUND");
    // 復活バグの再発防止。顧客・年度・明細を勝手に作らないこと。
    expect(prismaMock.snapshot.findMany).not.toHaveBeenCalled();
  });

  it("指定した顧客が見つからなければエラーにする", async () => {
    prismaMock.household.findUnique.mockResolvedValue(null);
    await expect(getPortfolio(999)).rejects.toThrow("HOUSEHOLD_NOT_FOUND");
    expect(prismaMock.household.findUnique).toHaveBeenCalledWith({ where: { id: 999 }, ...staffInclude });
    expect(prismaMock.household.findFirst).not.toHaveBeenCalled();
  });

  it("顧客IDの指定がなければ先頭の顧客を使う", async () => {
    prismaMock.household.findFirst.mockResolvedValue(household);
    const portfolio = await getPortfolio();
    expect(prismaMock.household.findFirst).toHaveBeenCalledWith({ orderBy: { id: "asc" }, ...staffInclude });
    expect(portfolio.household.id).toBe(7);
  });

  it("Decimal と日付を JSON で扱える形に変換する", async () => {
    prismaMock.household.findUnique.mockResolvedValue(household);
    const portfolio = await getPortfolio(7);

    expect(portfolio.household).toEqual({
      id: 7,
      clientCode: "PB-000007",
      name: "山田 太郎",
      nameKana: "ヤマダ タロウ",
      birthDate: "1970-05-10",
      staffId: 3,
      assignedStaff: "佐藤",
      currency: "JPY",
    });
    // 税金・費用は年度（snapshots）が持つので、planning は家族構成だけ。
    expect(portfolio.planning).toEqual({
      hasSpouse: true,
      heirRank: 1,
      heirCount: 3,
    });
    expect(portfolio.familyMembers).toEqual([]);

    const [first] = portfolio.snapshots;
    expect(first.asOfDate).toBe("2025-12-31");
    expect(first.estimatedInheritanceTax).toBe(12000000);
    expect(first.successionCosts).toBe(3000000);
    expect(first.inheritanceTaxUpdatedAt).toBe("2026-04-01T00:00:00.000Z");
    expect(first.positions[0].valueJpy).toBe(27000000);
    expect(first.positions[0].ownershipShare).toBe(0.5);
    // 未入力の Decimal 列は null のまま返す（0 に潰さない）。
    expect(first.positions[0].valuationQuantity).toBeNull();
    expect(first.positions[0].fixedAssetTaxValue).toBeNull();
    expect(first.positions[0].createdAt).toBe("2026-01-10T00:00:00.000Z");
  });

  it("親族関係の明細があれば家族構成は明細から導出し、household の簡易入力値は使わない", async () => {
    // household は hasSpouse:true / heirRank:1 / heirCount:3 だが、明細は配偶者＋子1人。
    prismaMock.household.findUnique.mockResolvedValue(household);
    const member = (relationship: string, sortOrder: number) => ({
      id: sortOrder + 1,
      name: relationship,
      nameKana: "",
      relationship,
      acquisitionReason: "INHERITANCE",
      civilShareNumerator: null,
      civilShareDenominator: null,
      taxShareNumerator: null,
      taxShareDenominator: null,
      specialTaxAddition: false,
      disabilityCategory: "NONE",
      birthDate: null,
      note: "",
      sortOrder,
    });
    prismaMock.familyMember.findMany.mockResolvedValue([member("SPOUSE", 0), member("CHILD", 1)]);

    const portfolio = await getPortfolio(7);
    expect(portfolio.planning.hasSpouse).toBe(true);
    expect(portfolio.planning.heirRank).toBe("rank1");
    expect(portfolio.planning.heirCount).toBe(1);
  });

  it("年度は現在→年度降順で取得する", async () => {
    prismaMock.household.findUnique.mockResolvedValue(household);
    await getPortfolio(7);
    expect(prismaMock.snapshot.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { householdId: 7 },
      orderBy: [{ isCurrent: "desc" }, { fiscalYear: "desc" }],
    }));
  });
});
