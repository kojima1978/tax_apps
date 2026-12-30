"use client";

import { AlertTriangle, Calculator } from "lucide-react";
import Link from "next/link";
import { CSSProperties, Fragment, ReactNode, useState } from "react";
import { PanelHeader } from "@/components/panel-header";
import { DENSE_AREA_RATIO, MICRO_AREA_RATIO, SMALL_AREA_RATIO, balanceCallouts, type BalanceView, type BsAccount } from "@/lib/balance-view";
import { compactYen, percent } from "@/lib/format";
import { type BalanceTaxState } from "@/lib/inheritance-tax-calculation";

const areaHeight = (value: number, total: number) => `${Math.abs(value) / Math.max(total, 1) * 100}%`;
// 密度の境目は balance-view.ts と共有する。あちらは印刷で「内訳が枠に収まるか」をこのクラスごとの
// 寸法で判定しているので、境目が片方だけ動くと注記が出る区画と詰まる区画がずれる。
const accountDensity = (value: number, total: number) => {
  const ratio = Math.abs(value) / Math.max(total, 1);
  if (ratio < MICRO_AREA_RATIO) return "micro-account";
  if (ratio < SMALL_AREA_RATIO) return "compact-account";
  return ratio < DENSE_AREA_RATIO ? "dense-account" : "";
};
const percentOf = (value: number, total: number) => percent.format(value / Math.max(total, 1) * 100);
const calloutMark = (no: number) => no <= 20 ? String.fromCharCode(0x2460 + no - 1) : `(${no})`;

type CalloutHover = (key: string) => { onPointerEnter: () => void; onPointerLeave: () => void };

function BsAmount({ value, total }: { value: number; total: number }) {
  return <><span className="bs-money">{compactYen(value)}</span><em className="bs-percent">{percentOf(value, total)}%</em></>;
}

function BsSubtotals({ items, total }: { items: ReadonlyArray<{ label: string; value: number }>; total: number }) {
  return <dl className="bs-subtotals">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd><BsAmount value={item.value} total={total} /></dd></div>)}</dl>;
}

function BsAccountBlock({ account, areaTotal, amountTotal, hasCallout, active, hover, taxLineRatio }: {
  account: BsAccount;
  areaTotal: number;
  amountTotal: number;
  hasCallout: boolean;
  active: boolean;
  hover: CalloutHover;
  taxLineRatio?: number;
}) {
  const className = ["bs-account", account.tone, account.items ? "grouped-account" : "", accountDensity(account.value, areaTotal), active ? "is-callout-active" : ""].filter(Boolean).join(" ");
  return <div className={className} data-bs-key={account.key} data-print-detail={hasCallout ? "true" : undefined} style={{ height: areaHeight(account.value, areaTotal) }} {...(hasCallout ? hover(account.key) : {})}>
    {account.items
      ? <>
        <div className="bs-account-heading"><span>{account.label}</span><strong><BsAmount value={account.value} total={amountTotal} /></strong></div>
        <BsSubtotals items={account.items} total={amountTotal} />
      </>
      : <>
        <div><span>{account.label}</span>{account.caption ? <small className={account.captionClassName}>{account.caption}</small> : null}</div>
        <strong><BsAmount value={account.value} total={amountTotal} /></strong>
      </>}
    {taxLineRatio !== undefined ? <span className="bs-financial-tax-line" style={{ top: `${taxLineRatio * 100}%` }} aria-hidden="true" /> : null}
  </div>;
}

function FinancialTaxGuide({ financial, taxes, total }: { financial: number; taxes: number; total: number }) {
  const remaining = financial - taxes;
  return <><div className="bs-financial-tax-guide" aria-hidden="true" style={{ top: areaHeight(Math.min(financial, taxes), total), height: remaining > 0 ? areaHeight(remaining, total) : "0%" }}>
    {remaining > 0 ? <span className="bs-financial-tax-bar" /> : null}
  </div>{remaining > 0 ? <span className="bs-financial-tax-connector" style={{ top: areaHeight((financial + taxes) / 2, total) }} aria-hidden="true" /> : null}</>;
}

