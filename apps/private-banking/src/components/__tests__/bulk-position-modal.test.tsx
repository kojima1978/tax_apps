// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulkPositionModal } from "@/components/bulk-position-modal";
import { positionInputSchema } from "@/lib/position-input";
import { bulkEntryTypes, DETAIL_PAGES, type DetailPage } from "@/lib/position-detail-pages";
import { categoryLabels, type BulkPositionPayload, type BulkPositionRowOrder, type Position, type Snapshot } from "@/lib/portfolio-view";

afterEach(cleanup);

const position = (overrides: Partial<Position>): Position => ({
  id: 1, side: "ASSET", category: "DEPOSIT", name: "", institution: "", currency: "JPY",
  originalAmount: 0, fxRate: 1, valueJpy: 0, liquidity: "HIGH", includedInNetWorth: true,
  valuationMethod: "", valuationFormula: "MANUAL", valuationQuantity: null, valuationUnitPrice: null,
  adjustmentRate: null, landArea: null, roadsideValue: null, fixedAssetTaxValue: null, valuationMultiplier: null,
  ownershipShare: null, ownershipNumerator: null, ownershipDenominator: null, assetDetails: null, note: "",
  ...overrides,
});

const snapshotOf = (positions: Position[]): Snapshot => ({
  id: 1, label: "現在", asOfDate: "2026-08-29", fiscalYear: 2026, isCurrent: true,
  estimatedInheritanceTax: 0, inheritanceTaxCalculation: null, otherTaxes: 0,
  successionCosts: 0, inheritanceTaxUpdatedAt: null,
  fxRates: {} as Snapshot["fxRates"], updatedAt: "2026-08-29T00:00:00.000Z", positions,
});

/** 親族関係タブの登録者。配偶者と長男が法定相続人、本人（被相続人）と兄は違う。 */
const people = ["本人", "配偶者", "長男", "兄"];
const heirs: ReadonlySet<string> = new Set(["配偶者", "長男"]);

it.each([
  ["securities", "有価証券", undefined],
  ["home-real-estate-land", "土地", "HOME_REAL_ESTATE"],
  ["home-real-estate-building", "建物", "HOME_REAL_ESTATE"],
])("選択中の科目 %s でまとめて入力を開く", (pageKey, tabLabel, propertyCategory) => {
  const initialPage = DETAIL_PAGES.find((page) => page.key === pageKey);
  expect(initialPage).toBeDefined();
  renderModal([position({ originalAmount: 1000 })], people, heirs, {}, initialPage);
  expect(screen.getByRole("tab", { selected: true }).getAttribute("aria-label")).toMatch(new RegExp(`^${tabLabel}・`));
  if (propertyCategory) expect(screen.getByLabelText("1行目 科目")).toHaveProperty("value", propertyCategory);
});

