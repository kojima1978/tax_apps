// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type FormEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PositionModal } from "@/components/position-modal";
import { municipalityHintFor } from "@/components/property-location-fields";
import { assetCategories, liabilityCategories, type Position, type PositionSection } from "@/lib/portfolio-view";

afterEach(cleanup);

it("退職金の入力は勤務先が先・必須、制度名・契約名が後・任意", () => {
  const { container } = render(<PositionModal position={null} defaultCategory="RETIREMENT_ALLOWANCE" people={[]} legalHeirNames={new Set()} fxRates={{}} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
  const employer = screen.getByRole("textbox", { name: "勤務先" }) as HTMLInputElement;
  const name = screen.getByRole("textbox", { name: "制度名・契約名" }) as HTMLInputElement;
  expect(employer.required).toBe(true);
  expect(name.required).toBe(false);
  const inputs = [...container.querySelectorAll('.position-identity-grid input')];
  expect(inputs.indexOf(employer)).toBeLessThan(inputs.indexOf(name));
});

it.each(["DEPOSIT", "SECURITIES"])("%sは名称入力を求めず、現金・預金の預金種類は自由に入力できる", (category) => {
  const { container } = render(<PositionModal position={null} defaultCategory={category} people={[]} legalHeirNames={new Set()} fxRates={{}} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
  expect(screen.queryByLabelText("名称")).toBeNull();
  expect(screen.queryByLabelText("銘柄名")).toBeNull();
  if (category === "DEPOSIT") {
    const input = screen.getByRole("textbox", { name: "預金種類" });
    fireEvent.change(input, { target: { value: "スーパー定期（自由入力）" } });
    expect(new FormData(container.querySelector("form")!).get("assetDetail.accountType")).toBe("スーパー定期（自由入力）");
  }
  const names = [...container.querySelectorAll(".position-identity-grid input:not([type=hidden]), .position-identity-grid select")].map((field) => field.getAttribute("name"));
  expect(names.slice(0, 3)).toEqual(category === "DEPOSIT"
    ? ["assetDetail.accountType", "institution", "assetDetail.branchName"]
    : ["name", "assetDetail.securityType", "institution"]);
});

it("受取人を選択した時点で親族IDをフォームに保持する", () => {
  const { container } = render(<PositionModal position={null} defaultCategory="INSURANCE" people={["親族"]} familyMembers={[{ id: 11, name: "親族", relationship: "SPOUSE", acquisitionReason: "INHERITANCE" }]} legalHeirNames={new Set(["親族"])} fxRates={{}} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
  fireEvent.change(screen.getByRole("combobox", { name: "受取人" }), { target: { value: "member:11" } });
  expect(new FormData(container.querySelector("form")!).get("assetDetail.benefitAllocation.0.familyMemberId")).toBe("11");
});

function renderModal(onClose: () => void = () => {}) {
  const submitted: Array<Record<string, FormDataEntryValue>> = [];
  const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitted.push(Object.fromEntries(new FormData(event.currentTarget).entries()));
  });
  const { container } = render(<PositionModal position={null} people={[]} legalHeirNames={new Set()} fxRates={{} as never} onClose={onClose} onSubmit={onSubmit} saving={false} />);
  const form = container.querySelector("form")!;
  return {
    form, submitted, container,
    summary: () => container.querySelector(".position-modal-summary strong")?.textContent,
    submitButton: () => screen.getByRole("button", { name: "登録して閉じる" }) as HTMLButtonElement,
  };
}

const typeIn = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("PositionModal（明細を追加）", () => {
  it("同じ科目の最新明細を新規登録用に複製する", () => {
    const latest = {
      id: 6, side: "ASSET", category: "DEPOSIT", name: "預金・現金", institution: "前の金融機関",
      currency: "JPY", valuationFormula: "MANUAL", originalAmount: 120000, note: "定期",
      assetDetails: { accountType: "定期預金" },
      allocations: [{ familyMemberId: 2, numerator: 1, denominator: 1 }],
    } as Position;
    const positions = [
      latest,
      { ...latest, id: 5, institution: "以前の金融機関" },
      { ...latest, id: 7, category: "SECURITIES", institution: "別の科目" },
    ];
    const submitted: Array<Record<string, FormDataEntryValue>> = [];
    const { container } = render(
      <PositionModal position={null} positions={positions} people={[]} legalHeirNames={new Set()} fxRates={{}} onClose={vi.fn()} saving={false}
        onSubmit={(event) => { event.preventDefault(); submitted.push(Object.fromEntries(new FormData(event.currentTarget))); }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "前の明細を複製" }));
    expect(submitted).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "預金・現金を追加" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "金融機関" })).toHaveProperty("value", "前の金融機関");
    typeIn("金融機関", "新しい金融機関");
    fireEvent.submit(container.querySelector("form")!);
    expect(submitted[0]).toMatchObject({ institution: "新しい金融機関", "assetDetail.accountType": "定期預金", originalAmount: "120,000", allocationsJson: "[]" });
    expect(latest.institution).toBe("前の金融機関");
  });

  it("土地の科目を変更しても、入力済みの所在地・地目・評価条件を保持する", () => {
    const { form } = renderModal();
    typeIn("中分類", "不動産");
    typeIn("用途", "確認用の土地");
    typeIn("県", "東京都");
    typeIn(/^市区町村/, "港区");
    typeIn("大字", "テスト町");
    typeIn("番地", "1");
    typeIn("地目", "RESIDENTIAL");
    typeIn("評価額の計算方法", "LAND_MULTIPLIER");
    typeIn("固定資産税評価額（円）", "250000");
    typeIn("倍率", "1.4");
    typeIn("持分の分母", "2");
    const before = Object.fromEntries(new FormData(form));
    typeIn("科目", "BUSINESS_REAL_ESTATE");
    expect(Object.fromEntries(new FormData(form))).toEqual({ ...before, category: "BUSINESS_REAL_ESTATE" });
  });

  it("不動産の方針・希望時期・方針メモは明細では編集しない", () => {
    const { form, submitted } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    for (const type of ["LAND", "BUILDING"]) {
      typeIn("資産区分", type);
      expect(screen.queryByLabelText("方針")).toBeNull();
      expect(screen.queryByLabelText("希望時期")).toBeNull();
      expect(screen.queryByLabelText("方針メモ")).toBeNull();
    }
    fireEvent.submit(form);
    expect(submitted[0]).not.toHaveProperty("assetDetail.propertyPlan");
  });
  it("物件の用途は全幅、所在は県・市区町村・大字・小字丁目・番地の順で入力する", () => {
    const { container, form, submitted } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    expect(screen.getByRole("heading", { name: "居宅（土地）を追加" })).toBeTruthy();
    const grid = container.querySelector(".position-identity-grid")!;
    expect(screen.getByLabelText("用途").closest("label")!.classList.contains("position-field-wide")).toBe(true);
    expect(screen.queryByLabelText("家屋番号")).toBeNull();
    typeIn("用途", "自宅マンション");
    const prefectureInput = screen.getByLabelText("県") as HTMLInputElement;
    typeIn("県", "東京");
    expect([...(prefectureInput.list?.options ?? [])].map(({ value }) => value)).toEqual(["東京都"]);
    typeIn("県", "東京都");
    typeIn(/^市区町村/, "港区");
    expect(grid.textContent).not.toContain("市区町村コード");
    typeIn(/^大字/, "テスト一丁目");
    typeIn(/^番地/, "1-2");
    expect(grid.textContent).toContain("一覧・印刷での表示：東京都港区テスト一丁目1番2");
    expect(screen.queryByLabelText("所在・地番の原文")).toBeNull();
    fireEvent.change(screen.getByLabelText("資産区分"), { target: { value: "BUILDING" } });
    expect(screen.getByLabelText("建物種類").hasAttribute("title")).toBe(false);
    typeIn("家屋番号", "1番2");
    expect(grid.textContent).toContain("東京都港区テスト一丁目1番2　家屋番号 1番2");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ name: "自宅マンション", "assetDetail.municipalityName": "港区", "assetDetail.townName": "テスト一丁目", "assetDetail.lotNumber": "1-2", "assetDetail.houseNumber": "1番2", "assetDetail.prefectureName": "東京都" });
  });
  it("市区町村の案内は、同じ名前が複数あるときと表に無いときを分けて知らせる", () => {
    expect(municipalityHintFor("府中市")).toMatchObject({ municipality: null, warning: true, text: "同じ名前の市区町村が複数あります（東京都府中市・広島県府中市）。都道府県から入力してください。" });
    expect(municipalityHintFor("テスト市")).toMatchObject({ municipality: null, warning: true, text: expect.stringContaining("候補にない") });
    expect(municipalityHintFor("東京都府中市")).toMatchObject({ warning: false, text: "" });
    expect(municipalityHintFor(" ")).toMatchObject({ warning: false, text: "" });
  });
  it.each([["テスト", "サンプル"], ["大字テスト", "字サンプル"]])("大字と小字は入力どおりに表示する：%s・%s", (town, aza) => {
    const { container } = renderModal();
    typeIn("中分類", "不動産");
    typeIn("県", "東京都");
    typeIn(/^市区町村/, "港区");
    typeIn("大字", town);
    typeIn("小字・丁目", aza);
    typeIn("番地", "1");
    expect(container.textContent).toContain(`一覧・印刷での表示：東京都港区${town}${aza}1番`);
  });
  it.each(["LAND_ROADSIDE", "LAND_MULTIPLIER", "BUILDING"])("%sの評価方式・単価または倍率・調整率を同じ行にまとめる", (method) => {
    const { container, form, submitted } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    if (method === "BUILDING") fireEvent.change(screen.getByLabelText("資産区分"), { target: { value: "BUILDING" } });
    else fireEvent.change(screen.getByLabelText("評価額の計算方法"), { target: { value: method } });
    const row = container.querySelector(".property-method-row")!;
    expect(row.children.length).toBe(3);
    expect(row.children[0].contains(screen.getByLabelText("評価額の計算方法"))).toBe(true);
    const baseLabel = method === "LAND_ROADSIDE" ? "路線価（円/㎡）" : "倍率";
    expect(row.children[1].contains(screen.getByLabelText(baseLabel))).toBe(true);
    expect(row.children[2].contains(screen.getByLabelText("調整率"))).toBe(true);
    typeIn(baseLabel, "2");
    typeIn("調整率", "0.8");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ valuationFormula: method, adjustmentRate: "0.8" });
    expect(form.querySelectorAll('[name="valuationFormula"]').length).toBe(1);
    fireEvent.change(screen.getByLabelText("評価額の計算方法"), { target: { value: "MANUAL" } });
    expect(container.querySelector(".property-method-row")?.children.length).toBe(1);
    expect(screen.queryByLabelText("調整率")).toBeNull();
  });
  it("土地の固定資産税評価額・持分・小規模宅地を同じ行にまとめ、建物では特例欄を出さない", () => {
    const { container, form, submitted } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    const row = container.querySelector(".land-valuation-conditions")!;
    expect(row.children.length).toBe(3);
    expect(row.children[0].contains(screen.getByLabelText("固定資産税評価額（円）"))).toBe(true);
    expect(row.children[1]).toBe(screen.getByRole("group", { name: "持分" }));
    expect(row.children[2].querySelector('[name="assetDetail.smallLotType"]')).not.toBeNull();
    typeIn("固定資産税評価額（円）", "12345678");
    typeIn("持分の分子", "1");
    typeIn("持分の分母", "2");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ fixedAssetTaxValue: "12,345,678", ownershipNumerator: "1", ownershipDenominator: "2" });
    fireEvent.change(screen.getByLabelText("資産区分"), { target: { value: "BUILDING" } });
    expect(container.querySelector(".building-position-modal")).not.toBeNull();
    expect(container.querySelector(".land-valuation-conditions")).toBeNull();
    expect(container.querySelector(".property-valuation-conditions")?.children.length).toBe(2);
    expect(container.querySelector('[name="assetDetail.smallLotType"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("資産区分"), { target: { value: "LAND" } });
    expect(container.querySelector(".building-position-modal")).toBeNull();
  });
  it.each([...assetCategories.map((category) => [category, "ASSET"] as const), ...liabilityCategories.map((category) => [category, "LIABILITY"] as const), ["GUARANTEE", "CONTINGENT"] as const])("%sの配置を変更しても科目・通貨・金額を一度だけ送信する", (category, section) => {
    const submitted: Array<Record<string, FormDataEntryValue>> = [];
    const { container } = render(<PositionModal position={null} defaultCategory={category} defaultSection={section as PositionSection} people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={(event) => { event.preventDefault(); submitted.push(Object.fromEntries(new FormData(event.currentTarget))); }} saving={false} />);
    const form = container.querySelector("form")!;
    for (const name of ["category", "currency", "name", "originalAmount", "valuationFormula", "allocationsJson"]) {
      expect(form.querySelectorAll(`[name="${name}"]`).length).toBe(1);
    }
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ category, currency: "JPY", entrySection: section });
  });
  it.each(["DEPOSIT", "PERSONAL_ANNUITY", "RETIREMENT_ALLOWANCE", "BUSINESS_ASSETS"])("%sの通貨欄を基本情報に配置し、評価方法を変えても値を保持する", (category) => {
    const { container } = render(<PositionModal position={null} defaultCategory={category} people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    expect(container.querySelector(".position-identity-grid")?.contains(screen.getByLabelText("通貨"))).toBe(true);
    if (category === "BUSINESS_ASSETS") fireEvent.change(screen.getByLabelText("評価額の計算方法"), { target: { value: "UNIT_RATE" } });
    expect((screen.getByLabelText("通貨") as HTMLSelectElement).value).toBe("USD");
    expect(container.querySelectorAll('[name="currency"]').length).toBe(1);
  });
  it("通貨ラベルの隣に為替設定リンクを置き、通貨選択の下に適用レートを表示する", () => {
    const onOpenFxSettings = vi.fn();
    const { container } = render(<PositionModal position={null} defaultCategory="INSURANCE" people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} onOpenFxSettings={onOpenFxSettings} />);
    const heading = container.querySelector(".valuation-currency-heading")!;
    const link = screen.getByRole("button", { name: "為替レート設定へ" });
    expect(heading.contains(link)).toBe(true);
    expect(heading.querySelector("label")?.textContent).toBe("通貨");
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    expect(screen.getByText("円換算レート 1 USD = 150 円").previousElementSibling).toBe(screen.getByLabelText("通貨"));
    fireEvent.click(link);
    expect(onOpenFxSettings).toHaveBeenCalledOnce();
  });
  it.each([["INSURANCE", "解約返戻金"], ["RETIREMENT_ALLOWANCE", "解約手当金"]])("%s: 外貨の%sの横に円評価額を表示し、円建てでは重複表示しない", (category, amountLabel) => {
    const { container } = render(<PositionModal position={null} defaultCategory={category} people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
    expect(container.querySelector(".valuation-converted-field")).toBeNull();
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    typeIn(`${amountLabel}（USD）`, "10000.5");
    expect(container.querySelector(".valuation-converted-field output")?.textContent).toBe("1,500,075");
    expect(container.querySelector(".valuation-manual-grid")?.contains(container.querySelector(".valuation-converted-field"))).toBe(true);
    expect(container.querySelector(".position-modal-summary small")).toBeNull();
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "JPY" } });
    expect(container.querySelector(".valuation-converted-field")).toBeNull();
  });
  it("外貨建て退職金は死亡退職金も契約通貨で入れ、円換算額を添えて通貨ごと送る", () => {
    const submitted: Array<Record<string, FormDataEntryValue>> = [];
    const { container } = render(<PositionModal position={null} defaultCategory="RETIREMENT_ALLOWANCE" people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={(event) => { event.preventDefault(); submitted.push(Object.fromEntries(new FormData(event.currentTarget))); }} saving={false} />);
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    typeIn("死亡退職金（USD）", "20000");
    expect(screen.getByText("死亡退職金の円換算額：3,000,000円")).toBeTruthy();
    fireEvent.submit(container.querySelector("form")!);
    expect(submitted[0]).toMatchObject({ category: "RETIREMENT_ALLOWANCE", currency: "USD", "assetDetail.retirementAllowance": "20,000" });
  });
  it("有価証券の通貨を銘柄情報にまとめ、計算方法を変えても一つの通貨欄と金額を送る", () => {
    const submitted: Array<Record<string, FormDataEntryValue>> = [];
    const { container } = render(<PositionModal position={null} defaultCategory="SECURITIES" people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={(event) => { event.preventDefault(); submitted.push(Object.fromEntries(new FormData(event.currentTarget))); }} saving={false} />);
    expect(container.querySelector(".position-identity-grid")?.contains(screen.getByLabelText("通貨"))).toBe(true);
    expect(screen.queryByLabelText("銘柄名")).toBeNull();
    typeIn("単価（円）", "2500");
    typeIn("株数・口数", "100");
    expect(container.querySelectorAll(".valuation-result").length).toBe(1);
    expect(screen.getByRole("status", { name: "算式による評価額（円）" }).textContent).toBe("250,000");
    expect(container.querySelector(".stock-formula .valuation-result output")?.getAttribute("name")).toBeNull();
    fireEvent.submit(container.querySelector("form")!);
    expect(submitted[0]).toMatchObject({ currency: "JPY", originalAmount: "250000", valuationFormula: "STOCK" });
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    fireEvent.change(screen.getByLabelText("評価額の計算方法"), { target: { value: "MANUAL" } });
    typeIn("評価額（USD）", "5000");
    expect(container.querySelectorAll('[name="currency"]').length).toBe(1);
    fireEvent.submit(container.querySelector("form")!);
    expect(submitted[1]).toMatchObject({ currency: "USD", originalAmount: "5,000", valuationFormula: "MANUAL" });
  });
  it("死亡保険金と受取人を別の列としてまとめ、外貨換算は金額側に表示する", () => {
    const { container } = render(<PositionModal position={null} defaultCategory="INSURANCE" people={["配偶者", "子"]} legalHeirNames={new Set(["配偶者", "子"])} fxRates={{ USD: 150 }} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} />);
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    typeIn("死亡保険金（USD）", "100000");
    const amountColumn = container.querySelector(".benefit-amount-field")!;
    const recipientsColumn = screen.getByRole("group", { name: "死亡保険金の受取人" });
    expect(amountColumn.parentElement).toBe(recipientsColumn.parentElement);
    expect(amountColumn.contains(screen.getByText(/死亡保険金の円換算額/))).toBe(true);
    expect(recipientsColumn.contains(screen.getByLabelText("受取人"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "受取人を追加" }));
    expect(recipientsColumn.contains(screen.getByLabelText("受取人2"))).toBe(true);
    expect(recipientsColumn.contains(screen.getByLabelText("受取人1の分母"))).toBe(true);
  });
  it.each(["USD", "EUR"])("保険金と返戻金を%sで入力し、円換算を別表示する", (currency) => {
    const submitted: Array<Record<string, FormDataEntryValue>> = [];
    const { container } = render(<PositionModal position={null} defaultCategory="INSURANCE" people={[]} legalHeirNames={new Set()} fxRates={{ USD: 150, EUR: 165 }} onClose={vi.fn()} saving={false} onSubmit={(e) => { e.preventDefault(); submitted.push(Object.fromEntries(new FormData(e.currentTarget))); }} />);
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: currency } });
    typeIn(`死亡保険金（${currency}）`, "100000.25");
    typeIn(`解約返戻金（${currency}）`, "10000.50");
    expect(screen.getByText(/死亡保険金の円換算額/).textContent).toContain(currency === "USD" ? "15,000,038円" : "16,500,041円");
    fireEvent.submit(container.querySelector("form")!);
    expect(submitted[0]).toMatchObject({ currency, "assetDetail.deathBenefit": "100,000.25", originalAmount: "10,000.50" });
    expect(screen.queryByLabelText("死亡保険金（円）")).toBeNull();
  });
  it("外貨対応明細から為替設定を開いても入力内容を保持する", () => {
    const onOpenFxSettings = vi.fn();
    render(<PositionModal position={null} people={[]} legalHeirNames={new Set()} fxRates={{}} onClose={vi.fn()} onSubmit={vi.fn()} saving={false} onOpenFxSettings={onOpenFxSettings} />);
    typeIn("預金種類", "入力中の外貨預金");
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    fireEvent.click(screen.getByRole("button", { name: "為替レート設定へ" }));
    expect(onOpenFxSettings).toHaveBeenCalledOnce();
    expect((screen.getByLabelText("預金種類") as HTMLInputElement).value).toBe("入力中の外貨預金");
  });
  it("直接入力の金額を操作行に表示し、単位つきの見出しで入力できる", () => {
    const { form, submitted, summary } = renderModal();
    expect(summary()).toBe("未入力");
    typeIn("残高（円）", "1234567");
    expect(summary()).toBe("1,234,567 円");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ originalAmount: "1,234,567", valuationFormula: "MANUAL" });
  });

  it("算式で計算するときは読み取り専用の金額欄を出さず、計算結果をそのまま送る", () => {
    const { form, submitted, summary } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    expect(screen.queryByLabelText(/^評価額（/)).toBeNull();
    expect(summary()).toBe("未入力");
    typeIn("面積（㎡）", "180");
    typeIn("路線価（円/㎡）", "600000");
    typeIn("調整率", "0.8");
    expect(summary()).toBe("86,400,000 円");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ originalAmount: "86400000", valuationFormula: "LAND_ROADSIDE" });
  });

  it("建物では床面積を入力でき、評価額の計算には使わない", () => {
    const { form, submitted, summary } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    fireEvent.change(screen.getByLabelText("資産区分"), { target: { value: "BUILDING" } });
    typeIn("床面積（㎡）", "120.5");
    typeIn("固定資産税評価額（円）", "8000000");
    typeIn("倍率", "1.1");
    typeIn("調整率", "1.0");
    expect(summary()).toBe("8,800,000 円");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({ "assetDetail.floorArea": "120.5", valuationFormula: "BUILDING" });
  });

  it("不動産の算式・参照情報・結果欄を重複表示せず、切り捨てた評価額を操作行と保存値に反映する", () => {
    const { container, form, submitted, summary } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    expect(container.querySelector(".valuation-formula-expression")).toBeNull();
    expect(container.querySelector(".valuation-source-summary")).toBeNull();
    expect(container.querySelector(".valuation-result")).toBeNull();
    expect(screen.queryByText("不動産の情報から使用")).toBeNull();
    typeIn("面積（㎡）", "100.5");
    typeIn("路線価（円/㎡）", "1001");
    typeIn("持分の分子", "1");
    typeIn("持分の分母", "3");
    expect(summary()).toBe("33,533 円");
    fireEvent.submit(form);
    expect(submitted[0].originalAmount).toBe("33533");
  });

  it("貸付金の返済期限・利率・担保を登録できる", () => {
    const { form, submitted } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "事業関連資産" } });
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "LOAN_RECEIVABLE" } });
    typeIn("返済期限", "2030-03-31");
    typeIn("利率（年％）", "1.5");
    typeIn("担保", "対象不動産");
    fireEvent.submit(form);
    expect(submitted[0]).toMatchObject({
      "assetDetail.repaymentDueDate": "2030-03-31",
      "assetDetail.interestRate": "1.5",
      "assetDetail.collateral": "対象不動産",
    });
  });

  it("負債・偶発債務は科目に応じた補足項目を表示する", () => {
    renderModal();
    fireEvent.click(screen.getByLabelText("負債の部"));
    expect(screen.getByLabelText("返済期限")).toBeTruthy();
    expect(screen.getByLabelText("利率（年％）")).toBeTruthy();
    expect(screen.getByLabelText("担保")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "LEASE_OBLIGATION" } });
    expect(screen.getByLabelText("契約終了日")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "ACCOUNTS_PAYABLE" } });
    expect(screen.getByLabelText("支払期限")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "DEPOSITS_RECEIVED" } });
    expect(screen.getByLabelText("対象物件")).toBeTruthy();
    expect(screen.getByLabelText("返還条件")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("偶発債務の部"));
    expect(screen.getByLabelText("主債務者")).toBeTruthy();
    expect(screen.getByLabelText("保証期限")).toBeTruthy();
  });
});

