import { describe, expect, it } from "vitest";
import { DETAIL_PAGES, defaultColumns, detailColumns, detailNavigation, detailPageFor, detailPageGroup, parseColumnPreferences } from "@/lib/position-detail-pages";
import { type Position } from "@/lib/portfolio-view";

it("退職金は勤務先を先頭・必須表示にし、旧列設定でも制度名より前へ配置する", () => {
  const columns = detailColumns(DETAIL_PAGES.find((page) => page.key === "retirement-allowance")!);
  expect(columns[0]).toMatchObject({ key: "所在地・金融機関等", label: "勤務先", required: true });
  expect(columns[1]).toMatchObject({ key: "name", label: "制度名・契約名", defaultVisible: true });
  expect(columns[1].required).not.toBe(true);
  const parsed = parseColumnPreferences(JSON.stringify({ version: 4, order: ["name", "value", "所在地・金融機関等"], visible: ["name", "value"], widths: {} }), columns);
  expect(parsed.order[0]).toBe("所在地・金融機関等");
  expect(parsed.visible).toContain("所在地・金融機関等");
});

it("現金・預金の画面・印刷の列設定から名称を削除し、旧設定でも復活しない", () => {
  const columns = detailColumns(DETAIL_PAGES.find((page) => page.key === "deposit")!);
  expect(columns.some((column) => column.key === "name")).toBe(false);
  const parsed = parseColumnPreferences(JSON.stringify({ version: 4, order: ["name", "value"], visible: ["name", "value"], widths: { name: 150 } }), columns);
  expect(parsed.order).not.toContain("name");
  expect(parsed.visible).not.toContain("name");
  expect(parsed.widths).not.toHaveProperty("name");
});

it("有価証券は先頭に銘柄を表示し、旧設定でも銘柄コードを表示しない", () => {
  const columns = detailColumns(DETAIL_PAGES.find((page) => page.key === "securities")!);
  expect(columns.slice(0, 3).map(({ key }) => key)).toEqual(["name", "証券種類", "所在地・金融機関等"]);
  const parsed = parseColumnPreferences(JSON.stringify({ version: 5, order: ["銘柄コード", "value"], visible: ["銘柄コード", "value"], widths: {} }), columns);
  expect(parsed.order[0]).toBe("name");
  expect(parsed.visible).toContain("name");
  expect(parsed.order).not.toContain("銘柄コード");
});
describe("科目の切り替え（区分と科目の件数）", () => {
  const position = (category: string, extra: Partial<Position> = {}) => ({ side: "ASSET", category, assetDetails: {}, ...extra }) as Position;
  it("区分ごとに科目の件数と合計を出し、0件の科目も残す", () => {
    const nav = detailNavigation([position("DEPOSIT"), position("DEPOSIT"), position("HOME_REAL_ESTATE", { assetDetails: { propertyType: "BUILDING" } })]);
    expect(nav.map((group) => group.label)).toEqual([...new Set(DETAIL_PAGES.map(detailPageGroup))]);
    const deposits = nav.find((group) => group.pages.some((p) => p.key === "deposit"))!;
    expect(deposits.count).toBe(2);
    expect(deposits.pages.find((p) => p.key === "deposit")?.count).toBe(2);
    expect(nav.reduce((sum, group) => sum + group.pages.length, 0)).toBe(DETAIL_PAGES.length);
    expect(nav.find((group) => group.label === "債務・葬儀費用等")?.count).toBe(0);
  });
  it("区分を押した先は明細のある最初の科目、全部0件なら区分の先頭", () => {
    const nav = detailNavigation([position("HOME_REAL_ESTATE", { assetDetails: { propertyType: "BUILDING" } })]);
    const property = nav.find((group) => group.pages.some((p) => p.key === "home-real-estate-building"))!;
    expect(property.pages[0].key).not.toBe("home-real-estate-building");
    expect(property.first.key).toBe("home-real-estate-building");
    const liabilities = nav.find((group) => group.label === "債務・葬儀費用等")!;
    expect(liabilities.first.key).toBe(liabilities.pages[0].key);
  });
});

