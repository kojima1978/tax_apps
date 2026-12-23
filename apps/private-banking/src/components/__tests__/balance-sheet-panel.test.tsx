// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BalanceScenarioActions, BalanceSheetPanel } from "@/components/balance-sheet-panel";
import { buildBalanceView, loanBreakdownTotals, successionAssetTotals } from "@/lib/balance-view";
import { type BalanceScenario, type Position, totals } from "@/lib/portfolio-view";

afterEach(cleanup);

const asset = (category: string, valueJpy: number, assetDetails: Position["assetDetails"] = null) =>
  ({ side: "ASSET", category, valueJpy, currency: "JPY", fxRate: 1, includedInNetWorth: true, assetDetails } as Position);
const liability = (category: string, valueJpy: number, includedInNetWorth = true) =>
  ({ side: "LIABILITY", category, valueJpy, currency: "JPY", fxRate: 1, includedInNetWorth, assetDetails: null } as Position);

const positions = [
  asset("DEPOSIT", 40_000_000),
  asset("HOME_REAL_ESTATE", 60_000_000),
  asset("INSURANCE", 10_000_000, { deathBenefit: 50_000_000 }),
  liability("LOAN_HOME", 30_000_000),
  liability("GUARANTEE", 100_000_000, false),
];
const summary = totals(positions);
const successionAssets = successionAssetTotals(positions);

function renderPanel(scenario: BalanceScenario, overrides: Partial<Parameters<typeof BalanceSheetPanel>[0]> = {}, taxes: { estimatedInheritanceTax?: number; otherTaxes?: number } = {}) {
  const view = buildBalanceView({
    scenario,
    summary,
    successionAssets,
    loanBreakdown: loanBreakdownTotals(positions),
    estimatedInheritanceTax: 12_000_000,
    otherTaxes: 3_000_000,
    successionCosts: 5_000_000,
    ...taxes,
  });
  render(<BalanceSheetPanel
    view={view}
    headingSuffix={scenario}
    subtitle="テスト"
    liabilities={summary.liabilities}
    guarantees={summary.guarantees}
    deemedBenefitMissingCount={0}
    {...overrides}
  />);
  return view;
}

// 中分類名は区画と表の下の注記の両方に出るので、区画を見るときは B/S 本体に絞る。
const chart = () => within(document.querySelector(".classified-bs") as HTMLElement);

/** 区画の高さは金額比そのままなので、style から比率を読んで検証する。注記と取り違えないよう区画の見出しで探す。 */
const areaOf = (label: string) => {
  const area = [...document.querySelectorAll<HTMLElement>(".classified-bs .bs-account")].find((element) => element.querySelector("span")?.textContent === label);
  if (!area) throw new Error(`区画が見つからない: ${label}`);
  return { area, height: area.style.height };
};