describe("一括入力の複数受取人", () => {
  it("退職金は勤務先を必須とし、制度名・契約名が空でも保存できる", async () => {
    const onSubmit = renderModal();
    selectEntryType("RETIREMENT_ALLOWANCE");
    typeIn(1, "解約手当金（円）", "1000000");
    save();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/勤務先を入力してください/)).toBeTruthy();
    typeIn(1, "勤務先", "テスト勤務先");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ category: "RETIREMENT_ALLOWANCE", institution: "テスト勤務先", name: "" });
  });
  it("現金・預金は名称を入力せず、自由入力した預金種類と残高で保存できる", async () => {
    const onSubmit = renderModal();
    selectEntryType("DEPOSIT");
    expect(screen.queryByLabelText("1行目 名称")).toBeNull();
    typeIn(1, "預金種類", "特別な定期預金");
    typeIn(1, "残高（円）", "1200000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ category: "DEPOSIT", name: "預金・現金", originalAmount: 1200000, assetDetails: { accountType: "特別な定期預金" } });
  });
  it.each(["USD", "EUR"])("%s建て保険の元金額・通貨・レートを保持して保存する", async (currency) => {
    const onSubmit = renderModal([], people, heirs, { USD: 150, EUR: 165 });
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "外貨生命");
    typeIn(1, "通貨", currency);
    typeIn(1, `解約返戻金（${currency}）`, "10000.50");
    typeIn(1, `死亡保険金（${currency}）`, "100000.25");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ currency, originalAmount: 10000.5, fxRate: currency === "USD" ? 150 : 165, assetDetails: { deathBenefit: 100000.25 } });
  });
  it("未登録のレートでは外貨保険を保存しない", () => {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "外貨生命");
    typeIn(1, "通貨", "USD");
    typeIn(1, "解約返戻金（USD）", "100");
    save();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/USDの円換算レートを為替レート設定に登録/)).toBeTruthy();
  });
  it("登録済み外貨保険を読み込み、円建てに置き換えない", async () => {
    const onSubmit = renderModal([position({ category: "INSURANCE", currency: "USD", name: "外貨生命", institution: "外貨生命", originalAmount: 100, fxRate: 150, valueJpy: 15000, assetDetails: { deathBenefit: 1000 } })], people, heirs, { USD: 150 });
    selectEntryType("INSURANCE");
    expect(cell(1, "通貨").value).toBe("USD");
    typeIn(1, "メモ", "変更");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ currency: "USD", originalAmount: 100, fxRate: 150 });
  });
  it("個人年金も通貨を選んで外貨建てで保存する", async () => {
    const onSubmit = renderModal([], people, heirs, { USD: 150 });
    selectEntryType("PERSONAL_ANNUITY");
    typeIn(1, "契約名", "外貨建て年金");
    typeIn(1, "通貨", "USD");
    typeIn(1, "評価額（USD）", "20000.5");
    expect(document.querySelector(".bulk-calculated-value strong")?.textContent).toContain("3,000,075");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ category: "PERSONAL_ANNUITY", currency: "USD", originalAmount: 20000.5, fxRate: 150 });
  });
  it("退職金も通貨を選び、解約手当金・死亡退職金を契約通貨で保存する", async () => {
    const onSubmit = renderModal([], people, heirs, { USD: 150 });
    selectEntryType("RETIREMENT_ALLOWANCE");
    typeIn(1, "勤務先", "外資系商事");
    typeIn(1, "通貨", "USD");
    typeIn(1, "解約手当金（USD）", "1000");
    typeIn(1, "死亡退職金（USD）", "20000.5");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ category: "RETIREMENT_ALLOWANCE", currency: "USD", originalAmount: 1000, fxRate: 150, assetDetails: { retirementAllowance: 20000.5 } });
  });
  it("登録済みの外貨建て個人年金を表に出し、円建てに置き換えない", async () => {
    const onSubmit = renderModal([position({ id: 21, category: "PERSONAL_ANNUITY", currency: "USD", name: "外貨建て年金", originalAmount: 100, fxRate: 150, valueJpy: 15000 })], people, heirs, { USD: 150 });
    expect(entryTab("PERSONAL_ANNUITY").getAttribute("aria-label")).toBe("個人年金・登録済み1件");
    selectEntryType("PERSONAL_ANNUITY");
    expect(cell(1, "通貨").value).toBe("USD");
    typeIn(1, "メモ", "変更");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ currency: "USD", originalAmount: 100, fxRate: 150 });
  });
  function prepare() {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "テスト生命");
    typeIn(1, "解約返戻金（円）", "0");
    typeIn(1, "死亡保険金（円）", "101");
    typeIn(1, "受取人", "配偶者");
    fireEvent.click(screen.getByRole("button", { name: "1行目の受取人設定" }));
    fireEvent.click(screen.getByRole("button", { name: "受取人を追加" }));
    fireEvent.change(screen.getByLabelText("1行目 受取人2"), { target: { value: "長男" } });
    return onSubmit;
  }

  it("行直下で均等配分し、端数を含む配分額と保存内容をそろえる", async () => {
    const onSubmit = prepare();
    expect(screen.getByLabelText("1行目 受取人1の配分額").textContent).toBe("51円");
    expect(screen.getByLabelText("1行目 受取人2の配分額").textContent).toBe("50円");
    fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(positionInputSchema.safeParse(savedPayloads(onSubmit)[0].data).success).toBe(true);
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({ beneficiary: "配偶者", benefitAllocations: [{ recipient: "配偶者", numerator: 1, denominator: 2 }, { recipient: "長男", numerator: 1, denominator: 2 }] });
  });

  it("閉じたり種類を切り替えたりしても下書きを保持する", () => {
    prepare();
    fireEvent.click(screen.getByRole("button", { name: "設定を閉じる" }));
    expect(screen.getByText("配偶者ほか1名")).toBeTruthy();
    selectEntryType("DEPOSIT");
    selectEntryType("INSURANCE");
    fireEvent.click(screen.getByRole("button", { name: "1行目の受取人設定" }));
    expect((screen.getByLabelText("1行目 受取人2") as HTMLSelectElement).value).toBe("長男");
  });

  it.each(["合計", "重複", "分母", "未選択"])("%sが不正な配分では保存しない", (kind) => {
    const onSubmit = prepare();
    const [label, value] = kind === "合計" ? ["1行目 受取人1の分子", "2"] : kind === "重複" ? ["1行目 受取人2", "配偶者"] : kind === "分母" ? ["1行目 受取人2の分母", "0"] : ["1行目 受取人2", ""];
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "設定を閉じる" }));
    fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("配分を確認してください")).toBeTruthy();
  });

  it("削除して1人に戻したら取り分を1/1へ戻す", async () => {
    const onSubmit = prepare();
    fireEvent.click(screen.getByRole("button", { name: "1行目 受取人2を削除" }));
    expect((screen.getByLabelText("1行目 受取人1の分子") as HTMLInputElement).readOnly).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({ benefitAllocations: [{ recipient: "配偶者", numerator: 1, denominator: 1 }] });
  });

  it("登録済みの複数受取人は他の欄だけを変更しても配分を失わない", async () => {
    const allocations = [{ recipient: "配偶者", numerator: 2, denominator: 3 }, { recipient: "長男", numerator: 1, denominator: 3 }];
    const onSubmit = renderModal([position({ id: 9, category: "INSURANCE", name: "生命", institution: "生命", originalAmount: 1000, assetDetails: { deathBenefit: 10000, benefitAllocations: allocations } })]);
    selectEntryType("INSURANCE");
    typeIn(1, "メモ", "更新");
    fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({ benefitAllocations: allocations });
  });
});

function renderModal(positions: Position[] = [], peopleNames: string[] = people, legalHeirNames: ReadonlySet<string> = heirs, fxRates: Snapshot["fxRates"] = {}, initialPage?: DetailPage) {
  const onSubmit = vi.fn<(payloads: BulkPositionPayload[], rowOrders: BulkPositionRowOrder[]) => Promise<boolean>>(async () => true);
  render(<BulkPositionModal snapshot={{ ...snapshotOf(positions), fxRates }} initialPage={initialPage} people={peopleNames} legalHeirNames={legalHeirNames} onClose={() => {}} onSubmit={onSubmit} saving={false} />);
  return onSubmit;
}