export function BalanceSheetPanel({ view, headingSuffix, subtitle, liabilities, guarantees, deemedBenefitMissingCount, action }: {
  view: BalanceView;
  headingSuffix: string;
  subtitle: string;
  liabilities: number;
  guarantees: number;
  deemedBenefitMissingCount: number;
  action?: ReactNode;
}) {
  const { taxIncluded, assetAccounts, fundingAccounts, displayedAssetTotal, forecastAdjustments, displayedNetWorth, fundingAreaTotal } = view;
  const reportTitle = `貸借対照表（${taxIncluded ? "相続時／相続税を含む" : "現状／相続税を含まない"}）`;
  const callouts = balanceCallouts(view);
  const financialRemainder = view.displayedAssets.financial - view.displayedTaxes;
  // 区画・番号の印・内訳ページの行のどれに触れても、対応する組をまとめて強調する。
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const hover: CalloutHover = (key) => ({ onPointerEnter: () => setActiveKey(key), onPointerLeave: () => setActiveKey(null) });
  const sides = ([
    { side: "asset", headingId: `assets-heading-${headingSuffix}`, heading: "資産の部", accounts: assetAccounts, areaTotal: displayedAssetTotal, footerLabel: view.giftAdditionJpy > 0 ? "資産合計（贈与加算含む）" : "資産合計", footerValue: displayedAssetTotal },
    { side: "funding", headingId: `funding-heading-${headingSuffix}`, heading: "負債・純資産の部", accounts: fundingAccounts, areaTotal: fundingAreaTotal, footerLabel: "負債・純資産合計", footerValue: liabilities + forecastAdjustments + displayedNetWorth },
  ] as const).map((entry) => ({ ...entry, callouts: callouts.filter((callout) => callout.side === entry.side) }));

  return <article className={`panel balance-panel print-section-balance balance-report-${headingSuffix}`}>
    <PanelHeader title={reportTitle} action={<>{action}<span className="bs-page-number">金額の大きさを面積で比較　1 / 2</span></>} />
    {taxIncluded && deemedBenefitMissingCount > 0 ? <p className="insurance-data-note" role="note"><AlertTriangle />死亡保険金・死亡退職金が未入力の明細 {deemedBenefitMissingCount}件は、税金ありB/Sでは0円として計算しています。</p> : null}
    <div className="classified-bs" role="group" aria-label={`貸借対照表・${taxIncluded ? "税金あり" : "税金なし"}`}>
      {sides.map((entry) => <section key={entry.side} className={`classified-bs-side ${entry.side}-side`} aria-labelledby={entry.headingId}>
        <h4 id={entry.headingId}><span>{entry.heading}</span></h4>
        <div className="bs-account-area">
          {entry.accounts.map((account) => <BsAccountBlock key={account.key} account={account} areaTotal={entry.areaTotal} amountTotal={displayedAssetTotal} hasCallout={entry.callouts.some((callout) => callout.key === account.key)} active={account.key === activeKey} hover={hover} taxLineRatio={taxIncluded && account.key === "financial" && account.value > 0 && view.displayedTaxes <= account.value ? view.displayedTaxes / account.value : undefined} />)}
          {taxIncluded && entry.side === "asset" ? <FinancialTaxGuide financial={view.displayedAssets.financial} taxes={view.displayedTaxes} total={displayedAssetTotal} /> : null}
          {entry.callouts.map((callout) => <span key={callout.key} data-callout-key={callout.key} className={`bs-callout-marker${callout.key === activeKey ? " is-active" : ""}`} style={{ top: `${callout.anchor}%`, "--bs-marker-lane": callout.lane } as CSSProperties} aria-hidden="true" {...hover(callout.key)}>{calloutMark(callout.no)}</span>)}
        </div>
        <footer><span>{entry.footerLabel}</span><strong>{compactYen(entry.footerValue)}</strong></footer>
      </section>)}
    </div>
    <div className="bs-bottom-notes">
      <p className="bs-valuation-note">※ {taxIncluded ? subtitle : "保険は解約返戻金で表示しています。"}</p>
      {taxIncluded ? <p className="bs-financial-tax-formula" role="note" aria-label="金融資産・保険資産と税金の差額"><span>{compactYen(view.displayedAssets.financial)}</span><span>−</span><span>{compactYen(view.displayedTaxes)}</span><span>＝</span><strong>{compactYen(financialRemainder)}</strong></p> : null}
      <p className="guarantee-note" role="note">※ 個人保証残高（B/S外）：<strong>{compactYen(guarantees)}</strong></p>
      <span className="bs-detail-link-note">内訳は次ページをご覧ください。</span>
    </div>
    <section className="bs-detail-page" aria-label={`${reportTitle}の内訳`}>
        <header className="bs-detail-heading"><h2>{reportTitle}内訳</h2><span>内訳　2 / 2</span></header>
        <p className="bs-detail-guide">全体図と同じ左右の並び・科目名で表示しています。丸数字は全体図の同じ番号に対応しています。</p>
        <div className="bs-detail-columns">{sides.map(entry => <table key={entry.side} className="bs-detail-table"><caption>{entry.heading}</caption><thead><tr><th>科目・内訳</th><th className="number">金額</th><th className="number">構成比</th></tr></thead><tbody>{entry.accounts.map(account => {
          const mark = callouts.find(callout => callout.key === account.key);
          return <Fragment key={account.key}><tr className={`bs-detail-account-row ${account.tone}`} data-detail-key={account.key} {...hover(account.key)}><th scope="row">{mark ? <span className="bs-detail-marker">{calloutMark(mark.no)}</span> : null}{account.label}{account.caption ? <small>{account.caption}</small> : null}</th><td className="number">{compactYen(account.value)}</td><td className="number">{percentOf(account.value, displayedAssetTotal)}%</td></tr>{account.items?.map(item => <tr key={item.label} className="bs-detail-item-row"><th scope="row">{item.label}</th><td className="number">{compactYen(item.value)}</td><td className="number">{percentOf(item.value, displayedAssetTotal)}%</td></tr>)}</Fragment>;
        })}</tbody><tfoot><tr><th scope="row">{entry.footerLabel}</th><td className="number" colSpan={2}>{compactYen(entry.footerValue)}</td></tr></tfoot></table>)}</div>
    </section>
  </article>;
}