describe("科目別ページと列設定", () => {
  it("同じ居宅でも土地・建物を別ページへ振り分ける", () => {
    const property = { side: "ASSET", category: "HOME_REAL_ESTATE", assetDetails: { propertyType: "LAND" } } as Position;
    expect(detailPageFor(property)?.key).toBe("home-real-estate-land");
    expect(detailPageFor({ ...property, assetDetails: { propertyType: "BUILDING" } })?.key).toBe("home-real-estate-building");
  });
  it("標準表示は科目固有の主要列に絞り、コンパクトな幅にする", () => {
    const columns = detailColumns(DETAIL_PAGES.find((p) => p.key === "insurance")!);
    const defaults = defaultColumns(columns);
    expect(defaults.visible).not.toContain("method");
    expect(columns.map((column) => column.key)).not.toContain("allocation");
    expect(columns.map((column) => column.key)).toContain("受取人・取り分");
    expect(defaults.widths.name).toBe(130);
    expect(defaults.widths.value).toBe(110);
    expect(defaults.widths.formula).toBe(420);
  });
  it("数値・文字・日付の列配置を列定義で統一する", () => {
    const columns = detailColumns(DETAIL_PAGES.find((p) => p.key === "home-real-estate-land")!);
    const defaults = defaultColumns(columns);
    const alignment = Object.fromEntries(columns.map((column) => [column.key, column.alignment]));
    const depositColumns = detailColumns(DETAIL_PAGES.find((p) => p.key === "deposit")!);
    expect(alignment).toMatchObject({ name: "text", 土地面積: "number", 持分: "number", 路線価: "number", value: "number", formula: "text", currency: "center" });
    expect(defaults.visible).toContain("倍率");
    expect(defaults.widths["固定資産税評価額"]).toBe(140);
    expect(defaults.widths["持分"]).toBe(100);
    expect(defaults.order.indexOf("固定資産税評価額")).toBeLessThan(defaults.order.indexOf("路線価"));
    expect(depositColumns.find((column) => column.key === "満期日")?.alignment).toBe("text");
  });
  it("貸付・負債・保証は科目固有の判断項目を列にする", () => {
    const loan = detailColumns(DETAIL_PAGES.find((p) => p.key === "loan-receivable")!);
    const guarantee = detailColumns(DETAIL_PAGES.find((p) => p.key === "guarantee")!);
    expect(loan.filter((column) => ["返済期限", "利率", "担保"].includes(column.key)).map((column) => column.label)).toEqual(["返済期限", "利率（年％）", "担保"]);
    expect(loan.find((column) => column.key === "返済期限")?.alignment).toBe("text");
    expect(loan.find((column) => column.key === "利率")?.alignment).toBe("number");
    expect(guarantee.map((column) => column.key)).toEqual(expect.arrayContaining(["主債務者", "保証期限"]));
  });
  it("壊れた設定は復旧し、必須列・幅の範囲・列の重複を検証する", () => {
    const columns = detailColumns(DETAIL_PAGES.find((p) => p.key === "insurance")!);
    expect(parseColumnPreferences("壊れたJSON", columns).visible).toContain("value");
    const result = parseColumnPreferences(JSON.stringify({ version: 1, order: ["value", "value", "unknown"], visible: ["unknown"], widths: { name: 99999, value: -1 } }), columns);
    expect(result.order[0]).toBe("name");
    expect(result.order.filter((k) => k === "value")).toHaveLength(1);
    expect(result.visible).toEqual(["name", "value"]);
    expect(result.widths.name).toBe(600);
    expect(result.widths.value).toBe(90);
    expect(result.order).not.toContain("unknown");
  });
  it("旧標準幅と不動産の倍率表示を新しい標準へ移行する", () => {
    const columns = detailColumns(DETAIL_PAGES.find((p) => p.key === "insurance")!);
    const result = parseColumnPreferences(JSON.stringify({ version: 1, order: ["name", "formula", "value"], visible: ["name", "formula", "value"], widths: { name: 150, formula: 220, value: 130 } }), columns);
    expect(result.version).toBe(5);
    expect(result.widths.name).toBe(130);
    expect(result.widths.value).toBe(110);
    expect(result.widths.formula).toBe(420);

    const realEstateColumns = detailColumns(DETAIL_PAGES.find((p) => p.key === "home-real-estate-land")!);
    const migrated = parseColumnPreferences(JSON.stringify({ version: 1, order: realEstateColumns.map((column) => column.key), visible: ["name", "value"], widths: {} }), realEstateColumns);
    expect(migrated.visible).toContain("倍率");
    const userHidden = parseColumnPreferences(JSON.stringify({ version: 2, order: migrated.order, visible: migrated.visible.filter((key) => key !== "倍率"), widths: migrated.widths }), realEstateColumns);
    expect(userHidden.visible).not.toContain("倍率");
    const oldWidths = parseColumnPreferences(JSON.stringify({ version: 3, order: migrated.order, visible: migrated.visible, widths: { value: 130, 固定資産税評価額: 130, 持分: 90 } }), realEstateColumns);
    expect(oldWidths.widths).toMatchObject({ value: 110, 固定資産税評価額: 140, 持分: 100 });
    const customWidths = parseColumnPreferences(JSON.stringify({ version: 3, order: migrated.order, visible: migrated.visible, widths: { value: 120, 固定資産税評価額: 150, 持分: 110 } }), realEstateColumns);
    expect(customWidths.widths).toMatchObject({ value: 120, 固定資産税評価額: 150, 持分: 110 });
  });
  it("土地の旧標準列順だけを固定資産税評価額・路線価の順へ移行する", () => {
    const columns = detailColumns(DETAIL_PAGES.find((p) => p.key === "home-real-estate-land")!);
    const oldOrder = columns.map((column) => column.key);
    const fixedIndex = oldOrder.indexOf("固定資産税評価額");
    [oldOrder[fixedIndex], oldOrder[fixedIndex + 1]] = [oldOrder[fixedIndex + 1], oldOrder[fixedIndex]];
    const migrated = parseColumnPreferences(JSON.stringify({ version: 2, order: oldOrder, visible: oldOrder, widths: {} }), columns);
    expect(migrated.version).toBe(5);
    expect(migrated.order.indexOf("固定資産税評価額")).toBeLessThan(migrated.order.indexOf("路線価"));
  });
});


it.each([['insurance','死亡保険金'],['retirement-allowance','死亡退職金']])('%s は解約時の金額を死亡給付金より先に表示し、旧隣接設定だけを移行する', (pageKey,benefitKey) => {
  const columns=detailColumns(DETAIL_PAGES.find(page=>page.key===pageKey)!);
  const defaults=defaultColumns(columns);
  expect(defaults.order.indexOf('value')+1).toBe(defaults.order.indexOf(benefitKey));
  const oldOrder=[...defaults.order];const index=oldOrder.indexOf('value');[oldOrder[index],oldOrder[index+1]]=[oldOrder[index+1],oldOrder[index]];
  const migrated=parseColumnPreferences(JSON.stringify({...defaults,version:4,order:oldOrder}),columns);
  expect(migrated.order).toEqual(defaults.order);
  const customOrder=oldOrder.filter(key=>key!=='value');customOrder.push('value');
  expect(parseColumnPreferences(JSON.stringify({...defaults,version:4,order:customOrder}),columns).order).toEqual(customOrder);
});