/** 保存時に渡された内容。BulkPositionPayload は Record<string, unknown> なので、読むときだけ形を付ける。 */
const savedPayloads = (onSubmit: ReturnType<typeof renderModal>) =>
  (onSubmit.mock.calls[0]?.[0] ?? []) as Array<{ id: number | null; data: Record<string, unknown> }>;

/** 種類の切替。タブのラベルは件数や状態が続くので、種類名＋区切りの「・」までの前方一致で選ぶ。 */
const entryTypeLabels: Record<string, string> = {
  DEPOSIT: "現金・預貯金", SECURITIES: "有価証券", INSURANCE: "生命保険", INSURANCE_RIGHTS: "生命保険契約に関する権利", PERSONAL_ANNUITY: "個人年金", RETIREMENT_ALLOWANCE: "退職金",
  LAND: "土地", BUILDING: "建物", PRIVATE_SHARES: "自社株", LOAN_RECEIVABLE: "貸付金",
};
// 「生命保険」は「生命保険契約に関する権利」の前方一致でもあるので、区切りまで含めて突き合わせる。
const entryTab = (value: string) => screen.getByRole("tab", { name: new RegExp(`^${entryTypeLabels[value]}・`) });
const selectEntryType = (value: string) => fireEvent.click(entryTab(value));
const cell = (rowIndex: number, label: string) => screen.getByLabelText(`${rowIndex}行目 ${label}`) as HTMLInputElement;
const typeIn = (rowIndex: number, label: string, value: string) => fireEvent.change(cell(rowIndex, label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "確定して閉じる" }));

it("並び順だけを確定し、登録済み行の入力内容を更新しない", async () => {
  const onSubmit = renderModal([position({ id: 7, institution: "銀行A" }), position({ id: 8, institution: "銀行B" })]);
  const handle = screen.getByRole("button", { name: "2行目の並び替え" });
  expect(handle.closest("th")?.textContent).toBe("2");
  expect(screen.queryByRole("button", { name: /行目を(上|下)へ移動/ })).toBeNull();
  fireEvent.keyDown(handle, { key: " " });
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  expect(cell(1, "金融機関").closest(".is-drop-before")).toBeTruthy();
  fireEvent.keyDown(handle, { key: " " });
  expect(cell(1, "金融機関").value).toBe("銀行B");
  expect(cell(2, "金融機関").value).toBe("銀行A");
  expect(cell(1, "金融機関").closest(".is-moved-row")).toBeTruthy();
  expect(cell(2, "金融機関").closest(".is-moved-row")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("2行目を1行目に移動しました");
  expect(screen.getByRole("button", { name: "3行目の並び替え" })).toHaveProperty("disabled", true);
  save();
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith([], [{ previousIds: [7, 8], rows: [{ id: 8 }, { id: 7 }] }]));
});

it("新規行を登録済み行より上へ移して確定できる", async () => {
  const onSubmit = renderModal([position({ id: 7, institution: "銀行A" })]);
  typeIn(2, "金融機関", "銀行B");
  typeIn(2, "残高（円）", "10000");
  const handle = screen.getByRole("button", { name: "2行目の並び替え" });
  fireEvent.keyDown(handle, { key: " " });
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  fireEvent.keyDown(handle, { key: " " });
  save();
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
    [expect.objectContaining({ id: null })],
    [{ previousIds: [7], rows: [{ newIndex: 0 }, { id: 7 }] }],
  ));
});

it.each([
  ["personal-annuity", "契約名", "評価額（円）", "証券・契約番号", "ABC123", "policyNumber"],
  ["business-assets", "名称", "直接入力額（円）", "事業名", "テスト事業", "businessName"],
  ["collectibles", "資産名", "直接入力額（円）", "資産種類", "ART", "otherAssetType"],
  ["loan-home", "名称", "借入残高（円）", "返済期限", "2032-05-01", "repaymentDueDate"],
  ["lease-obligation", "名称", "残高（円）", "契約終了日", "2032-05-01", "contractEndDate"],
  ["accounts-payable", "名称", "残高（円）", "支払期限", "2032-05-01", "paymentDueDate"],
  ["funeral-expenses", "名称", "残高（円）", "支払期限", "2032-05-01", "paymentDueDate"],
  ["deposits-received", "名称", "残高（円）", "対象物件", "テスト物件", "relatedProperty"],
  ["guarantee", "名称", "保証金額（円）", "主債務者", "テスト債務者", "principalDebtor"],
])("%s をまとめて登録できる", async (key, name, amount, field, value, detailKey) => {
  const page = DETAIL_PAGES.find((candidate) => candidate.key === key)!;
  const onSubmit = renderModal([], people, heirs, {}, page);
  expect(screen.getByRole("tab", { selected: true }).getAttribute("aria-label")).toContain(categoryLabels[page.category]);
  if (key === "business-assets" || key === "collectibles") typeIn(1, "方式", "MANUAL");
  typeIn(1, name, "テスト明細");
  typeIn(1, amount, "120000");
  typeIn(1, field, value);
  save();
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  const { data } = savedPayloads(onSubmit)[0];
  expect(positionInputSchema.safeParse(data).success).toBe(true);
  expect(data).toMatchObject({ category: page.category, side: page.section === "ASSET" ? "ASSET" : "LIABILITY", originalAmount: 120000, assetDetails: { [detailKey]: value } });
});

