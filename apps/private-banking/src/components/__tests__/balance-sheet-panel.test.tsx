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
    expect(screen.getByText("資産合計").nextElementSibling?.textContent).toBe("1億1,000万円");
  });

  it("税金ありでは保険を死亡保険金に置き換え、税金と承継関連費用を描く", () => {
    renderPanel("with-tax");
    expect(screen.getByLabelText("貸借対照表・税金あり")).toBeTruthy();
    expect(chart().getByText("生命保険（死亡保険金）")).toBeTruthy();
    expect(areaOf("税金").area).toBeTruthy();
    expect(areaOf("承継関連費用").area).toBeTruthy();
    expect(screen.getByText("資産合計").nextElementSibling?.textContent).toBe("1億5,000万円");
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

  it("面積の小さい区画は番号の印を付け、表の真下の同じ側に注記を出す", () => {
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 2_000_000, otherTaxes: 1_000_000 });
    const funding = document.querySelector(".funding-side .bs-account-area") as HTMLElement;
    expect([...funding.querySelectorAll(".bs-callout-marker")].map((marker) => marker.textContent)).toEqual(["①", "②"]);
    const notes = screen.getByRole("note", { name: "小さい区画・枠内に収まらない内訳の注記" });
    // 表の下は資産・負債純資産の2列で、注記は区画と同じ側の列に入る。
    expect(notes.previousElementSibling?.className).toBe("classified-bs");
    expect(notes.querySelector(".asset-notes")?.textContent).toBe("");
    const rows = [...notes.querySelectorAll(".funding-notes .bs-callout-note")];
    expect(rows.map((row) => row.querySelector(".bs-callout-note-head")?.textContent)).toEqual(["①税金300万円2%", "②承継関連費用500万円3.3%"]);
    // 小分類が枠に収まらない税金は、内訳を字下げして並べる。区画と同じ色の帯を出すため区画の色クラスを付ける。
    expect(within(rows[0] as HTMLElement).getByText("相続税")).toBeTruthy();
    expect(rows[0].className).toContain("tax-account");
  });

  it("注記ごとに区画の印から注記の番号へ矢印を引き、同じ側の注記は通り道をずらす", () => {
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 2_000_000, otherTaxes: 1_000_000 });
    const style = (element: Element | null | undefined, name: string) => (element as HTMLElement).style.getPropertyValue(name);
    const links = [...document.querySelectorAll(".bs-callout-link")];
    // 負債・純資産側の注記は右の余白を通る（funding-link）。装飾なので読み上げない。
    expect(links.map((link) => link.className)).toEqual(["bs-callout-link funding-link", "bs-callout-link funding-link"]);
    expect(links.every((link) => link.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(links.map((link) => [style(link, "--bs-lane"), style(link, "--bs-lanes")])).toEqual([["0", "2"], ["1", "2"]]);
    // 線の両端は、区画の印と注記の番号に付けたアンカー名で結ぶ。税金なし・ありの2枚が同じ画面（印刷）に並んでも名前が重ならないよう表の種類を含める。
    const markers = [...document.querySelectorAll(".funding-side .bs-callout-marker")];
    const notes = [...document.querySelectorAll(".funding-notes .bs-callout-note")];
    links.forEach((link, index) => {
      expect(style(link, "--bs-src")).toBe(style(markers[index], "--bs-src-anchor"));
      expect(style(link, "--bs-note")).toBe(style(notes[index], "--bs-note-anchor"));
      expect(style(link, "--bs-mark")).toBe(style(notes[index].querySelector(".bs-callout-note-head b"), "--bs-mark-anchor"));
      expect(style(link, "--bs-src")).toMatch(/^--bs-with-tax-/);
    });
  });

  it("注記が無いときは印も注記も出さない", () => {
    renderPanel("without-tax");
    expect(document.querySelector(".bs-callout-marker")).toBeNull();
    expect(screen.queryByRole("note", { name: "小さい区画・枠内に収まらない内訳の注記" })).toBeNull();
  });

  it("画面と印刷で注記の要る区画が違えば、番号と矢印を媒体ごとに出し分ける", () => {
    // 税金1,100万円は印刷では内訳2行が収まらず、画面でははみ出していない（jsdomは高さ0）。
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 8_000_000 });
    const notes = [...document.querySelectorAll(".funding-notes .bs-callout-note")];
    expect(notes.map((note) => [note.querySelector("strong")?.textContent, note.className.match(/bs-only-\w+/)?.[0] ?? "both"])).toEqual([["税金", "bs-only-print"], ["承継関連費用", "both"]]);
    // 承継関連費用は画面では①・1本目、印刷では税金に続く②・2本目。
    expect([...notes[1].querySelectorAll(".bs-callout-note-head b")].map((mark) => [mark.textContent, mark.className])).toEqual([["①", "bs-only-screen"], ["②", "bs-only-print"]]);
    const links = [...document.querySelectorAll<HTMLElement>(".bs-callout-link")];
    expect(links.map((link) => [link.className, link.style.getPropertyValue("--bs-lane"), link.style.getPropertyValue("--bs-lanes")])).toEqual([
      ["bs-callout-link funding-link bs-only-print", "0", "2"],
      ["bs-callout-link funding-link bs-only-screen", "0", "1"],
      ["bs-callout-link funding-link bs-only-print", "1", "2"],
    ]);
    expect(document.querySelector(".funding-notes .bs-callout-column-title")?.className).toBe("bs-callout-column-title");
  });

  it("注記に触れると、対応する区画と番号の印を強調する", () => {
    renderPanel("with-tax", {}, { estimatedInheritanceTax: 8_000_000 });
    // 強調が番号どうし対応していることを見るために科目で選ぶ（承継関連費用は画面では①、印刷では②）。
    const note = [...document.querySelectorAll<HTMLElement>(".bs-callout-note")].find((row) => row.textContent?.includes("承継関連費用"))!;
    fireEvent.pointerEnter(note);
    expect(areaOf("承継関連費用").area.className).toContain("is-callout-active");
    expect([...document.querySelectorAll(".bs-callout-marker.is-active")].map((marker) => marker.textContent)).toEqual(["①", "②"]);
    expect(note.className).toContain("is-active");
    fireEvent.pointerLeave(note);
    expect(areaOf("承継関連費用").area.className).not.toContain("is-callout-active");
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

  it("税金なしを選んでいるときは税金の操作ボタンを出さない", () => {
    renderActions({ taxIncluded: false });
    expect(screen.queryByText("相続税を計算")).toBeNull();
    expect(screen.queryByText("税金を入力")).toBeNull();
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
    const markers=[...document.querySelectorAll<HTMLElement>('.bs-callout-marker')].filter(el=>el.style.getPropertyValue('--bs-src-anchor')===`--bs-with-tax-${key}-src` && !el.classList.contains('bs-only-screen'));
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