describe("PositionModal（切り替えたときに残る値）", () => {
  it("外貨を選んだあと区分を切り替えると円に戻る", () => {
    const { form, summary } = renderModal();
    fireEvent.change(screen.getByLabelText("通貨"), { target: { value: "USD" } });
    typeIn("残高（USD）", "1000");
    expect(summary()).toBe("1,000 USD");
    // 負債の部に通貨欄は無い（円建てのみ）。以前は currency の state が USD のまま残り、
    // 見出しも操作行も USD と出したまま JPY で保存されていた。
    fireEvent.click(screen.getByLabelText("負債の部"));
    expect(screen.queryByLabelText("通貨")).toBeNull();
    expect(form.querySelector<HTMLInputElement>('input[name="currency"]')!.value).toBe("JPY");
    expect(screen.getByLabelText("借入残高（円）")).toBeTruthy();
  });

  it("科目を変えると算式の入力値を持ち越さない", () => {
    const { summary } = renderModal();
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "事業関連資産" } });
    typeIn("単価（円）", "1000");
    typeIn("株数・口数", "10");
    typeIn("調整率", "0.5");
    expect(summary()).toBe("5,000 円");
    // 自社株の単価がそのまま事業用資産の「簿価」に入ると、気づかないまま誤った評価額で進む。
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "BUSINESS_ASSETS" } });
    fireEvent.change(screen.getByLabelText("評価額の計算方法"), { target: { value: "UNIT_RATE" } });
    expect(screen.getByLabelText("簿価（円）")).toHaveProperty("value", "");
    expect(screen.getByLabelText("調整率")).toHaveProperty("value", "1.0");
    expect(summary()).toBe("未入力");
  });
});