describe("BalanceSheetPanel", () => {
  it("税金なしでは税金・承継関連費用の区画を描かない", () => {
    renderPanel("without-tax");
    expect(screen.getByLabelText("貸借対照表・税金なし")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "貸借対照表（現状／相続税を含まない）" })).toBeTruthy();
    expect(screen.queryByText("税金")).toBeNull();
    expect(screen.queryByText("承継関連費用")).toBeNull();
    expect(chart().getByText("資産合計").nextElementSibling?.textContent).toBe("1億1,000万円");
  });

  it("税金ありでは保険を死亡保険金に置き換え、税金と承継関連費用を描く", () => {
    renderPanel("with-tax");
    expect(screen.getByLabelText("貸借対照表・税金あり")).toBeTruthy();
    expect(within(document.querySelector(".bs-detail-page") as HTMLElement).getByText("生命保険（死亡保険金）")).toBeTruthy();
    expect(areaOf("税金").area).toBeTruthy();
    expect(areaOf("承継関連費用").area).toBeTruthy();
    expect(chart().getByText("資産合計").nextElementSibling?.textContent).toBe("1億5,000万円");
  });

  it("区画の高さが金額比と一致し、両側の合計が100%になる", () => {
    renderPanel("with-tax");
    expect(areaOf("金融資産・保険資産").height).toBe("60%");
    expect(areaOf("不動産").height).toBe("40%");
    const fundingLabels = ["税金", "借入金", "承継関連費用", "純資産"];
    const fundingTotal = fundingLabels.reduce((total, label) => total + Number.parseFloat(areaOf(label).height), 0);
    expect(Math.round(fundingTotal)).toBe(100);
  });

  it("面積の小さい区画は文字を詰めるクラスを付ける", () => {
    renderPanel("with-tax");
    // 承継関連費用は3.3%なので compact、純資産は66.7%なので詰めない。
    expect(areaOf("承継関連費用").area.className).toContain("compact-account");
    expect(areaOf("純資産").area.className).toMatch(/^(?!.*(micro|compact|dense)-account).*$/);
  });

  it("小さい区画の番号は画面・印刷で共通の内訳表に対応する", () => {
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 8_000_000 });
    const markers = [...document.querySelectorAll(".funding-side .bs-callout-marker")].map((node) => node.textContent);
    const detailMarkers = [...document.querySelectorAll('.bs-detail-table [data-detail-key] .bs-detail-marker')].map((node) => node.textContent);
    expect(markers).toEqual(["①", "②"]);
    expect(detailMarkers).toEqual(markers);
    expect(document.querySelector(".bs-callout-link")).toBeNull();
    expect(document.querySelector(".bs-callout-notes")).toBeNull();
    expect(document.querySelector(".bs-detail-page .bs-only-print")).toBeNull();
    expect(document.querySelectorAll(".bs-detail-table")).toHaveLength(2);
  });

  it("金融資産の内訳と面積を保ち、税金の線と右側の納税後表示を対応させる", () => {
    renderPanel("with-tax");
    const financial = document.querySelector('.asset-side [data-bs-key="financial"]') as HTMLElement;
    expect(financial.style.height).toBe("60%");
    expect(financial.textContent).toContain("9,000万円");
    expect(financial.querySelector('.bs-subtotals')?.textContent).toContain("生命保険（死亡保険金）");
    expect(financial.querySelector('.bs-financial-tax-line')).toBeTruthy();
    const guide = document.querySelector('.bs-financial-tax-guide') as HTMLElement;
    expect(guide.style.top).toBe("10%");
    expect(guide.style.height).toBe("50%");
    const formula = document.querySelector('.bs-financial-tax-formula') as HTMLElement;
    expect(formula.textContent).toContain("9,000万円−1,500万円＝7,500万円");
    expect(document.querySelector('.classified-bs')?.nextElementSibling).toBe(formula.parentElement);
    expect(formula.parentElement?.firstElementChild?.className).toBe("bs-valuation-note");
    expect(document.querySelector('.bs-financial-tax-connector')).toBeTruthy();
    expect(guide.querySelector('.bs-financial-tax-bar')).toBeTruthy();
    expect(guide.querySelector('svg')).toBeNull();
    expect(document.querySelector('.bs-detail-comparison-row')).toBeNull();
  });

  it("税金が金融資産を上回る場合は不足額を表示し、負の面積を作らない", () => {
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 100_000_000 });
    const guide = document.querySelector('.bs-financial-tax-guide') as HTMLElement;
    expect(document.querySelector('.bs-financial-tax-formula')?.textContent).toContain("9,000万円−1億300万円＝△1,300万円");
    expect(guide.style.height).toBe("0%");
    expect(guide.querySelector('.bs-financial-tax-bar')).toBeNull();
    expect(document.querySelector('.bs-financial-tax-line')).toBeNull();
    expect(document.querySelector('.bs-financial-tax-connector')).toBeNull();
    expect(document.querySelector('.bs-detail-comparison-row')).toBeNull();
  });
  it("死亡給付金が未入力の明細があるときだけ、税金ありB/Sで注意書きを出す", () => {
    renderPanel("with-tax", { deemedBenefitMissingCount: 2 });
    expect(screen.getByText(/未入力の明細/).textContent).toContain("2件");
    cleanup();
    renderPanel("without-tax", { deemedBenefitMissingCount: 2 });
    expect(screen.queryByText(/未入力の明細/)).toBeNull();
  });

  it("個人保証はB/S外として注記に出す", () => {
    renderPanel("without-tax");
    expect(screen.getByText(/個人保証残高/).textContent).toContain("1億円");
  });
});