describe("BulkPositionModal（種類タブ）", () => {
  it("タブを明細一覧と同じ中分類順に並べ、登録済み件数を出す", () => {
    renderModal([position({ id: 5, category: "INSURANCE", name: "○○生命", institution: "○○生命", originalAmount: 1_000_000, valueJpy: 1_000_000 })]);
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
      "現金・預貯金・登録済み0件", "有価証券・登録済み0件", "生命保険・登録済み1件", "生命保険契約に関する権利・登録済み0件", "個人年金・登録済み0件", "退職金・登録済み0件",
      "土地・登録済み0件", "建物・登録済み0件", "自社株・登録済み0件", "事業用資産・登録済み0件", "貸付金・登録済み0件",
      "その他資産・登録済み0件", "住宅ローン・登録済み0件", "不動産投資ローン・登録済み0件", "証券担保ローン・登録済み0件",
      "事業用借入・登録済み0件", "その他借入金・登録済み0件", "リース債務・登録済み0件", "未払金・登録済み0件",
      "葬儀関連費用・登録済み0件", "預り敷金・保証金・登録済み0件", "個人保証・登録済み0件",
    ]);
    // 登録済みのある種類を最初に開く。
    expect(entryTab("INSURANCE").getAttribute("aria-selected")).toBe("true");
  });

  it("表示していない種類に未保存の入力があると、その種類のタブに印を付ける", () => {
    renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "◇◇生命");
    selectEntryType("LOAN_RECEIVABLE");
    expect(entryTab("INSURANCE").getAttribute("aria-label")).toBe("生命保険・登録済み0件・未保存の編集1件");
  });

  it("←→ で隣の種類へ移動する", () => {
    renderModal();
    selectEntryType("SECURITIES");
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(entryTab("INSURANCE").getAttribute("aria-selected")).toBe("true");
  });
});