describe("PositionModal（受取人ごとの分数）", () => {
  const addRecipient = () => {
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "INSURANCE" } });
    fireEvent.click(screen.getByRole("button", { name: "受取人を追加" }));
  };

  it("合計が1でない間は登録できず、1に戻すと押せる", () => {
    const { submitButton } = renderModal();
    addRecipient();
    expect(submitButton().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("受取人1の分子"), { target: { value: "2" } });
    expect(screen.getByText(/分数の合計が 3\/2 です/)).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("受取人1の分子"), { target: { value: "1" } });
    expect(submitButton().disabled).toBe(false);
  });

  it("受取人欄が消える科目へ変えたら登録ボタンを戻す", () => {
    const { submitButton } = renderModal();
    addRecipient();
    fireEvent.change(screen.getByLabelText("受取人1の分子"), { target: { value: "2" } });
    expect(submitButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("科目"), { target: { value: "DEPOSIT" } });
    expect(submitButton().disabled).toBe(false);
  });
});

describe("PositionModal（モーダルの作法）", () => {
  // 以前はダイアログの枠に止まり、名称を打ち始めるまでに Tab が1回要った。
  it("開いたら、名称・金融機関などの最初の入力欄へフォーカスを移す（区分と科目は飛ばす）", () => {
    const { container } = renderModal();
    const active = document.activeElement as HTMLElement;
    expect(active.closest(".position-identity-grid")).not.toBeNull();
    expect(active).toBe(container.querySelector(".position-identity-grid")!.querySelector('input:not([type="hidden"]), select'));
  });

  it("何も入れていなければ Escape で閉じる", () => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  // 以前は確認なしで閉じ、入れかけの明細が消えていた。
  it.each([
    ["Escape", (container: HTMLElement) => fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" })],
    ["×", () => fireEvent.click(screen.getByRole("button", { name: "閉じる" }))],
    ["キャンセル", () => fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))],
  ] as const)("入力があるときは %s で閉じず、破棄してよいか確かめる", (_name, close) => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    typeIn("預金種類", "普通預金");
    close(container);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("変更を保存せずに閉じますか？");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "編集に戻る" }));
    // 確認の間は、登録のボタンを出さない（Enter で確認を飛ばして閉じる・登録するの取り違えを避ける）。
    expect(screen.queryByRole("button", { name: "登録して閉じる" })).toBeNull();
  });

  it("「編集に戻る」で入力は残り、「変更を破棄して閉じる」で閉じる", () => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    typeIn("預金種類", "普通預金");
    fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "編集に戻る" }));
    expect((screen.getByLabelText("預金種類") as HTMLInputElement).value).toBe("普通預金");
    expect(screen.getByRole("button", { name: "登録して閉じる" })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    fireEvent.click(screen.getByRole("button", { name: "変更を破棄して閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("入れた文字を消して元に戻せば、確認なしで閉じる", () => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    typeIn("預金種類", "普通預金");
    typeIn("預金種類", "");
    fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("科目を切り替えただけでも、送る内容が変わるので確かめる", () => {
    const onClose = vi.fn();
    const { container } = renderModal(onClose);
    fireEvent.change(screen.getByLabelText("中分類"), { target: { value: "不動産" } });
    fireEvent.keyDown(container.querySelector(".modal-layer")!, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("変更を保存せずに閉じますか？")).toBeTruthy();
  });
});

it("行の下へ追加するときは内容を写して開き、空欄からの入力にも切り替えられる", () => {
  const source = {
    id: 6, side: "ASSET", category: "DEPOSIT", name: "預金・現金", institution: "写す金融機関",
    currency: "JPY", valuationFormula: "MANUAL", originalAmount: 120000, note: "", assetDetails: { accountType: "定期預金" },
  } as Position;
  render(<PositionModal position={null} insertAfter={source} positions={[source, { ...source, id: 9, institution: "最新の金融機関" }]} defaultSection="ASSET" defaultCategory="DEPOSIT"
    people={[]} legalHeirNames={new Set()} fxRates={{}} onClose={vi.fn()} saving={false} onSubmit={vi.fn()} />);
  expect(screen.getByRole("textbox", { name: "金融機関" })).toHaveProperty("value", "写す金融機関");
  expect(screen.getByRole("status").textContent).toContain("「預金・現金」のすぐ下に追加します");
  expect(screen.queryByRole("button", { name: "前の明細を複製" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "空欄から入力" }));
  expect(screen.getByRole("textbox", { name: "金融機関" })).toHaveProperty("value", "");
  fireEvent.click(screen.getByRole("button", { name: "上の行をコピー" }));
  expect(screen.getByRole("textbox", { name: "金融機関" })).toHaveProperty("value", "写す金融機関");
});
