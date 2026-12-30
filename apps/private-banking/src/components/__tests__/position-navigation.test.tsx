// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PositionListView } from "@/components/position-list-view";
import { PositionDetailsView } from "@/components/position-details-view";
import { DETAIL_PRINT_WIDTHS } from "@/lib/position-detail-pages";
import { PositionDetailsPrintView } from "@/components/position-details-print-view";
import { buildPositionTaxBurden } from "@/lib/position-tax-burden";
import { type Position, type Snapshot } from "@/lib/portfolio-view";
import { type FamilyMember } from "@/lib/family";
import { yenNumber, triangleYenNumber } from "@/lib/format";
import { DETAIL_PAGES } from "@/lib/position-detail-pages";

it.each(DETAIL_PAGES)("$label は名称クリックでは編集せず、行の修正ボタンから編集する", (page) => {
  navigation.path = `/customers/1/positions/${page.key}`;
  const target = position(81, { category: page.category, side: page.section === "ASSET" ? "ASSET" : "LIABILITY", includedInNetWorth: page.section !== "CONTINGENT", name: "変更対象", assetDetails: page.propertyType ? { propertyType: page.propertyType } : null });
  const onEdit = vi.fn();
  render(<PositionDetailsView snapshot={{ ...snapshot, positions: [target] }} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={onEdit} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
  const table = screen.getByRole("table", { name: `${page.label}の明細` });
  const name = within(table).queryByText("変更対象");
  if (name) fireEvent.click(name);
  expect(onEdit).not.toHaveBeenCalled();
  expect(within(table).getAllByRole("button")).toHaveLength(1);
  fireEvent.click(within(table).getByRole("button"));
  expect(onEdit).toHaveBeenCalledTimes(1);
  expect(onEdit).toHaveBeenCalledWith(target);
  expect(navigation.push).not.toHaveBeenCalled();
});

const navigation = vi.hoisted(() => ({ query: "", path: "/customers/1/position-list", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(navigation.query), usePathname: () => navigation.path, useRouter: () => ({ replace: navigation.replace, push: navigation.push }) }));
const position = (id: number, patch: Partial<Position>): Position => ({
  id, side: "ASSET", category: "DEPOSIT", name: "普通預金", institution: "銀行", currency: "JPY", originalAmount: 50_000_000, fxRate: 1, valueJpy: 50_000_000,
  liquidity: "", includedInNetWorth: true, valuationMethod: "残高", valuationFormula: "MANUAL", valuationQuantity: null, valuationUnitPrice: null, adjustmentRate: null, landArea: null, roadsideValue: null,
  fixedAssetTaxValue: null, valuationMultiplier: null, ownershipShare: null, ownershipNumerator: null, ownershipDenominator: null, assetDetails: null, note: "", ...patch,
});
const insurance = position(2, { category: "INSURANCE", name: "あおば生命", valueJpy: 5_000_000, originalAmount: 5_000_000, assetDetails: { deathBenefit: 50_000_000, beneficiary: "子", insuredPerson: "本人" } });
const guarantee = position(3, { side: "LIABILITY", category: "GUARANTEE", name: "保証", includedInNetWorth: false, valueJpy: 20_000_000 });
const snapshot = { id: 7, fiscalYear: 2026, isCurrent: false, positions: [position(1, {}), insurance, guarantee], estimatedInheritanceTax: 10_000_000, inheritanceTaxCalculation: null } as Snapshot;
const familyMembers = [
  { id: 10, name: "長女", nameKana: "", relationship: "CHILD", acquisitionReason: "INHERITANCE", civilShareNumerator: 1, civilShareDenominator: 2, taxShareNumerator: null, taxShareDenominator: null, specialTaxAddition: false, disabilityCategory: "NONE", birthDate: null, note: "", sortOrder: 0 },
  { id: 11, name: "長男", nameKana: "", relationship: "CHILD", acquisitionReason: "INHERITANCE", civilShareNumerator: 1, civilShareDenominator: 2, taxShareNumerator: null, taxShareDenominator: null, specialTaxAddition: false, disabilityCategory: "NONE", birthDate: null, note: "", sortOrder: 1 },
] as FamilyMember[];
beforeEach(() => { navigation.query = ""; navigation.path = "/customers/1/position-list"; navigation.replace.mockReset(); navigation.push.mockReset(); localStorage.clear(); });
afterEach(cleanup);

it.each(DETAIL_PAGES)("科目ページ $key のまとめて入力ボタン", (page) => {
  navigation.path = `/customers/1/positions/${page.key}`;
  const onBulkManage = vi.fn();
  render(<PositionDetailsView snapshot={snapshot} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={onBulkManage} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
  fireEvent.click(screen.getByRole("button", { name: "まとめて入力" }));
  expect(onBulkManage).toHaveBeenCalledWith(page);
});

describe("財産目録・分割案と詳細の連携", () => {
  describe.each([false, true])("小規模宅地の評価額の2段表示（編集=%s）", (editing) => {
    it.each([
      { type: "RESIDENTIAL", area: 330, amount: 20_000_000, calculated: true },
      { type: "RESIDENTIAL", area: 660, amount: 60_000_000, calculated: true },
      { type: "BUSINESS", area: 800, amount: 60_000_000, calculated: true },
      { type: "RENTAL", area: 400, amount: 75_000_000, calculated: true },
      { type: "RESIDENTIAL", area: 330, amount: null, calculated: false },
    ])("$type・面積$area・計算済み=$calculated", ({ type, area, amount, calculated }) => {
      const land = position(91, { category: "HOME_REAL_ESTATE", name: "対象土地", valueJpy: 100_000_000, landArea: area, assetDetails: { propertyType: "LAND", smallLotType: type } });
      const calculation = calculated ? { totalTaxBeforeDeductionsJpy: 0, source: { smallLotReductionJpy: 0 } } as Snapshot["inheritanceTaxCalculation"] : null;
      render(<PositionListView snapshot={{ ...snapshot, positions: [land], inheritanceTaxCalculation: calculation }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
      if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
      const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
      const pair = table.querySelector(".position-summary-benefit-amount") as HTMLElement;
      expect(pair.querySelector("strong")?.textContent).toBe(yenNumber.format(100_000_000));
      expect(pair.querySelector("small")?.textContent).toBe(`（${amount === null ? "未計算" : yenNumber.format(amount)}）※`);
      const printNotes = screen.getByRole("note", { name: "財産目録・分割案の注記" });
      expect(printNotes.textContent).toContain("明細ごとの特例適用後の概算額");
      expect(printNotes.textContent).toContain("共通の限度面積は反映していません");
    });
  });

  it.each([undefined, "NONE"])("小規模宅地を選択していない土地は評価額だけを表示する（区分=%s）", (smallLotType) => {
    const land = position(91, { category: "HOME_REAL_ESTATE", assetDetails: { propertyType: "LAND", smallLotType } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [land] }} taxBurden={() => null} saving={false} />);
    const table = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(table.querySelector(".position-summary-benefit-amount")).toBeNull();
    expect(screen.queryByText(/共通の限度面積は反映していません/)).toBeNull();
    expect(within(table).queryByText("小規模宅地等")).toBeNull();
  });

  it.each([
    { category: "COLLECTIBLES", caption: "その他資産", editing: false },
    { category: "COLLECTIBLES", caption: "その他資産", editing: true },
    { category: "LOAN_OTHER", caption: "その他借入金", editing: false },
    { category: "LOAN_OTHER", caption: "その他借入金", editing: true },
    { category: "GUARANTEE", caption: "個人保証", editing: false },
    { category: "GUARANTEE", caption: "個人保証", editing: true },
  ] as const)("$caption も上段に科目・名称を表示し、下段には名称を重複させない（編集=$editing）", ({ category, caption, editing }) => {
    const target = position(91, { category, side: category === "COLLECTIBLES" ? "ASSET" : "LIABILITY", includedInNetWorth: category !== "GUARANTEE", name: "表示確認用の名称", valuationUnitPrice: 500, assetDetails: { collateral: "担保物件", principalDebtor: "テスト主債務者", guaranteeExpiryDate: "2030-12-31" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [target] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText(caption)).toBeTruthy();
    expect(within(upper).getByText("表示確認用の名称")).toBeTruthy();
    expect(lower.textContent).not.toContain("表示確認用の名称");
    if (category === "COLLECTIBLES") expect(within(lower).getByText("単価：500 円")).toBeTruthy();
    if (category === "GUARANTEE") expect([...table.querySelectorAll(".position-summary-reference-lines > span")].map(node => node.textContent)).toEqual(["主債務者テスト主債務者", "保証期限2030-12-31"]);
  });

  it.each([false, true])("建物の住所と家屋番号を別々の行に表示する（編集=%s）", (editing) => {
    const building = position(91, { category: "HOME_REAL_ESTATE", assetDetails: { propertyType: "BUILDING", prefectureName: "東京都", municipalityName: "千代田区", townName: "ダミー町", aza: "4丁目", lotNumber: "103-1(架空)", houseNumber: "103番1" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [building] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    expect([...table.querySelectorAll(".position-summary-property-location > span")].map(node => node.textContent)).toEqual(["東京都千代田区ダミー町4丁目103-1(架空)", "家屋番号 103番1"]);
  });

  it.each([false, true])("建物の床面積が未入力でも未登録と表示する（編集=%s）", (editing) => {
    const building = position(91, { category: "HOME_REAL_ESTATE", name: "床面積未入力の建物", fixedAssetTaxValue: 1000000, assetDetails: { propertyType: "BUILDING" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [building] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    expect(within(table).getByText("床面積：未登録")).toBeTruthy();
    expect(within(table).getByText("固定資産税評価額：1,000,000 円")).toBeTruthy();
    expect(table.textContent).not.toContain("床面積：0㎡");
  });

  it.each([
    { category: "PRIVATE_SHARES", caption: "自社株", editing: false },
    { category: "PRIVATE_SHARES", caption: "自社株", editing: true },
    { category: "BUSINESS_ASSETS", caption: "事業用資産", editing: false },
    { category: "BUSINESS_ASSETS", caption: "事業用資産", editing: true },
  ] as const)("$caption は上段に科目と名称、下段に補足を表示する（編集=$editing）", ({ category, caption, editing }) => {
    const target = position(91, { category, name: "表示確認用の名称", valuationQuantity: 100, valuationUnitPrice: 23429.5, assetDetails: { businessName: "テスト事業" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [target] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText(caption)).toBeTruthy();
    expect(within(upper).getByText("表示確認用の名称")).toBeTruthy();
    expect(lower.textContent).not.toContain("表示確認用の名称");
    if (category === "BUSINESS_ASSETS") expect(within(lower).getByText("事業名：テスト事業")).toBeTruthy();
    else {
      expect(lower.textContent).not.toContain("株数：");
      expect(within(table).getByText("100株×23,429.5円")).toBeTruthy();
    }
  });

  it.each([
    { category: "DEPOSIT", caption: "預金・現金", supplement: "預金種類：普通預金", editing: false },
    { category: "DEPOSIT", caption: "預金・現金", supplement: "預金種類：普通預金", editing: true },
    { category: "SECURITIES", caption: "有価証券", supplement: "証券種類：上場株式", editing: false },
    { category: "SECURITIES", caption: "有価証券", supplement: "証券種類：上場株式", editing: true },
  ] as const)("$caption は上段に科目と名称、下段に補足を表示する（編集=$editing）", ({ category, caption, supplement, editing }) => {
    const target = position(91, { category, name: "表示確認用の名称", assetDetails: { accountType: "普通預金", securityType: "LISTED_STOCK", securityCode: "TEST-CODE" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [target] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText(caption)).toBeTruthy();
    expect(within(upper).getByText("表示確認用の名称")).toBeTruthy();
    expect(upper.textContent).not.toContain(supplement);
    expect(lower.textContent).not.toContain("表示確認用の名称");
    expect(within(lower).getByText(supplement)).toBeTruthy();
    expect(within(lower).queryByText("TEST-CODE")).toBeNull();
  });

  it.each([
    { category: "INSURANCE", caption: "生命保険", editing: false },
    { category: "INSURANCE", caption: "生命保険", editing: true },
    { category: "INSURANCE_RIGHTS", caption: "生命保険契約に関する権利", editing: false },
    { category: "INSURANCE_RIGHTS", caption: "生命保険契約に関する権利", editing: true },
  ] as const)("$caption の会社名は上段、保険種類と証券番号は下段に表示する（編集=$editing）", ({ category, caption, editing }) => {
    const policy = { ...insurance, category, name: "日本生命", assetDetails: { insuranceType: "WHOLE_LIFE", policyNumber: "TEST-123" } };
    render(<PositionListView snapshot={{ ...snapshot, positions: [policy] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText(caption)).toBeTruthy();
    expect(within(upper).getByText("日本生命")).toBeTruthy();
    expect(lower.textContent).not.toContain("日本生命");
    expect(within(lower).getByText("保険種類：終身保険")).toBeTruthy();
    expect(within(lower).getByText("証券番号：TEST-123")).toBeTruthy();
  });

  it("受取人でも検索でき、財産目録・分割案画面では明細の登録・修正へ進まない", () => {
    navigation.query = "snapshot=7&q=子&listSection=ASSET";
    render(<PositionListView snapshot={snapshot} taxBurden={() => null} saving={false} />);
    expect(document.querySelectorAll(".position-summary-group")).toHaveLength(1);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: "まとめて入力" })).toBeNull();
    expect(screen.queryByRole("button", { name: "明細を追加" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "詳細" })).toBeNull();
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    const moneyCell = within(list).getByRole("cell", { name: `死亡保険金 ${yenNumber.format(50_000_000)}` });
    expect(moneyCell.textContent).toBe(`${yenNumber.format(50_000_000)}（未計算）`);
    expect(within(list).getByText("解約返戻金")).toBeTruthy();
    expect(within(list).getByText(yenNumber.format(5_000_000))).toBeTruthy();
  });

  it("一覧で相続人ごとの評価額を均等割りし保存できる", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<PositionListView snapshot={{ ...snapshot, positions: [snapshot.positions[0]] }} taxBurden={() => null} familyMembers={familyMembers} onSaveAllocations={save} saving={false} />);
    fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const allocationTable = screen.getByRole("table", { name: "財産目録・分割案入力" });
    expect(within(allocationTable).getAllByRole("columnheader").slice(0, 5).map((header) => header.textContent)).toEqual([
      "No.",
      "中分類",
      "科目・名称",
      "所在地・金融機関等",
      "評価額／相続税額",
    ]);
    const allocationNumberCell = within(allocationTable).getByRole("cell", { name: "一覧番号 1" }) as HTMLTableCellElement;
    expect(allocationNumberCell.textContent).toBe("1");
    expect(allocationNumberCell.rowSpan).toBe(2);
    const allocationMoneyCell = allocationTable.querySelector(".position-summary-sticky-money[rowspan='2']") as HTMLTableCellElement;
    expect(allocationMoneyCell.rowSpan).toBe(2);
    expect(allocationMoneyCell.querySelectorAll(".position-summary-money-lines > div")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "均等割り" }));
    expect((screen.getByRole("textbox", { name: "普通預金の長女取得額" }) as HTMLInputElement).value).toBe("25,000,000");
    expect((screen.getByRole("textbox", { name: "普通預金の長男取得額" }) as HTMLInputElement).value).toBe("25,000,000");
    fireEvent.click(screen.getByRole("button", { name: "割り振りを保存" }));
    expect(save).toHaveBeenCalledWith([{ positionId: 1, amounts: [{ familyMemberId: 10, amountJpy: 25_000_000 }, { familyMemberId: 11, amountJpy: 25_000_000 }] }]);
  });

  it("財産情報は読み取り専用で、相続人・未割当の列から割り振り編集を開く", async () => {
    render(<PositionListView snapshot={{ ...snapshot, positions: [snapshot.positions[0], insurance] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).queryByRole("link")).toBeNull();

    fireEvent.click(within(list).getByRole("button", { name: "普通預金の長女の取得・負担額を編集" }));
    const input = screen.getByRole("textbox", { name: "普通預金の長女取得額" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(screen.getByRole("button", { name: "編集を終了" })).toBeTruthy();
  });

  it("生命保険・退職金の受取人情報は読み取り専用で表示する", () => {
    render(<PositionListView snapshot={{ ...snapshot, positions: [insurance] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).queryByRole("button", { name: /あおば生命の長女の取得・負担額を編集/ })).toBeNull();
    expect(within(list).queryByRole("link")).toBeNull();
  });

  it("入力済みの割り振りを維持して残額すべてを指定相続人へ割り振る", () => {
    render(<PositionListView snapshot={{ ...snapshot, positions: [position(1, { valueJpy: 100, originalAmount: 100 })] }} taxBurden={() => 10} familyMembers={familyMembers} saving={false} />);
    fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const daughter = screen.getByRole("textbox", { name: "普通預金の長女取得額" }) as HTMLInputElement;
    const son = screen.getByRole("textbox", { name: "普通預金の長男取得額" }) as HTMLInputElement;
    fireEvent.change(daughter, { target: { value: "30" } });
    fireEvent.change(son, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "普通預金の残額すべてを長男へ割り振る" }));
    expect(daughter.value).toBe("30");
    expect(son.value).toBe("70");
    expect(screen.queryByText(/税負担目安/)).toBeNull();
    expect(screen.queryByText("割当済み")).toBeNull();
    expect((screen.getByRole("button", { name: "普通預金の残額すべてを長男へ割り振る" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "普通預金の全額を長女へ割り振る" }));
    expect(daughter.value).toBe("100");
    expect(son.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "編集を終了" }));
    fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    expect((screen.getByRole("textbox", { name: "普通預金の長女取得額" }) as HTMLInputElement).value).toBe("100");
    expect((screen.getByRole("textbox", { name: "普通預金の長男取得額" }) as HTMLInputElement).value).toBe("");
  });

  it("通常一覧は1明細を2行で表示し、評価額・給付額・相続税額と相続人別の割り振りを一覧できる", () => {
    const allocated = position(1, { valueJpy: 100, originalAmount: 100, valuationMethod: "単価×数量×調整率", valuationFormula: "STOCK", valuationQuantity: 10, valuationUnitPrice: 5, adjustmentRate: 2, assetDetails: { accountType: "ORDINARY", branchName: "本店", accountSuffix: "1234" }, allocations: [
      { id: 1, familyMemberId: 10, familyMemberName: "長女", role: "ACQUIRER", numerator: 3, denominator: 5 },
      { id: 2, familyMemberId: 11, familyMemberName: "長男", role: "ACQUIRER", numerator: 2, denominator: 5 },
    ] });
    render(<PositionListView snapshot={{ ...snapshot, positions: [allocated] }} taxBurden={() => 12} familyMembers={familyMembers} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).getAllByRole("columnheader").slice(0, 5).map((header) => header.textContent)).toEqual([
      "No.",
      "中分類",
      "科目・名称",
      "所在地・金融機関等",
      "評価額／相続税額",
    ]);
    const numberCell = within(list).getByRole("cell", { name: "一覧番号 1" }) as HTMLTableCellElement;
    expect(numberCell.textContent).toBe("1");
    expect(numberCell.rowSpan).toBe(2);
    expect(within(list).getByRole("columnheader", { name: /評価額／相続税額/ })).toBeTruthy();
    expect(within(list).getByRole("columnheader", { name: /長女/ })).toBeTruthy();
    expect(within(list).getByRole("columnheader", { name: /長男/ })).toBeTruthy();
    const group = list.querySelector(".position-summary-group") as HTMLElement;
    expect(group.querySelectorAll("tr")).toHaveLength(2);
    expect([...list.querySelectorAll(".position-summary-action-column")].filter((cell) => !cell.closest(".position-summary-section-heading"))).toHaveLength(0);
    const secondaryLastCell = group.querySelector(".position-summary-secondary-row > :last-child") as HTMLElement;
    expect(secondaryLastCell.classList.contains("position-summary-unallocated")).toBe(true);
    expect(secondaryLastCell.classList.contains("position-summary-action-column")).toBe(false);
    const moneyCells = [...group.querySelectorAll(".position-summary-sticky-money")];
    expect(moneyCells).toHaveLength(2);
    expect(moneyCells.map((cell) => cell.textContent)).toEqual([yenNumber.format(100), yenNumber.format(12)]);
    expect(within(group).getByText(yenNumber.format(60))).toBeTruthy();
    expect(within(group).getByText(yenNumber.format(40))).toBeTruthy();
    const personTaxes = [...group.querySelectorAll(".position-summary-person-tax")].map((cell) => cell.textContent);
    expect(personTaxes).toEqual([yenNumber.format(7), yenNumber.format(5), "—"]);
    expect(within(group).queryByText("預金種類：普通預金")).toBeNull();
    expect(within(group).getByText("支店：本店")).toBeTruthy();
    expect(within(group).getByText("口座番号（末尾）")).toBeTruthy();
    expect(within(group).getByText("1234")).toBeTruthy();
    expect(within(group).queryByText("計算根拠")).toBeNull();
    expect(within(group).queryByText("評価方法")).toBeNull();
    expect(within(group).queryByText("口座番号（末尾）：1234")).toBeNull();
    expect(group.querySelectorAll(".position-summary-supplement span")).toHaveLength(2);
    expect(within(group).queryByText(/割り振り \d/)).toBeNull();
    expect(within(group).getByText(yenNumber.format(12))).toBeTruthy();
    expect(within(group).queryByText(/税負担目安/)).toBeNull();
    expect(within(group).queryByText("割当済み")).toBeNull();
    expect(screen.queryByText(/一覧では生命保険は死亡保険金、退職金は死亡退職金/)).toBeNull();
    expect(screen.queryByText(/非課税額控除後の課税対象額を使用します/)).toBeNull();
    expect(screen.getByText(/生命保険契約に関する権利は解約返戻金相当額で評価します/)).toBeTruthy();
  });

  it("明細名と同じ預金・証券種類と各科目のメモを省き、識別情報を残す", () => {
    const positions = [
      position(91, { name: "ダミー・当座預金", assetDetails: { accountType: "当座預金", branchName: "事業支店", accountSuffix: "1002" } }),
      ...([['LISTED_STOCK', '上場株式'], ['BOND', '債券'], ['FUND', '投資信託']] as const).map(([securityType, name], index) => position(92 + index, { category: "SECURITIES", name: `ダミー・${name}`, assetDetails: { securityType, securityCode: `TEST-${index}` }, valuationQuantity: 1000, valuationUnitPrice: 10 })),
      position(95, { category: "RETIREMENT_ALLOWANCE", name: "ダミー退職金制度" }),
      position(96, { name: "生活費口座", assetDetails: { accountType: "普通預金" } }),
      position(97, { category: "BUSINESS_ASSETS", name: "ダミー・機械設備", assetDetails: { businessAssetType: "EQUIPMENT", businessName: "製造事業" } }),
      position(98, { category: "SECURITIES", name: "外貨証券", currency: "USD", originalAmount: 1000, fxRate: 150, valueJpy: 150_000, valuationQuantity: 80, valuationUnitPrice: 12.5, assetDetails: { securityType: "LISTED_STOCK", securityCode: "HIDE-FX" } }),
    ].map(item => ({ ...item, note: "一覧には表示しない確認用メモ" }));
    render(<PositionListView snapshot={{ ...snapshot, positions }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).queryByText("預金種類：当座預金")).toBeNull();
    for (const kind of ["債券", "投資信託"]) expect(within(list).queryByText(`証券種類：${kind}`)).toBeNull();
    expect(within(list).getAllByText("証券種類：上場株式")).toHaveLength(1);
    expect(within(list).getByText("預金種類：普通預金")).toBeTruthy();
    expect(within(list).getByText("支店：事業支店")).toBeTruthy();
    expect(within(list).queryByText("資産種類：機械・設備")).toBeNull();
    expect(within(list).getByText("事業名：製造事業")).toBeTruthy();
    for (const code of ["TEST-0", "TEST-1", "TEST-2"]) expect(within(list).queryByText(code)).toBeNull();
    expect(within(list).getAllByText("1,000株×10円")).toHaveLength(3);
    expect(within(list).getByText("80株×12.5USD")).toBeTruthy();
    expect(within(list).queryByText("保有数量")).toBeNull();
    expect(within(list).queryByText("HIDE-FX")).toBeNull();
    expect(list.textContent).not.toContain("一覧には表示しない確認用メモ");
  });

  it("参考情報は計算根拠を避け、科目ごとの判断材料を重複なく優先する", () => {
    const termDeposit = position(4, { name: "定期預金", assetDetails: { maturityDate: "2027-03-31" } });
    const foreignDeposit = position(5, { name: "ドル預金", currency: "USD", originalAmount: 10_000, fxRate: 150, valueJpy: 1_500_000 });
    const insuranceRights = position(6, { category: "INSURANCE_RIGHTS", name: "契約者権利", valueJpy: 2_000_000, assetDetails: { insuranceType: "終身", policyNumber: "R-1", insuredPerson: "配偶者" } });
    const land = position(7, { category: "HOME_REAL_ESTATE", name: "自宅土地", ownershipNumerator: 1, ownershipDenominator: 2, ownershipShare: 0.5, assetDetails: { propertyType: "LAND", propertyAddress: "東京都", landCategory: "RESIDENTIAL", smallLotType: "RESIDENTIAL", propertyPlan: "KEEP", propertyPlanNote: "一覧に出さない長い方針メモ", propertyPlanTiming: "相続後" } });
    const privateShares = position(8, { category: "PRIVATE_SHARES", name: "自社株", valueJpy: 30_000_000, valuationQuantity: 300, valuationUnitPrice: 100_000, adjustmentRate: 1, assetDetails: { shareClass: "普通株式", totalIssuedShares: 1_000, valuationApproach: "類似業種比準方式" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [insurance, termDeposit, foreignDeposit, insuranceRights, land, privateShares] }} taxBurden={() => null} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).getByText("解約返戻金")).toBeTruthy();
    expect(within(list).getByText("満期日")).toBeTruthy();
    expect(within(list).getByText("2027-03-31")).toBeTruthy();
    expect(within(list).queryByText("外貨・換算")).toBeNull();
    expect(within(list).getByText("10,000 USD × 150円")).toBeTruthy();
    expect(within(list).getByText("被保険者")).toBeTruthy();
    expect(within(list).getByText("配偶者")).toBeTruthy();
    expect(within(list).getByText("小規模宅地等")).toBeTruthy();
    expect(within(list).getByText("特定居住用宅地")).toBeTruthy();
    expect(within(list).getByText("持分")).toBeTruthy();
    expect(within(list).getByText("1/2")).toBeTruthy();
    const landRow = within(list).getByText("特定居住用宅地").closest(".position-summary-group") as HTMLElement;
    expect([...landRow.querySelectorAll(".position-summary-reference-lines > span")].map(node => node.textContent)).toEqual(["小規模宅地等特定居住用宅地", "持分1/2"]);
    expect(within(list).queryByText("保有・承継")).toBeNull();
    expect(within(list).queryByText("一覧に出さない長い方針メモ")).toBeNull();
    expect(within(list).queryByText("保有比率")).toBeNull();
    expect(within(list).queryByText("株式種類：普通株式")).toBeNull();
    expect(within(list).queryByText("評価方式：類似業種比準方式")).toBeNull();
    expect(within(list).queryByText("調整率：1")).toBeNull();
    expect(within(list).queryByText("株数：300株")).toBeNull();
    expect(within(list).queryByText("単価")).toBeNull();
    expect(within(list).getByText("300株×100,000円")).toBeTruthy();
    expect(within(list).queryByText("被保険者：本人")).toBeNull();
    expect(within(list).getByText("受取人")).toBeTruthy();
    expect(within(list).queryByText("計算根拠")).toBeNull();
  });

  it("建物の下段に床面積と固定資産税評価額を表示し、構造・倍率・調整率は外す", () => {
    const building = position(90, { category: "HOME_REAL_ESTATE", name: "貸家（居宅）", ownershipNumerator: 1, ownershipDenominator: 2, ownershipShare: 0.5, fixedAssetTaxValue: 14868.92, valuationMultiplier: 1, adjustmentRate: 0.7, assetDetails: { propertyType: "BUILDING", buildingStructure: "木造", floorArea: 123.45 } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [building] }} taxBurden={() => null} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(list.textContent).not.toContain("構造");
    expect(list.textContent).not.toContain("木造");
    expect(within(list).getByText("固定資産税評価額：14,868.92 円")).toBeTruthy();
    expect(list.textContent).not.toContain("調整率");
    expect(list.textContent).not.toContain("倍率");
    expect(within(list).getByText("貸家（居宅）")).toBeTruthy();
    const upper = list.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = list.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText("貸家（居宅）")).toBeTruthy();
    expect(lower.textContent).not.toContain("貸家（居宅）");
    expect(within(list).getByText("床面積：123.45㎡")).toBeTruthy();
    expect(lower.querySelector(".position-summary-property-supplement")).toBeTruthy();
    expect(lower.querySelectorAll(".position-summary-supplement span")).toHaveLength(2);
    expect(within(list).getByText("持分")).toBeTruthy();
    expect(within(list).getByText("1/2")).toBeTruthy();
  });

  it.each([false, true])("退職金は上段に科目と勤務先、下段に制度契約名を表示する（編集=%s）", (editing) => {
    const retirement = position(91, { category: "RETIREMENT_ALLOWANCE", institution: "テスト勤務先", name: "テスト制度契約名", assetDetails: { retirementType: "CORPORATE" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [retirement] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText("退職金")).toBeTruthy();
    expect(within(upper).getByText("テスト勤務先")).toBeTruthy();
    expect(upper.textContent).not.toContain("テスト制度契約名");
    expect(within(lower).getByText("テスト制度契約名")).toBeTruthy();
    expect(lower.textContent).not.toContain("テスト勤務先");
    expect(lower.textContent).not.toContain("退職金制度");
  });

  it("任意の制度契約名が空でも退職金の勤務先を上段に表示し、名称未登録は出さない", () => {
    const retirement = position(91, { category: "RETIREMENT_ALLOWANCE", institution: "テスト勤務先", name: "" });
    render(<PositionListView snapshot={{ ...snapshot, positions: [retirement] }} taxBurden={() => null} saving={false} />);
    const table = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(table).getByText("テスト勤務先")).toBeTruthy();
    expect(table.textContent).not.toContain("名称未登録");
  });

  it.each([false, true])("土地の名称を科目の下に表示し下段には重複させない（編集=%s）", (editing) => {
    const land = position(90, { category: "HOME_REAL_ESTATE", name: "貸家（居宅）", landArea: 120, assetDetails: { propertyType: "LAND", landCategory: "宅地" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [land] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    if (editing) fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    const table = screen.getByRole("table", { name: editing ? "財産目録・分割案入力" : "財産目録・分割案" });
    const upper = table.querySelector(".position-summary-primary-row .position-summary-sticky-subject") as HTMLElement;
    const lower = table.querySelector(".position-summary-secondary-row .position-summary-sticky-subject") as HTMLElement;
    expect(within(upper).getByText("居宅・土地")).toBeTruthy();
    expect(within(upper).getByText("貸家（居宅）")).toBeTruthy();
    expect(lower.textContent).not.toContain("貸家（居宅）");
    expect(within(lower).getByText("土地面積：120㎡")).toBeTruthy();
    expect(within(lower).getByText("地目：宅地")).toBeTruthy();
    expect(lower.querySelector(".position-summary-property-supplement")).toBeTruthy();
  });

  it("貸付金・負債・保証の参考情報は返済や契約の判断材料を表示する", () => {
    const loan = position(9, { category: "LOAN_RECEIVABLE", name: "役員貸付金", assetDetails: { repaymentDueDate: "2030-03-31", interestRate: 1.5, collateral: "対象不動産" } });
    const lease = position(10, { side: "LIABILITY", category: "LEASE_OBLIGATION", name: "リース債務", assetDetails: { contractEndDate: "2029-12-31" } });
    const payable = position(11, { side: "LIABILITY", category: "ACCOUNTS_PAYABLE", name: "未払金", assetDetails: { paymentDueDate: "2027-01-31" } });
    const deposit = position(12, { side: "LIABILITY", category: "DEPOSITS_RECEIVED", name: "敷金預り金", assetDetails: { relatedProperty: "本社ビル", returnTerms: "退去時返還" } });
    const guaranteed = position(13, { side: "LIABILITY", category: "GUARANTEE", name: "債務保証", includedInNetWorth: false, assetDetails: { principalDebtor: "株式会社A", guaranteeExpiryDate: "2031-03-31" } });
    render(<PositionListView snapshot={{ ...snapshot, positions: [loan, lease, payable, deposit, guaranteed] }} taxBurden={() => null} saving={false} />);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).getByText("返済期限")).toBeTruthy();
    expect(within(list).getByText("利率")).toBeTruthy();
    expect(within(list).getByText("2030-03-31")).toBeTruthy();
    expect(within(list).getByText("年1.5%")).toBeTruthy();
    expect(within(list).getByText("契約終了日")).toBeTruthy();
    expect(within(list).getByText("2029-12-31")).toBeTruthy();
    expect(within(list).getByText("支払期限")).toBeTruthy();
    expect(within(list).getByText("2027-01-31")).toBeTruthy();
    expect(within(list).getByText("対象物件")).toBeTruthy();
    expect(within(list).getByText("本社ビル")).toBeTruthy();
    expect(within(list).getByText("主債務者")).toBeTruthy();
    expect(within(list).getByText("保証期限")).toBeTruthy();
    const guaranteeRow = within(list).getByText("債務保証").closest(".position-summary-group") as HTMLElement;
    expect([...guaranteeRow.querySelectorAll(".position-summary-reference-lines > span")].map(node => node.textContent)).toEqual(["主債務者株式会社A", "保証期限2031-03-31"]);
    expect(within(list).queryByText("計算根拠")).toBeNull();
  });

  it("金額順は生命保険の解約返戻金ではなく死亡保険金で並べる", () => {
    navigation.query = "listSort=value-desc";
    const deposit = position(7, { name: "大口預金", valueJpy: 40_000_000, originalAmount: 40_000_000 });
    render(<PositionListView snapshot={{ ...snapshot, positions: [deposit, insurance] }} taxBurden={() => null} saving={false} />);
    const names = [...document.querySelectorAll(".position-summary-title strong")].map((node) => node.textContent);
    expect(names).toEqual(["あおば生命", "大口預金"]);
    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    expect(within(list).getAllByRole("cell", { name: /一覧番号/ }).map((cell) => cell.textContent)).toEqual(["1", "2"]);
  });

  it("一覧末尾で全明細の取得・負担合計と計算済み相続税額を相続人別に表示する", () => {
    const asset = position(1, { valueJpy: 100, originalAmount: 100, allocations: [
      { id: 1, familyMemberId: 10, familyMemberName: "長女", role: "ACQUIRER", numerator: 3, denominator: 5 },
      { id: 2, familyMemberId: 11, familyMemberName: "長男", role: "ACQUIRER", numerator: 2, denominator: 5 },
    ] });
    const liability = position(4, { side: "LIABILITY", category: "LOAN", name: "借入金", valueJpy: 20, originalAmount: 20, allocations: [
      { id: 3, familyMemberId: 10, familyMemberName: "長女", role: "DEBT_BEARER", numerator: 1, denominator: 2 },
      { id: 4, familyMemberId: 11, familyMemberName: "長男", role: "DEBT_BEARER", numerator: 1, denominator: 2 },
    ] });
    const calculation = {
      acquisitionAllocationMode: "ACTUAL",
      totalInheritanceTaxJpy: 12,
      heirs: [
        { id: "rank1-1", type: "child", finalTaxJpy: 7 },
        { id: "rank1-2", type: "child", finalTaxJpy: 5 },
      ],
    } as Snapshot["inheritanceTaxCalculation"];
    render(<PositionListView snapshot={{ ...snapshot, positions: [asset, liability], inheritanceTaxCalculation: calculation }} taxBurden={(p) => p.id === 1 ? 20 : -8} familyMembers={familyMembers} saving={false} />);

    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    const totals = list.querySelector(".position-summary-totals") as HTMLElement;
    const acquisitionRow = within(totals).getByRole("row", { name: /取得・負担合計/ });
    expect(acquisitionRow.textContent).toContain(yenNumber.format(80));
    expect(acquisitionRow.textContent).toContain(yenNumber.format(50));
    expect(acquisitionRow.textContent).toContain(yenNumber.format(30));
    const taxRow = within(totals).getByRole("row", { name: /相続税額/ });
    expect(taxRow.textContent).toContain("相続税額（加算・控除前・縦計）");
    expect(taxRow.textContent).toContain("表示明細の割り振り別合計");
    expect(within(taxRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      triangleYenNumber(12), triangleYenNumber(8), triangleYenNumber(4), triangleYenNumber(0),
    ]);
  });

  it("法定相続分による概算は一覧末尾の相続税額として表示しない", () => {
    const calculation = {
      acquisitionAllocationMode: "LEGAL",
      totalInheritanceTaxJpy: 12,
      heirs: [
        { id: "rank1-1", type: "child", finalTaxJpy: 7 },
        { id: "rank1-2", type: "child", finalTaxJpy: 5 },
      ],
    } as Snapshot["inheritanceTaxCalculation"];
    render(<PositionListView snapshot={{ ...snapshot, inheritanceTaxCalculation: calculation }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);

    const list = screen.getByRole("table", { name: "財産目録・分割案" });
    const totals = list.querySelector(".position-summary-totals") as HTMLElement;
    const taxRow = within(totals).getByRole("row", { name: /相続税額/ });
    expect(taxRow.textContent).toContain("相続税額（加算・控除前・縦計）");
    expect(taxRow.textContent).toContain("相続税の計算後に表示");
    expect(taxRow.textContent).not.toContain(yenNumber.format(12));
    expect(taxRow.textContent).not.toContain(yenNumber.format(7));
    expect(taxRow.textContent).not.toContain(yenNumber.format(5));
  });

  it("未割当税額も円単位で縦計し、負債の軽減額と端数を含め全体と一致する", () => {
    const asset = position(1, { valueJpy: 100, allocations: [
      { id: 1, familyMemberId: 10, familyMemberName: "長女", role: "ACQUIRER", numerator: 1, denominator: 3 },
    ] });
    const debt = position(4, { side: "LIABILITY", category: "LOAN", valueJpy: 20, allocations: [
      { id: 2, familyMemberId: 10, familyMemberName: "長女", role: "DEBT_BEARER", numerator: 1, denominator: 2 },
    ] });
    render(<PositionListView snapshot={{ ...snapshot, positions: [asset, debt] }} taxBurden={(p) => p.id === 1 ? 101 : -11} familyMembers={familyMembers} saving={false} />);
    const totals = document.querySelector(".position-summary-totals") as HTMLElement;
    const taxRow = within(totals).getByRole("row", { name: /相続税額/ });
    expect(within(taxRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      triangleYenNumber(90), triangleYenNumber(27), triangleYenNumber(0), triangleYenNumber(63),
    ]);
  });

  it("絞り込み中は表示明細だけを縦計し、未計算は0円と区別する", () => {
    navigation.query = "listCategory=DEPOSIT";
    render(<PositionListView snapshot={{ ...snapshot, positions: [position(1, {}), position(4, {}), insurance] }} taxBurden={(p) => p.id === 4 ? null : p.id === 1 ? 10 : 100} familyMembers={familyMembers} saving={false} />);
    const totals = document.querySelector(".position-summary-totals") as HTMLElement;
    const taxRow = within(totals).getByRole("row", { name: /相続税額/ });
    expect(taxRow.textContent).toContain("未計算の明細を除く");
    expect(within(taxRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      triangleYenNumber(10), triangleYenNumber(0), triangleYenNumber(0), triangleYenNumber(10),
    ]);
  });

  it("全明細を法定相続分で一括割り振りし、確認後に未保存状態へ反映する", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<PositionListView snapshot={{ ...snapshot, positions: [position(1, { valueJpy: 101, originalAmount: 101 })] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
    fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
    fireEvent.click(screen.getByRole("button", { name: "全明細を法定相続分で割り振る" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("全1件"));
    expect((screen.getByRole("textbox", { name: "普通預金の長女取得額" }) as HTMLInputElement).value).toBe("51");
    expect((screen.getByRole("textbox", { name: "普通預金の長男取得額" }) as HTMLInputElement).value).toBe("50");
    expect(screen.getByText("1件に法定相続分を適用しました。内容を確認して保存してください。")).toBeTruthy();
    confirm.mockRestore();
  });

  it("詳細は死亡保険金と現在価値を分け、個別入力を先に表示する", () => {
    navigation.path = "/customers/1/positions/insurance"; navigation.query = "snapshot=7&q=子&position=2";
    const add = vi.fn();
    render(<PositionDetailsView snapshot={snapshot} taxBurden={() => null} onAdd={add} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} spotlightId={2} />);
    const table = screen.getByRole("table", { name: "生命保険の明細" });
    expect(table.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(table.querySelector("tfoot th")?.textContent).toBe("小計");
    expect(within(table).getAllByRole("columnheader")[0].textContent).toBe("No.");
    expect(within(table).getByRole("checkbox", { name: /^No\.1 / }).closest("td")?.textContent).toBe("1");
    expect(within(table).queryByRole("columnheader", { name: "取得者" })).toBeNull();
    expect(within(table).getByRole("columnheader", { name: "受取人・取り分" })).toBeTruthy();
    expect(table.querySelector('tbody [data-column="死亡保険金"]')?.textContent).toContain("50,000,000");
    expect(table.querySelector('tbody [data-column="死亡保険金"]')?.textContent).not.toContain("￥");
    expect(table.querySelector('tbody [data-column="value"]')?.textContent).toContain("5,000,000");
    expect(table.querySelector('tbody [data-column="value"]')?.textContent).not.toContain("￥");
    expect(screen.queryByRole("link", { name: "財産目録・分割案へ" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "生命保険を追加" }));
    expect(add).toHaveBeenCalledWith("ASSET", "INSURANCE", undefined);
  });

  it("列の表示・幅を保存し、再表示でも復元する", () => {
    navigation.path = "/customers/1/positions/insurance";
    const props = { snapshot, taxBurden: () => null, onAdd: vi.fn(), onBulkManage: vi.fn(), onEdit: vi.fn(), onCopy: vi.fn(), onDelete: vi.fn(), onReorder: async () => true, saving: false };
    render(<PositionDetailsView {...props} />);
    const columnButton = screen.getByRole("button", { name: "表示する列" });
    const panel = screen.getByRole("table", { name: "生命保険の明細" }).closest(".category-table-panel");
    expect(panel?.firstElementChild?.contains(columnButton)).toBe(true);
    fireEvent.click(columnButton);
    expect(columnButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByRole("checkbox", { name: "取得者を表示" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "受取人・取り分を表示" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "計算根拠を表示" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "証券番号の列幅" }), { target: { value: "260" } });
    cleanup();
    render(<PositionDetailsView {...props} />);
    const table = screen.getByRole("table", { name: "生命保険の明細" });
    expect(within(table).getByRole("columnheader", { name: "計算根拠" })).toBeTruthy();
    expect((table.querySelector('col[data-column-width="number"]') as HTMLElement).style.width).toBe("64px");
    expect((table.querySelector('col[data-column-width="証券番号"]') as HTMLElement).getAttribute("style")).toContain("260px");
  });

  it("中分類タブを科目の上に置き、選択中の分類と科目を示す", () => {
    navigation.path = "/customers/1/positions/insurance";
    navigation.query = "snapshot=7&position=2";
    render(<PositionDetailsView snapshot={snapshot} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
    const tabs = screen.getByRole("navigation", { name: "中分類" });
    const subjectSelect = screen.getByRole("combobox", { name: "科目別ページ" });
    const subjectNav = screen.getByRole("navigation", { name: "金融資産・保険資産の科目" });
    expect(tabs.nextElementSibling).toBe(subjectSelect.closest("label"));
    expect(tabs.nextElementSibling?.nextElementSibling).toBe(subjectNav);
    expect(within(tabs).getByRole("link", { name: /金融資産・保険資産/, current: "location" })).toBeTruthy();
    expect(within(tabs).getByRole("link", { name: /^不動産/ }).getAttribute("href")).toBe("/customers/1/positions/home-real-estate-land?snapshot=7");
    expect(within(subjectNav).getByRole("link", { name: /^生命保険/, current: "page" })).toBeTruthy();
  });

  it("共通の税負担計算は死亡給付金を基準にし、B/S外の保証を除外する", () => {
    const tax = buildPositionTaxBurden({ ...snapshot, inheritanceTaxCalculation: { totalTaxBeforeDeductionsJpy: 11_000_000, insuranceNonTaxableAmountJpy: 0, retirementNonTaxableAmountJpy: 0 } as Snapshot["inheritanceTaxCalculation"] }, new Set());
    expect(tax(insurance)).toBe(5_500_000);
    expect(tax(snapshot.positions[0])).toBe(5_500_000);
    expect(tax(guarantee)).toBeNull();
  });

  it("印刷も科目別の表にし、入力画面で保存した列設定を反映する", async () => {
    localStorage.setItem("pb.position-columns.v1.insurance", JSON.stringify({ version: 1, order: ["name", "tax", "value"], visible: ["name", "tax", "value"], widths: { name: 150, tax: 140, value: 130 } }));
    render(<PositionDetailsPrintView snapshot={snapshot} taxBurden={() => 1_000_000} />);
    const table = await screen.findByRole("table", { name: "生命保険の明細" });
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["No.", "保険会社", "相続税負担額（円）", "解約返戻金（円）", "計算根拠"]);
    expect(within(table).getByRole("cell", { name: "詳細番号 1" }).textContent).toBe("1");
    expect(within(table).queryByRole("columnheader", { name: "取得者" })).toBeNull();
    expect(within(table).getByText("入力額 5,000,000円")).toBeTruthy();
    expect(within(table).queryByRole("columnheader", { name: "評価方法" })).toBeNull();
    expect(within(table).queryByRole("columnheader", { name: "並び順" })).toBeNull();
    expect(within(table).getByRole("columnheader", { name: "保険会社" }).classList.contains("text")).toBe(true);
    expect(within(table).getByRole("columnheader", { name: "相続税負担額（円）" }).classList.contains("number")).toBe(true);
    expect(within(table).getByText("入力額 5,000,000円").classList.contains("text")).toBe(true);
    // 幅を固定するのは No. と右端の金額・計算根拠だけ。ほかは中身の長さに合わせて配分し、1行に収める。
    expect([...table.querySelectorAll("col")].map((col) => col.style.width)).toEqual([DETAIL_PRINT_WIDTHS.number, "", "", DETAIL_PRINT_WIDTHS.amount, DETAIL_PRINT_WIDTHS.basis]);
  });

  it.each([false, true])("印刷の右端は全科目で金額・計算根拠の2列にし、同じ幅にする（保存した列順=%s）", (saved) => {
    if (saved) localStorage.setItem("pb.position-columns.v1.insurance", JSON.stringify({
      version: 5, order: ["name", "formula", "死亡保険金", "value", "tax", "メモ"], visible: ["name", "value", "死亡保険金", "tax", "メモ"],
    }));
    const { container } = render(<PositionDetailsPrintView snapshot={snapshot} taxBurden={() => null} />);
    const tables = container.querySelectorAll("table");
    expect(tables.length).toBeGreaterThan(1);
    for (const table of tables) {
      const cols = [...table.querySelectorAll("col")];
      expect(cols.at(-1)?.dataset.column).toBe("formula");
      expect(["value", "死亡保険金", "死亡退職金"]).toContain(cols.at(-2)?.dataset.column);
      expect(cols.slice(-2).map((col) => col.style.width)).toEqual([DETAIL_PRINT_WIDTHS.amount, DETAIL_PRINT_WIDTHS.basis]);
      const keys = cols.map((col) => col.dataset.column);
      for (const row of table.querySelectorAll("tr")) expect([...row.children].map((cell) => (cell as HTMLElement).dataset.column)).toEqual(keys);
    }
    if (saved) expect([...screen.getByRole("table", { name: "生命保険の明細" }).querySelectorAll("col")].map((col) => col.dataset.column)).toEqual(["number", "name", "tax", "メモ", "value", "死亡保険金", "formula"]);
  });

  it("印刷詳細に貸付・負債・保証の追加情報と長文を表示する", async () => {
    const rows = [
      position(20, { category: "LOAN_RECEIVABLE", name: "長期貸付金", assetDetails: { repaymentDueDate: "2035-12-31", interestRate: 1.2345, collateral: "東京都千代田区所在の土地建物および附属設備一式（第一順位抵当権設定済み）" } }),
      position(21, { side: "LIABILITY", category: "DEPOSITS_RECEIVED", name: "預り保証金", assetDetails: { relatedProperty: "本社ビル", returnTerms: "契約終了後、原状回復費用と未払賃料を控除した残額を返還する" } }),
      position(22, { side: "LIABILITY", category: "GUARANTEE", name: "債務保証", includedInNetWorth: false, assetDetails: { principalDebtor: "株式会社A", guaranteeExpiryDate: "2036-03-31" } }),
    ];
    render(<PositionDetailsPrintView snapshot={{ ...snapshot, positions: rows }} taxBurden={() => null} />);
    const loanTable = await screen.findByRole("table", { name: "貸付金の明細" });
    expect(within(loanTable).getByRole("columnheader", { name: "返済期限" })).toBeTruthy();
    expect(within(loanTable).getByRole("columnheader", { name: "利率（年％）" })).toBeTruthy();
    expect(within(loanTable).getByText("1.2345")).toBeTruthy();
    expect(within(loanTable).getByText(/第一順位抵当権設定済み/)).toBeTruthy();
    const depositTable = screen.getByRole("table", { name: "預り敷金・保証金の明細" });
    expect(within(depositTable).getByText(/原状回復費用と未払賃料/)).toBeTruthy();
    const guaranteeTable = screen.getByRole("table", { name: "個人保証の明細" });
    expect(within(guaranteeTable).getByText("株式会社A")).toBeTruthy();
    expect(within(guaranteeTable).getByText("2036-03-31")).toBeTruthy();
  });
});
it("一覧は区分ごとにまとめ、中分類を表示し、金額順でも区分を混ぜない", () => {
  navigation.query = "listSort=value-desc";
  const debt = position(20, { side: "LIABILITY", category: "FUNERAL_EXPENSES", name: "葬儀費用", valueJpy: 999_000_000 });
  render(<PositionListView snapshot={{ ...snapshot, positions: [guarantee, debt, position(1, {})] }} taxBurden={() => null} familyMembers={familyMembers} saving={false} />);
  const table = screen.getByRole("table", { name: "財産目録・分割案" });
  expect([...table.querySelectorAll(".position-summary-section-heading")].map((row) => row.textContent)).toEqual(["資産の部", "負債の部", "偶発債務（B/S外）"]);
  expect([...table.querySelectorAll(".position-summary-primary-row .position-summary-sticky-section")].map((row) => row.textContent)).toEqual(["金融資産保険資産", "債務・葬儀費用等", "個人保証"]);
  expect([...table.querySelectorAll("[aria-label^='一覧番号']")].map((cell) => cell.textContent)).toEqual(["1", "2", "3"]);
  fireEvent.click(screen.getByRole("button", { name: "割り振りを編集" }));
  const editor = screen.getByRole("table", { name: "財産目録・分割案入力" });
  expect([...editor.querySelectorAll(".position-summary-section-heading")].map((row) => row.textContent)).toEqual(["資産の部", "負債の部", "偶発債務（B/S外）"]);
});

it("生命保険は受取金と非課税控除後の課税対象を括弧付きで表示する", () => {
  const insured = { ...insurance, assetDetails: { deathBenefit: 50_000_000, benefitAllocations: [{ familyMemberId: 10, recipient: "長女", numerator: 1, denominator: 1 }] } };
  const calculation = { insuranceNonTaxableAmountJpy: 10_000_000, retirementNonTaxableAmountJpy: 0, totalTaxBeforeDeductionsJpy: 1_000_000 } as NonNullable<Snapshot["inheritanceTaxCalculation"]>;
  render(<PositionListView snapshot={{ ...snapshot, positions: [insured], inheritanceTaxCalculation: calculation }} taxBurden={() => 1_000_000} familyMembers={familyMembers} saving={false} />);
  const list = screen.getByRole("table", { name: "財産目録・分割案" });
  const amount = list.querySelector(".position-summary-benefit-amount")!;
  expect(amount.querySelector("strong")?.textContent).toBe(yenNumber.format(50_000_000));
  expect(amount.querySelector("small")?.textContent).toBe(`（${yenNumber.format(40_000_000)}）`);
  expect(list.querySelector(".position-summary-tax-amount")?.textContent).toBe(yenNumber.format(1_000_000));
});

it("科目ごとの小計と所属する中分類を画面・印刷に表示する", () => {
  navigation.path = "/customers/1/positions/deposit";
  const data = { ...snapshot, positions: [position(1, { valueJpy: 100 }), position(2, { valueJpy: 200 }), insurance] };
  const { unmount } = render(<PositionDetailsView snapshot={data} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
  const table = screen.getByRole("table", { name: "預金・現金の明細" });
  expect(table.querySelector("tfoot [data-column=value]")?.textContent).toBe("300");
  expect(screen.getByText(/中分類：金融資産・保険資産/)).toBeTruthy();
  unmount();
  const { container } = render(<PositionDetailsPrintView snapshot={data} taxBurden={() => null} />);
  expect(container.querySelector('table[data-category=DEPOSIT] tfoot [data-column=value]')?.textContent).toBe("300");
  expect(container.querySelector(".position-detail-print-section h3")?.textContent).toContain("金融資産・保険資産");
});


it("贈与の参考行は受贈者固定で編集不可とし、取得合計と参考税額の縦計に含める", () => {
  const deposit=position(1,{valueJpy:100,originalAmount:100});
  const gifts={assets:[{id:'00000000-0000-4000-8000-000000000001',name:'贈与',giftDate:'2025-01-01',familyMemberId:familyMembers[0].id,regime:'CALENDAR' as const,giftValueJpy:200,additionJpy:200,note:''}],taxes:[]};
  const current={...snapshot,positions:[deposit],giftAdjustments:gifts,estimatedInheritanceTax:90,inheritanceTaxCalculation:null};
  const burden=buildPositionTaxBurden(current,new Set(),familyMembers);
  render(<PositionListView snapshot={current} taxBurden={burden} familyMembers={familyMembers} saving={false}/>);
  const table=screen.getByRole('table',{name:'財産目録・分割案'});
  const gift=table.querySelector('.position-summary-gift-reference')!;
  expect(gift.textContent).not.toContain('分割対象外・受贈者固定');expect(gift.querySelector('button')).toBeNull();
  expect(gift.querySelector('.position-summary-primary-row .position-summary-sticky-subject')?.textContent).toBe('贈与課税の加算分');
  expect(gift.querySelector('.position-summary-secondary-row .position-summary-sticky-subject')?.textContent).toBe('2025年（R07年）');
  expect(gift.textContent).toContain('贈与税');expect(gift.textContent).toContain('未登録');expect(gift.textContent).not.toContain('贈与済み');
  expect(gift.querySelector('.position-summary-tax-amount')?.textContent).toBe(triangleYenNumber(60));
  expect(table.querySelector('.position-summary-total-amount')?.textContent).toBe(triangleYenNumber(300));
  expect(table.querySelectorAll('.position-summary-total-amount')[1].textContent).toBe(triangleYenNumber(200));
  expect(table.querySelector('.position-summary-total-tax')?.textContent).toBe(triangleYenNumber(90));
  const giftPerson=gift.querySelectorAll('.position-summary-person-tax')[0];expect(giftPerson.textContent).toBe(triangleYenNumber(60));
});

describe("行を選んで操作する", () => {
  const policies = [2, 3, 4].map((id) => position(id, { category: "INSURANCE", name: `保険${id}` }));
  const renderPolicies = (patch: Partial<Parameters<typeof PositionDetailsView>[0]> = {}) => {
    navigation.path = "/customers/1/positions/insurance";
    return render(<PositionDetailsView snapshot={{ ...snapshot, positions: policies }} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} {...patch} />);
  };
  const order = () => [...document.querySelectorAll('tbody tr[id^="position-"]')].map((row) => row.id);
  const bar = () => screen.getByRole("group", { name: "選んだ行の操作" });
  const selected = () => [...document.querySelectorAll("tr[data-selected]")].map((row) => row.id);
  const check = (name: string, init = {}) => fireEvent.click(screen.getByRole("checkbox", { name }), init);
  const button = (name: string) => within(bar()).getByRole("button", { name }) as HTMLButtonElement;
  const selectRow = (name: string) => fireEvent.click(screen.getByText(name, { selector: "td *" }));
  afterEach(() => { vi.restoreAllMocks(); });

  it("操作欄はいつも出し、選ぶまでは押せない。修正・コピー・削除は選んだ明細を渡し、解除と Escape で戻る", () => {
    const onEdit = vi.fn(); const onCopy = vi.fn(); const onDelete = vi.fn();
    renderPolicies({ onEdit, onCopy, onDelete });
    const names = ["上へ移動", "下へ移動", "修正", "コピーして下に追加", "削除"];
    expect(names.map((name) => button(name).disabled)).toEqual(names.map(() => true));
    selectRow("保険3");
    expect(names.map((name) => button(name).disabled)).toEqual(names.map(() => false));
    expect(screen.getByRole("checkbox", { name: "No.2 保険3を選ぶ" })).toHaveProperty("checked", true);
    expect(bar().textContent).toContain("No.2 保険3");
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.click(button("修正")); fireEvent.click(button("コピーして下に追加")); fireEvent.click(button("削除"));
    for (const handler of [onEdit, onCopy]) expect(handler).toHaveBeenCalledExactlyOnceWith(policies[1]);
    expect(onDelete).toHaveBeenCalledExactlyOnceWith([policies[1]]);
    fireEvent.click(button("選択を解除"));
    expect(selected()).toEqual([]);
    selectRow("保険2");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(selected()).toEqual([]);
    expect(bar().textContent).toContain("行を選ぶと操作できます");
  });

  it("チェックは足し引き、Shift は間の行も、見出しはすべての行を選ぶ。行を押すとその行だけになる", () => {
    renderPolicies();
    const all = screen.getByRole("checkbox", { name: "すべての行を選ぶ" }) as HTMLInputElement;
    check("No.1 保険2を選ぶ"); check("No.3 保険4を選ぶ");
    expect(selected()).toEqual(["position-2", "position-4"]);
    expect(all.indeterminate).toBe(true);
    check("No.1 保険2を選ぶ");
    expect(selected()).toEqual(["position-4"]);
    fireEvent.click(screen.getByText("保険3", { selector: "td *" }), { shiftKey: true });
    expect(selected()).toEqual(["position-2", "position-3", "position-4"]);
    expect([all.checked, all.indeterminate]).toEqual([true, false]);
    selectRow("保険3");
    expect(selected()).toEqual(["position-3"]);
    fireEvent.click(all);
    expect(selected()).toHaveLength(3);
    fireEvent.click(all);
    expect(selected()).toEqual([]);
  });

  it("複数を選ぶと、順番を保ってまとめて動き、まとめて削除できる。修正とコピーは押せない", async () => {
    const onDelete = vi.fn(); const onReorder = vi.fn(async () => true);
    renderPolicies({ onDelete, onReorder });
    check("No.2 保険3を選ぶ"); check("No.3 保険4を選ぶ");
    expect(bar().textContent).toContain("2件を選択中");
    expect([button("修正").disabled, button("コピーして下に追加").disabled, button("下へ移動").disabled]).toEqual([true, true, true]);
    fireEvent.click(button("上へ移動"));
    expect(order()).toEqual(["position-3", "position-4", "position-2"]);
    expect(screen.getByText("2件を移動しました")).toBeTruthy();
    await waitFor(() => expect(button("削除").disabled).toBe(false));
    expect(onReorder).toHaveBeenCalledExactlyOnceWith("ASSET", [3, 4, 2]);
    fireEvent.click(button("削除"));
    expect(onDelete.mock.calls[0][0].map((item: Position) => item.id)).toEqual([3, 4]);
  });

  it("文字をなぞって選択しているときは、選んだ行を変えない", () => {
    renderPolicies();
    selectRow("保険2");
    vi.spyOn(window, "getSelection").mockReturnValue({ isCollapsed: false } as Selection);
    selectRow("保険4");
    expect(bar().textContent).toContain("保険2");
  });

  it("行の修正ボタンは、選んでいる行を変えない", () => {
    const onEdit = vi.fn();
    renderPolicies({ onEdit });
    selectRow("保険2");
    fireEvent.click(screen.getByRole("button", { name: "保険4を修正" }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(policies[2]);
    expect(bar().textContent).toContain("保険2");
  });

  it("保存を待たずに行が動き、選択は動かした行に残る。端では反対向きのボタンへフォーカスが移る", async () => {
    const finish: Array<(ok: boolean) => void> = [];
    const onReorder = vi.fn(() => new Promise<boolean>((resolve) => finish.push(resolve)));
    renderPolicies({ onReorder });
    selectRow("保険2");
    expect(button("上へ移動").disabled).toBe(true);
    button("下へ移動").focus();
    fireEvent.click(button("下へ移動"));
    expect(order()).toEqual(["position-3", "position-2", "position-4"]);
    expect(document.activeElement).toBe(button("下へ移動"));
    expect(document.getElementById("position-2")!.hasAttribute("data-selected")).toBe(true);
    expect(screen.getByText("保険2を2番目へ移動しました")).toBeTruthy();
    // 保存中に続けて動かした分も捨てず、最後の並びを次に送る。
    fireEvent.click(button("下へ移動"));
    expect(order()).toEqual(["position-3", "position-4", "position-2"]);
    expect(document.activeElement).toBe(button("上へ移動"));
    expect(onReorder).toHaveBeenCalledTimes(1);
    finish[0](true);
    await waitFor(() => expect(onReorder).toHaveBeenCalledTimes(2));
    expect(onReorder).toHaveBeenLastCalledWith("ASSET", [3, 4, 2]);
    finish[1](true);
    await waitFor(() => expect(button("修正").disabled).toBe(false));
  });

  it("Alt＋↑↓ で、フォーカスのある行を動かせる", async () => {
    renderPolicies();
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "No.3 保険4を選ぶ" }), { key: "ArrowUp", altKey: true });
    expect(order()).toEqual(["position-2", "position-4", "position-3"]);
    expect(bar().textContent).toContain("No.2 保険4");
    await waitFor(() => expect(button("修正").disabled).toBe(false));
  });

  it("保存できなかったら登録済みの並びへ戻し、選択は残す", async () => {
    renderPolicies({ onReorder: async () => false });
    selectRow("保険2");
    fireEvent.click(button("下へ移動"));
    await waitFor(() => expect(order()).toEqual(["position-2", "position-3", "position-4"]));
    expect(bar().textContent).toContain("No.1 保険2");
    expect(screen.queryByText(/番目へ移動しました/)).toBeNull();
  });

  it("選んだ行が削除で消えたら、選んでいない状態に戻る", () => {
    const { rerender } = renderPolicies();
    selectRow("保険3");
    rerender(<PositionDetailsView snapshot={{ ...snapshot, positions: [policies[0], policies[2]] }} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
    expect(button("削除").disabled).toBe(true);
  });
});

it("固定する列は、どの科目でも同じ並び・同じ幅で、科目ごとの設定には影響されない", () => {
  for (const [key, category] of [["insurance", "INSURANCE"], ["cash-deposits", "DEPOSIT"], ["securities", "SECURITIES"]] as const) {
    localStorage.setItem(`pb.position-columns.v1.${key}`, JSON.stringify({ version: 5, order: ["value", "name"], visible: ["value", "name", "メモ"], widths: { name: 400, value: 300 } }));
    navigation.path = `/customers/1/positions/${key}`;
    render(<PositionDetailsView snapshot={{ ...snapshot, positions: [position(2, { category })] }} taxBurden={() => null} onAdd={vi.fn()} onBulkManage={vi.fn()} onEdit={vi.fn()} onCopy={vi.fn()} onDelete={vi.fn()} onReorder={async () => true} saving={false} />);
    const table = document.querySelector(".category-detail-table")!;
    const cols = [...table.querySelectorAll("col")];
    expect([cols[0], cols[1], ...cols.slice(-2)].map((col) => col.style.width)).toEqual(["64px", "160px", "160px", "64px"]);
    expect(cols.at(-2)!.getAttribute("data-column-width")).toBe("value");
    expect(table.querySelector("tbody td:nth-child(2)")!.className).toContain("fixed-name");
    expect(table.querySelector("tfoot td")!.className).toContain("fixed-name");
    cleanup();
  }
});