describe("BulkPositionModal（生命保険・退職金・貸付金）", () => {
  it("生命保険では保険向けの列だけを出し、算式や不動産の列は出さない", () => {
    renderModal();
    selectEntryType("INSURANCE");
    for (const label of ["保険会社", "証券番号", "被保険者", "解約返戻金（円）", "死亡保険金（円）", "受取人"]) {
      expect(screen.getByLabelText(`1行目 ${label}`)).toBeTruthy();
    }
    expect(screen.queryByLabelText("1行目 方式")).toBeNull();
    expect(screen.queryByLabelText("1行目 所在・地番の原文")).toBeNull();
  });

  it("退職金・貸付金は科目ごとに列と必須項目が変わる", () => {
    renderModal();
    selectEntryType("RETIREMENT_ALLOWANCE");
    expect(screen.getByLabelText("1行目 制度名・契約名")).toBeTruthy();
    expect(screen.getByLabelText("1行目 死亡退職金（円）")).toBeTruthy();
    selectEntryType("LOAN_RECEIVABLE");
    expect(screen.getByLabelText("1行目 貸付先")).toBeTruthy();
    expect(screen.getByLabelText("1行目 返済期限")).toHaveProperty("type", "date");
    expect(screen.getByLabelText("1行目 利率（年％）")).toBeTruthy();
    expect(screen.getByLabelText("1行目 担保")).toBeTruthy();
    expect(screen.getByLabelText("1行目 貸付金残高（円）")).toBeTruthy();
    // 貸付金は死亡給付金の概念が無いので受取人欄も出さない。
    expect(screen.queryByLabelText("1行目 受取人")).toBeNull();
  });

  it("登録済みの生命保険を行として読み込み、保険会社名と解約返戻金を表示する", () => {
    renderModal([position({
      id: 5, category: "INSURANCE", name: "○○生命", institution: "○○生命", originalAmount: 3_000_000, valueJpy: 3_000_000,
      assetDetails: { policyNumber: "P-1", insuredPerson: "本人", beneficiary: "配偶者", deathBenefit: 20_000_000 },
    })]);
    selectEntryType("INSURANCE");
    expect(cell(1, "保険会社").value).toBe("○○生命");
    expect(cell(1, "証券番号").value).toBe("P-1");
    expect(cell(1, "死亡保険金（円）").value).toBe("20,000,000");
    expect(screen.getAllByText("登録済").length).toBe(1);
  });

  it("複数受取人の保険を読み込み、要約から配分を展開できる", () => {
    renderModal([position({
      id: 6, category: "INSURANCE", name: "△△生命", institution: "△△生命", originalAmount: 1_000_000, valueJpy: 1_000_000,
      assetDetails: { deathBenefit: 10_000_000, benefitAllocations: [{ recipient: "長男", numerator: 1, denominator: 2 }, { recipient: "配偶者", numerator: 1, denominator: 2 }] },
    })]);
    selectEntryType("INSURANCE");
    expect(screen.getByText("登録済")).toBeTruthy();
    expect(cell(1, "保険会社").value).toBe("△△生命");
    expect(screen.getByText("長男ほか1名")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1行目の受取人設定" }));
    expect(screen.getByLabelText("1行目 受取人1の分母").getAttribute("value")).toBe("2");
  });

  it("受取人が1人なら按分の配列があっても表に出し、直したら配列も書き換える", async () => {
    // 個別モーダルは受取人が1人でも必ず 1/1 の配列を書く。以前は1件でも配列があれば除いていたため、
    // 画面から登録した生命保険・退職金がすべて表から漏れていた。
    const onSubmit = renderModal([position({
      id: 6, category: "INSURANCE", name: "△△生命", institution: "△△生命", originalAmount: 1_000_000, valueJpy: 1_000_000,
      assetDetails: { beneficiary: "長男", deathBenefit: 10_000_000, benefitAllocations: [{ recipient: "長男", numerator: 1, denominator: 1 }] },
    })]);
    selectEntryType("INSURANCE");
    expect(cell(1, "受取人").value).toBe("長男");
    fireEvent.change(cell(1, "受取人"), { target: { value: "配偶者" } });
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({
      beneficiary: "配偶者", benefitAllocations: [{ recipient: "配偶者", numerator: 1, denominator: 1 }],
    });
  });

  it("必須が欠けている行はエラーを出し、保存しない", async () => {
    const onSubmit = renderModal();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "貸付先", "取引先A");
    save();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("入力エラー"));
    // 不足項目は「直接入力額」ではなく、画面に出ている列名で伝える。
    expect(screen.getByText("名称・貸付金残高（円）を入力してください。")).toBeTruthy();
    // どの種類でエラーが出たかはタブでも分かるようにする。
    expect(entryTab("LOAN_RECEIVABLE").getAttribute("aria-label")).toContain("入力エラー1件");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("生命保険を保存すると、保険会社名を名称にして assetDetails へ証券番号等を入れる", async () => {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "□□生命");
    typeIn(1, "証券番号", "P-9");
    typeIn(1, "被保険者", "本人");
    typeIn(1, "解約返戻金（円）", "4,000,000");
    typeIn(1, "死亡保険金（円）", "30,000,000");
    typeIn(1, "受取人", "配偶者");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)).toEqual([{
      id: null,
      data: expect.objectContaining({
        side: "ASSET", category: "INSURANCE", name: "□□生命", institution: "□□生命",
        currency: "JPY", originalAmount: 4_000_000, fxRate: 1, valuationFormula: "MANUAL",
        assetDetails: { policyNumber: "P-9", insuredPerson: "本人", beneficiary: "配偶者", deathBenefit: 30_000_000, benefitAllocations: [{ recipient: "配偶者", numerator: 1, denominator: 1 }] },
      }),
    }]);
  });

  it.each([0, 30_000_000])("解約返戻金0円・死亡保険金%s円の生命保険を保存できる", async (deathBenefit) => {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "テスト生命");
    typeIn(1, "解約返戻金（円）", "0");
    typeIn(1, "死亡保険金（円）", String(deathBenefit));
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0]?.data).toMatchObject({ originalAmount: 0, assetDetails: { deathBenefit } });
  });

  it("自社株は株価（単価）0円で保存できる", async () => {
    const onSubmit = renderModal();
    selectEntryType("PRIVATE_SHARES");
    typeIn(1, "会社名", "株式会社A");
    typeIn(1, "株数・口数", "1,000");
    typeIn(1, "単価（円）", "0");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0]?.data).toMatchObject({ category: "PRIVATE_SHARES", valuationUnitPrice: 0, originalAmount: 0 });
  });

  it("有価証券の単価0円は今までどおり止める", async () => {
    const onSubmit = renderModal();
    selectEntryType("SECURITIES");
    typeIn(1, "証券会社", "上場株式");
    typeIn(1, "株数・口数", "100");
    typeIn(1, "単価（円）", "0");
    save();
    await screen.findByText("必須の数値は0より大きい値で入力してください。");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("保存済みの保険金0円を再表示しても空欄にならない", () => {
    renderModal([position({ category: "INSURANCE", name: "テスト生命", institution: "テスト生命", assetDetails: { deathBenefit: 0 } })]);
    expect(cell(1, "死亡保険金（円）").value).toBe("0");
    expect(cell(1, "解約返戻金（円）").value).toBe("0");
  });

  it("生命保険の解約返戻金は0円を許可しても空欄は保存しない", async () => {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "テスト生命");
    typeIn(1, "死亡保険金（円）", "0");
    save();
    await screen.findByText("解約返戻金（円）を入力してください。");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("退職金は制度名を名称にし、死亡退職金を assetDetails へ入れる", async () => {
    const onSubmit = renderModal();
    selectEntryType("RETIREMENT_ALLOWANCE");
    typeIn(1, "制度名・契約名", "役員退職慰労金");
    typeIn(1, "勤務先", "株式会社A");
    typeIn(1, "解約手当金（円）", "2,000,000");
    typeIn(1, "死亡退職金（円）", "15,000,000");
    typeIn(1, "受取人", "配偶者");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0]?.data).toEqual(expect.objectContaining({
      category: "RETIREMENT_ALLOWANCE", name: "役員退職慰労金", institution: "株式会社A", originalAmount: 2_000_000,
      assetDetails: { retirementRecipient: "配偶者", retirementAllowance: 15_000_000, benefitAllocations: [{ recipient: "配偶者", numerator: 1, denominator: 1 }] },
    }));
  });

  it.each([
    ["配偶者", "法定相続人のため非課税枠の対象です"],
    ["兄", "法定相続人ではないため非課税枠の対象外です"],
  ])("受取人に%sを選ぶと、非課税枠の対象かどうかをその場で出す", (recipient, note) => {
    renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "受取人", recipient);
    expect(screen.getByText(note)).toBeTruthy();
  });

  it("受取人を選んでいない行には非課税枠の判定を出さない", () => {
    renderModal();
    selectEntryType("RETIREMENT_ALLOWANCE");
    expect(screen.queryByText(/非課税枠の対象/)).toBeNull();
  });

  it("選択肢に無い受取人が登録済みでも、選択肢に足して保存で消さない", async () => {
    const onSubmit = renderModal([position({
      id: 7, category: "INSURANCE", name: "◇◇生命", institution: "◇◇生命", originalAmount: 1_000_000, valueJpy: 1_000_000,
      assetDetails: { beneficiary: "旧姓の受取人", deathBenefit: 5_000_000 },
    })]);
    selectEntryType("INSURANCE");
    expect(cell(1, "受取人").value).toBe("旧姓の受取人");
    typeIn(1, "証券番号", "P-7");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0]?.data.assetDetails).toMatchObject({ beneficiary: "旧姓の受取人" });
  });

  it("貸付金は返済条件を保存し、残高をそのまま評価額にする", async () => {
    const onSubmit = renderModal();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "役員貸付金");
    typeIn(1, "貸付先", "株式会社A");
    typeIn(1, "返済期限", "2030-03-31");
    typeIn(1, "利率（年％）", "1.2345");
    typeIn(1, "担保", "東京都内の対象不動産");
    typeIn(1, "貸付金残高（円）", "8,000,000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0]?.data).toEqual(expect.objectContaining({
      category: "LOAN_RECEIVABLE", name: "役員貸付金", originalAmount: 8_000_000,
      institution: "株式会社A",
      assetDetails: { repaymentDueDate: "2030-03-31", interestRate: 1.2345, collateral: "東京都内の対象不動産" },
    }));
  });

  it("登録済み貸付金の返済条件を読み込み、空欄にすると項目を削除する", async () => {
    const onSubmit = renderModal([position({
      id: 15, category: "LOAN_RECEIVABLE", name: "役員貸付金", institution: "株式会社A", originalAmount: 8_000_000, valueJpy: 8_000_000,
      assetDetails: { repaymentDueDate: "2030-03-31", interestRate: 1.5, collateral: "対象不動産", businessName: "保持する情報" },
    })]);
    selectEntryType("LOAN_RECEIVABLE");
    expect(cell(1, "返済期限").value).toBe("2030-03-31");
    expect(cell(1, "利率（年％）").value).toBe("1.5");
    expect(cell(1, "担保").value).toBe("対象不動産");
    typeIn(1, "返済期限", "");
    typeIn(1, "利率（年％）", "");
    typeIn(1, "担保", "");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toEqual({ businessName: "保持する情報" });
  });

  it("貸付金の利率は0以上100以下に制限する", async () => {
    const onSubmit = renderModal();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "役員貸付金");
    typeIn(1, "貸付金残高（円）", "8,000,000");
    typeIn(1, "利率（年％）", "100.1");
    save();
    expect(await screen.findByText("利率は0以上100以下で入力してください。")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("建物は床面積を列として出し、assetDetails へ入れる", async () => {
    const onSubmit = renderModal();
    selectEntryType("BUILDING");
    typeIn(1, "用途", "自宅家屋");
    typeIn(1, "県", "東京都");
    typeIn(1, "市区町村", "港区");
    typeIn(1, "番地", "1-2-3");
    typeIn(1, "床面積（㎡）", "120.5");
    typeIn(1, "固定資産税評価額（円）", "8,000,000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({ propertyType: "BUILDING", floorArea: 120.5 });
  });

  it("所在は市区町村・地番などの列で入れ、市区町村と地番があれば原文は空でも保存できる", async () => {
    const onSubmit = renderModal();
    selectEntryType("BUILDING");
    typeIn(1, "用途", "貸家");
    typeIn(1, "県", "東京都");
    typeIn(1, "市区町村", "港区");
    typeIn(1, "大字", "テスト一丁目");
    typeIn(1, "番地", "12-3");
    typeIn(1, "家屋番号", "12番3");
    typeIn(1, "固定資産税評価額（円）", "3,000,000");
    expect(cell(1, "市区町村").title).toBe("");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toMatchObject({ propertyType: "BUILDING", prefectureName: "東京都", municipalityName: "港区", townName: "テスト一丁目", lotNumber: "12-3", houseNumber: "12番3" });
    expect(savedPayloads(onSubmit)[0].data.assetDetails).not.toHaveProperty("aza");
  });

  it("所在を分けて保存していない明細は原文から分けた案を入れ、注意を出す", () => {
    renderModal([position({
      id: 11, category: "HOME_REAL_ESTATE", name: "自宅土地", valuationFormula: "LAND_ROADSIDE",
      landArea: 100, roadsideValue: 100_000, adjustmentRate: 1, ownershipNumerator: 1, ownershipDenominator: 1,
      originalAmount: 10_000_000, valueJpy: 10_000_000,
      assetDetails: { propertyType: "LAND", propertyAddress: "東京都港区テスト一丁目5番6", landCategory: "RESIDENTIAL" },
    })]);
    selectEntryType("LAND");
    expect(cell(1, "県").value).toBe("東京都");
    expect(cell(1, "市区町村").value).toBe("港区");
    expect(cell(1, "大字").value).toBe("テスト");
    expect(cell(1, "小字・丁目").value).toBe("一丁目");
    expect(cell(1, "番地").value).toBe("5番6");
    expect(screen.queryByLabelText("1行目 所在・地番の原文")).toBeNull();
    expect(screen.getByText(/所在地を原文から自動で分けた案の行が1件あります/)).toBeTruthy();
  });

  it("床面積が空欄の建物は、項目ごと持たせない", async () => {
    const onSubmit = renderModal();
    selectEntryType("BUILDING");
    typeIn(1, "用途", "倉庫");
    typeIn(1, "県", "東京都");
    typeIn(1, "市区町村", "港区");
    typeIn(1, "番地", "1-2-4");
    typeIn(1, "固定資産税評価額（円）", "3,000,000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit)[0].data.assetDetails).not.toHaveProperty("floorArea");
  });

  it("種類をまたいで入力した行をまとめて保存する", async () => {
    const onSubmit = renderModal();
    selectEntryType("INSURANCE");
    typeIn(1, "保険会社", "◇◇生命");
    typeIn(1, "解約返戻金（円）", "1,000,000");
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "貸付金");
    typeIn(1, "貸付金残高（円）", "500,000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(savedPayloads(onSubmit).map((payload) => payload.data.category)).toEqual(["INSURANCE", "LOAN_RECEIVABLE"]);
  });
});

describe("BulkPositionModal（表に列の無い項目）", () => {
  it("証券種類を残したまま保存し、新規行には個別モーダルと同じ既定値を入れる", async () => {
    const onSubmit = renderModal([position({
      id: 7, category: "SECURITIES", name: "○○投信", institution: "××証券", valuationFormula: "MANUAL",
      originalAmount: 5_000_000, valueJpy: 5_000_000, assetDetails: { securityType: "FUND", securityCode: "1234" },
    })]);
    selectEntryType("SECURITIES");
    typeIn(1, "直接入力額（円）", "6,000,000");
    typeIn(2, "証券会社", "△△株式");
    fireEvent.change(cell(2, "方式"), { target: { value: "MANUAL" } });
    typeIn(2, "直接入力額（円）", "1000000");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const [existing, added] = savedPayloads(onSubmit);
    expect(existing.data.assetDetails).toEqual({ securityType: "FUND", securityCode: "1234" });
    expect(added.data.assetDetails).toEqual({ securityType: "LISTED_STOCK" });
  });

  it("小規模宅地等の特例は残し、表にある地目だけを入れ替える", async () => {
    const onSubmit = renderModal([position({
      id: 8, category: "HOME_REAL_ESTATE", name: "自宅土地", valuationFormula: "LAND_ROADSIDE",
      landArea: 180, roadsideValue: 600_000, adjustmentRate: 1, ownershipNumerator: 1, ownershipDenominator: 1,
      originalAmount: 108_000_000, valueJpy: 108_000_000,
      assetDetails: { propertyType: "LAND", prefectureName: "東京都", municipalityName: "港区", townName: "テスト", lotNumber: "1番1", landCategory: "RESIDENTIAL", smallLotType: "SPECIFIC_RESIDENTIAL", propertyPlan: "KEEP", propertyPlanNote: "家族で保有", propertyPlanTiming: "相続後" },
    })]);
    selectEntryType("LAND");
    fireEvent.change(cell(1, "地目"), { target: { value: "MISCELLANEOUS" } });
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toEqual({
      propertyType: "LAND", prefectureName: "東京都", municipalityName: "港区", townName: "テスト", lotNumber: "1番1", landCategory: "MISCELLANEOUS", smallLotType: "SPECIFIC_RESIDENTIAL", propertyPlan: "KEEP", propertyPlanNote: "家族で保有", propertyPlanTiming: "相続後",
    });
  });

  it("床面積を空にしたら項目ごと消し、構造は残す", async () => {
    const onSubmit = renderModal([position({
      id: 9, category: "REAL_ESTATE", name: "貸家", valuationFormula: "BUILDING",
      fixedAssetTaxValue: 8_000_000, valuationMultiplier: 1.1, adjustmentRate: 1, ownershipNumerator: 1, ownershipDenominator: 1,
      originalAmount: 8_800_000, valueJpy: 8_800_000,
      assetDetails: { propertyType: "BUILDING", prefectureName: "東京都", municipalityName: "港区", townName: "テスト", lotNumber: "2番2", buildingType: "APARTMENT", floorArea: 120.5, buildingStructure: "RC" },
    })]);
    selectEntryType("BUILDING");
    typeIn(1, "床面積（㎡）", "");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(savedPayloads(onSubmit)[0].data.assetDetails).toEqual({
      propertyType: "BUILDING", prefectureName: "東京都", municipalityName: "港区", townName: "テスト", lotNumber: "2番2", buildingType: "APARTMENT", buildingStructure: "RC",
    });
  });

  it("外貨建て有価証券の通貨と原通貨額を保持する", async () => {
    const onSubmit = renderModal([position({
      id: 10, category: "SECURITIES", name: "US Treasury", currency: "USD", valuationFormula: "MANUAL",
      originalAmount: 100_000, fxRate: 150, valueJpy: 15_000_000,
    })], people, heirs, { USD: 150 });
    expect(entryTab("SECURITIES").getAttribute("aria-label")).toBe("有価証券・登録済み1件");
    typeIn(1, "メモ", "変更");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(savedPayloads(onSubmit)[0].data).toMatchObject({ currency: "USD", originalAmount: 100000, fxRate: 150 });
  });
});

describe("BulkPositionModal（保存の対象）", () => {
  const securities = () => position({
    id: 11, category: "SECURITIES", name: "○○株式", institution: "××証券", valuationFormula: "MANUAL",
    originalAmount: 5_000_000, valueJpy: 5_000_000, assetDetails: { securityType: "LISTED_STOCK" },
  });

  it("1行も直さずに保存したら、何も送らず理由を出す", async () => {
    const onSubmit = renderModal([securities()]);
    save();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("保存する変更がありません"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("直した行だけを送る", async () => {
    const onSubmit = renderModal([securities(), position({ ...securities(), id: 12, name: "△△株式" })]);
    selectEntryType("SECURITIES");
    typeIn(2, "証券会社", "△△株式（訂正）");
    save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(savedPayloads(onSubmit).map((payload) => payload.id)).toEqual([12]);
  });

  it("既定値しか入っていない行は数えず、どれか1つでも入れたら新規1件として数える", () => {
    renderModal();
    selectEntryType("BUILDING");
    const footer = () => screen.getByText(/^保存対象：/).textContent;
    expect(footer()).toBe(`保存対象：編集 0件・新規 0件（全${bulkEntryTypes.length}種類の合計）`);
    // 以前は名称・金融機関・所在地の3つしか見ておらず、固定資産税評価額だけを入れた行は
    // 「新規0件」と出るのに検証でエラーになっていた。
    typeIn(1, "固定資産税評価額（円）", "8,000,000");
    expect(footer()).toBe(`保存対象：編集 0件・新規 1件（全${bulkEntryTypes.length}種類の合計）`);
    expect(entryTab("BUILDING").getAttribute("aria-label")).toContain("未保存の編集1件");
  });

  it("メモだけを入れた行も捨てずにエラーで知らせる", async () => {
    const onSubmit = renderModal();
    selectEntryType("DEPOSIT");
    // 以前はこの行が保存の対象から外れ、何も言わずに消えていた。
    typeIn(1, "メモ", "あとで金額を確認");
    save();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("入力エラー"));
    expect(screen.getByText("残高を入力してください。")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("BulkPositionModal（モーダルの作法）", () => {
  function renderWithClose() {
    const onClose = vi.fn();
    const { container } = render(<BulkPositionModal snapshot={snapshotOf([])} people={people} legalHeirNames={heirs} onClose={onClose} onSubmit={async () => true} saving={false} />);
    return { onClose, pressEscape: () => fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" }) };
  }

  // 狭い画面では説明が10行ほどになり、表が下へ押し出されていた。開いた状態は覚えない。
  it("入力のしかたの説明は畳んだ状態で開く", () => {
    renderWithClose();
    const help = document.querySelector<HTMLDetailsElement>("details.bulk-help")!;
    expect(help.open).toBe(false);
    expect(help.querySelector("summary")!.textContent).toBe("入力のしかた（金額の単位・貼り付け・セルの移動）");
    expect(help.querySelector("p")!.textContent).toContain("Enterで次のセル");
  });

  it("開いたら、いま編集している種類のタブへフォーカスを移す", () => {
    renderWithClose();
    // 9種類ぶんの入力先があるので、先頭のセルではなく「どの種類か」へ移す。
    expect(document.activeElement).toBe(entryTab("SECURITIES"));
  });

  it("未保存の編集が無ければ Escape で閉じる", () => {
    const { onClose, pressEscape } = renderWithClose();
    pressEscape();
    expect(onClose).toHaveBeenCalled();
  });

  // 以前は Escape だけが止まり（理由の文を出すだけ）、×とキャンセルは入力ごと閉じていた。
  it.each([
    ["Escape", (pressEscape: () => void) => pressEscape()],
    ["×", () => fireEvent.click(screen.getByRole("button", { name: "閉じる" }))],
    ["キャンセル", () => fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))],
  ] as const)("未保存の編集があるときは %s で閉じず、破棄してよいか確かめる", (_name, close) => {
    const { onClose, pressEscape } = renderWithClose();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "役員貸付金");
    close(pressEscape);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("変更を保存せずに閉じますか？");
    // 確認が出たら、入力が残る側（編集に戻る）にフォーカスを置く。
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "編集に戻る" }));
  });

  it("確認で「編集に戻る」を選ぶと入力は残り、「変更を破棄して閉じる」で閉じる", () => {
    const { onClose, pressEscape } = renderWithClose();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "役員貸付金");
    pressEscape();
    fireEvent.click(screen.getByRole("button", { name: "編集に戻る" }));
    expect(screen.queryByText("変更を保存せずに閉じますか？")).toBeNull();
    expect(screen.getByDisplayValue("役員貸付金")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    pressEscape();
    fireEvent.click(screen.getByRole("button", { name: "変更を破棄して閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("確認が出ている間の Escape は「編集に戻る」（2回押しても閉じない）", () => {
    const { onClose, pressEscape } = renderWithClose();
    selectEntryType("LOAN_RECEIVABLE");
    typeIn(1, "名称", "役員貸付金");
    pressEscape();
    pressEscape();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("変更を保存せずに閉じますか？")).toBeNull();
  });
});

it("不動産は1件2行で、EnterとShift+Enterが上下の行をまたいで移動する", () => {
  renderModal();
  selectEntryType("LAND");
  const table = document.querySelector(".bulk-property-table")!;
  expect(table.querySelectorAll(".bulk-property-top-row").length).toBe(table.querySelectorAll(".bulk-property-bottom-row").length);
  expect(cell(1, "地目").closest("tr")?.classList.contains("bulk-property-bottom-row")).toBe(true);
  expect(cell(1, "面積（㎡）").closest("tr")?.classList.contains("bulk-property-bottom-row")).toBe(true);
  expect(cell(1, "方式").closest("tr")?.classList.contains("bulk-property-bottom-row")).toBe(true);
  cell(1, "番地").focus();
  fireEvent.keyDown(cell(1, "番地"), { key: "Enter" });
  expect(document.activeElement).toBe(cell(1, "地目"));
  fireEvent.keyDown(cell(1, "地目"), { key: "Enter", shiftKey: true });
  expect(document.activeElement).toBe(cell(1, "番地"));
});

it("登録済みの行の下に空の行を差し込み、最初の欄へ移る。入力すると途中の並びで保存する", () => {
  const onSubmit = renderModal([
    position({ id: 1, institution: "A銀行", originalAmount: 1000, valueJpy: 1000 }),
    position({ id: 2, institution: "B銀行", originalAmount: 2000, valueJpy: 2000 }),
  ]);
  fireEvent.click(screen.getByRole("button", { name: "1行目の下に空の行を追加" }));
  expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^2行目 /);
  expect(screen.getByLabelText("3行目 金融機関")).toHaveProperty("value", "B銀行");
  typeIn(2, "金融機関", "途中の銀行");
  typeIn(2, "残高（円）", "3000");
  save();
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(onSubmit.mock.calls[0])).toContain('"rows":[{"id":1},{"newIndex":0},{"id":2}]');
});