describe("BalanceScenarioActions", () => {
  const renderActions = (overrides: Partial<Parameters<typeof BalanceScenarioActions>[0]> = {}) => render(<BalanceScenarioActions
    taxIncluded={false}
    isCurrent
    taxApiStatus="idle"
    taxState="none"
    inheritanceTax={0}
    onSelectScenario={() => {}}
    onCalculateTax={() => {}}
    onOpenForecast={() => {}}
    {...overrides}
  />);

  it("選択中のシナリオを aria-pressed で示す", () => {
    renderActions({ taxIncluded: true });
    const group = screen.getByRole("group", { name: "貸借対照表の表示パターン" });
    expect(within(group).getByText("税金なし").closest("button")?.getAttribute("aria-pressed")).toBe("false");
    expect(within(group).getByText("税金あり").closest("button")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("税金なしを見ているときも、相続税の状態と計算・入力のボタンを出す", () => {
    renderActions({ taxIncluded: false });
    expect(screen.getByText("相続税は未計算")).toBeTruthy();
    expect(screen.getByText("相続税を計算")).toBeTruthy();
    expect(screen.getByText("税金を入力")).toBeTruthy();
  });

  it("計算済みなら税額を出し、計算ボタンは出さない", () => {
    renderActions({ taxState: "calculated", inheritanceTax: 12_000_000 });
    expect(screen.getByText("相続税 1,200万円")).toBeTruthy();
    expect(screen.queryByText("相続税を計算")).toBeNull();
    expect(screen.queryByText("再計算")).toBeNull();
    expect(screen.getByText("税金を入力")).toBeTruthy();
  });

  it("前提が変わったら再計算を、手入力なら手入力の税額と計算を出す", () => {
    renderActions({ taxState: "stale", inheritanceTax: 12_000_000 });
    expect(screen.getByText("相続税の再計算が必要")).toBeTruthy();
    expect(screen.getByText("再計算")).toBeTruthy();
    cleanup();
    renderActions({ taxState: "manual", inheritanceTax: 12_000_000 });
    expect(screen.getByText("相続税 1,200万円（手入力）")).toBeTruthy();
    expect(screen.getByText("相続税を計算")).toBeTruthy();
  });

  it("税金ありの現在年度では税金の操作ボタンを出す", () => {
    renderActions({ taxIncluded: true });
    expect(screen.getByText("相続税を計算")).toBeTruthy();
    expect(screen.getByText("税金を入力")).toBeTruthy();
  });

  it("過去年度では税金の操作ボタンを出さない", () => {
    renderActions({ taxIncluded: true, isCurrent: false });
    expect(screen.queryByText("相続税を計算")).toBeNull();
    expect(screen.queryByText("税金を入力")).toBeNull();
  });

  it("計算中は計算ボタンを押せなくする", () => {
    renderActions({ taxIncluded: true, taxApiStatus: "loading" });
    expect((screen.getByText("計算中").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });
});


it("印刷2ページ目は左右の配置と科目を保ち、小さい区画の丸数字を1ページ目と一致させる", () => {
  renderPanel("with-tax", {}, {estimatedInheritanceTax:2_000_000,otherTaxes:1_000_000});
  const detail=document.querySelector('.bs-detail-page')!;
  expect([...detail.querySelectorAll('caption')].map(el=>el.textContent)).toEqual(['資産の部','負債・純資産の部']);
  for (const row of detail.querySelectorAll('[data-detail-key]')) {
    const mark=row.querySelector('.bs-detail-marker');
    if (!mark) continue;
    const key=row.getAttribute('data-detail-key');
    const markers=[...document.querySelectorAll<HTMLElement>('.bs-callout-marker')].filter(el=>el.dataset.calloutKey===key);
    expect(markers).toHaveLength(1);expect(markers[0].textContent).toBe(mark.textContent);
  }
  expect(detail.querySelector('[data-detail-key="taxes"]')?.textContent).toContain('①税金');
  expect(detail.querySelector('[data-detail-key="successionCosts"]')?.textContent).toContain('②承継関連費用');
});

it("贈与加算は資産側の独立区画になり、合計・純資産に贈与加算後と明示する", () => {
  const giftAdjustments={assets:[{id:'00000000-0000-4000-8000-000000000001',name:'贈与',giftDate:'2025-01-01',familyMemberId:1,regime:'CALENDAR' as const,giftValueJpy:6_000_000,additionJpy:4_000_000,note:''}],taxes:[]};
  const view=buildBalanceView({scenario:'with-tax',summary,successionAssets,loanBreakdown:loanBreakdownTotals(positions),estimatedInheritanceTax:12_000_000,otherTaxes:3_000_000,successionCosts:5_000_000,giftAdjustments});
  renderPanel('with-tax',{view});
  const gift=document.querySelector('.asset-side [data-bs-key="giftAddition"]')!;
  expect(gift.textContent).toContain('生前贈与加算額');expect(gift.textContent).toContain('400万円');
  expect(document.querySelector('.asset-side footer')?.textContent).toBe('資産合計（贈与加算含む）1億5,400万円');
  expect(document.querySelector('[data-bs-key="netWorth"]')?.textContent).toContain('純資産');
  expect(document.querySelector('[data-bs-key="netWorth"]')?.textContent).toContain('資産 ＋ 生前贈与 − 負債 − 税金等');
  expect(document.querySelector('.gift-bs-note')).toBeNull();
  expect(gift.textContent).toContain('暦年課税の加算分');
  expect(gift.textContent).toContain('相続時精算課税の加算分');
});