const TAX_LINK_LABELS: Record<BalanceTaxState, string> = {
  none: "相続税の概算で計算",
  manual: "相続税の概算で計算",
  stale: "相続税の概算で再計算",
  calculated: "相続税の概算を見る",
};

/** 「税金あり」のボタンに出す一言。押す前から、相続税が計算済みか・いくらかが分かるようにする。 */
function taxStateCaption(state: BalanceTaxState, inheritanceTax: number) {
  if (state === "none") return "相続税は未計算";
  if (state === "stale") return "相続税の再計算が必要";
  return `相続税 ${compactYen(inheritanceTax)}${state === "manual" ? "（手入力）" : ""}`;
}

export function BalanceScenarioActions({ taxIncluded, isCurrent, taxState, inheritanceTax, taxHref, onSelectScenario, onOpenForecast }: {
  taxIncluded: boolean;
  isCurrent: boolean;
  taxState: BalanceTaxState;
  inheritanceTax: number;
  /** 同じ年度の「相続税の概算」。計算はそちらでだけ行う。 */
  taxHref: string;
  onSelectScenario: (scenario: "without-tax" | "with-tax") => void;
  onOpenForecast: () => void;
}) {
  return <div className="balance-panel-actions">
    <div className="balance-scenario-switch" role="group" aria-label="貸借対照表の表示パターン">
      <button type="button" aria-pressed={!taxIncluded} onClick={() => onSelectScenario("without-tax")}><span>税金なし</span><small>現在の価値</small></button>
      <button type="button" aria-pressed={taxIncluded} onClick={() => onSelectScenario("with-tax")}><span>税金あり</span><small className={taxState === "none" || taxState === "stale" ? "needs-calculation" : undefined}>{taxStateCaption(taxState, inheritanceTax)}</small></button>
    </div>
    {/* 相続税の計算は「相続税の概算」の画面に一本化し、ここからは案内だけを出す。どちらの表を見ていても出す
        （税金ありを選んだときだけにしていたころは、計算できること自体に気付けなかった）。 */}
    <Link className="text-button compact tax-link-button" href={taxHref}><Calculator />{TAX_LINK_LABELS[taxState]}</Link>
    {isCurrent ? <button className="text-button compact" type="button" onClick={onOpenForecast}>税金を入力</button> : null}
  </div>;
}
