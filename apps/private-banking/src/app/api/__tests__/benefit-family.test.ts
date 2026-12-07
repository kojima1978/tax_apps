import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  household: { findUnique: vi.fn(), update: vi.fn() },
  familyMember: { findMany: vi.fn(), update: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  position: { findMany: vi.fn(), update: vi.fn() },
  positionAllocation: { count: vi.fn() },
  snapshot: { findMany: vi.fn() },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/activity-log", () => ({ writeActivityLog: vi.fn() }));
import { PUT } from "../family-members/route";
import { bindBenefitRecipients } from "@/lib/save-benefit-recipients";

const member = { id: 11, name: "変更後", nameKana: "", relationship: "SPOUSE", acquisitionReason: "INHERITANCE", civilShareNumerator: null, civilShareDenominator: null, taxShareNumerator: null, taxShareDenominator: null, specialTaxAddition: false, disabilityCategory: "NONE", birthDate: null, note: "", sortOrder: 0 };
const request = (members: unknown[]) => new Request("http://localhost/api/family-members", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ householdId: 7, members }) });

beforeEach(() => {
  vi.clearAllMocks();
  db.household.findUnique.mockResolvedValue({ id: 7, name: "検証世帯", clientCode: "TEST" });
  db.familyMember.findMany.mockResolvedValue([{ id: 11, name: "変更前" }]);
  db.positionAllocation.count.mockResolvedValue(0);
  db.snapshot.findMany.mockResolvedValue([]);
  db.position.findMany.mockResolvedValue([{ id: 21, category: "INSURANCE", assetDetails: { beneficiary: "変更前", deathBenefit: 10000000 } }]);
  db.$transaction.mockImplementation((callback) => callback(db));
});

it("旧形式の受取人を改名前に既存IDへ移行し、DBには氏名を残さない", async () => {
  const response = await PUT(request([member]));
  expect(response.status).toBe(200);
  expect(db.position.update).toHaveBeenCalledWith({ where: { id: 21 }, data: { assetDetails: { deathBenefit: 10000000, benefitAllocations: [{ familyMemberId: 11, numerator: 1, denominator: 1 }] } } });
  expect(db.familyMember.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 11 }, data: expect.objectContaining({ name: "変更後" }) }));
});

it("過年度も含む受取人を削除しようとした場合は変更せず409を返す", async () => {
  db.position.findMany.mockResolvedValue([{ id: 21, category: "RETIREMENT_ALLOWANCE", assetDetails: { benefitAllocations: [{ familyMemberId: 11, numerator: 1, denominator: 1 }] } }]);
  const response = await PUT(request([]));
  expect(response.status).toBe(409);
  expect(db.familyMember.deleteMany).not.toHaveBeenCalled();
  expect(db.position.update).not.toHaveBeenCalled();
});

it("新規の受取指定はIDだけで保存でき、別世帯IDや氏名だけの指定は拒否する", async () => {
  const positions = [{ category: "INSURANCE", assetDetails: { benefitAllocations: [{ familyMemberId: 11, recipient: "", numerator: 1, denominator: 1 }] } }];
  expect(await bindBenefitRecipients(positions, 7)).toBeNull();
  expect(positions[0].assetDetails.benefitAllocations[0].recipient).toBe("変更前");
  expect(await bindBenefitRecipients([{ category: "INSURANCE", assetDetails: { benefitAllocations: [{ familyMemberId: 999, recipient: "変更前", numerator: 1, denominator: 1 }] } }], 7)).toContain("別の顧客");
  expect(await bindBenefitRecipients([{ category: "INSURANCE", assetDetails: { beneficiary: "変更前" } }], 7)).toContain("選び直し");
});

it("過年度の贈与記録が参照する親族の削除を拒否する", async () => {
  db.position.findMany.mockResolvedValue([]);
  db.snapshot.findMany.mockResolvedValue([{ giftAdjustments: { assets: [{ id: "00000000-0000-4000-8000-000000000001", name: "贈与預金", giftDate: "2025-01-01", familyMemberId: 11, regime: "CALENDAR", giftValueJpy: 100, additionJpy: 100, note: "" }], taxes: [] } }]);
  expect((await PUT(request([]))).status).toBe(409);
  expect(db.familyMember.deleteMany).not.toHaveBeenCalled();
});
