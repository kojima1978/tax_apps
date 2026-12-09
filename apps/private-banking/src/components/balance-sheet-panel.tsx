"use client";

import { AlertTriangle, Calculator, LoaderCircle } from "lucide-react";
import { Fragment, ReactNode, useState } from "react";
import { PanelHeader } from "@/components/panel-header";
import { DENSE_AREA_RATIO, MICRO_AREA_RATIO, SMALL_AREA_RATIO, balanceCallouts, type BalanceView, type BsAccount } from "@/lib/balance-view";
import { compactYen, percent } from "@/lib/format";
import { taxCalcLabel, type TaxCalcStatus } from "@/lib/inheritance-tax-calculation";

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

function FinancialTaxBlock({ financial, taxes, total }: { financial: number; taxes: number; total: number }) {
  const remaining = financial - taxes;
  return <div className="bs-account financial-account bs-financial-comparison" data-bs-key="financial" style={{ height: areaHeight(financial, total) }}>
    <div className="bs-financial-comparison-title"><span>金融資産・保険資産</span><strong><BsAmount value={financial} total={total} /></strong></div>
    <div className="bs-financial-comparison-parts">
      {remaining >= 0 ? <>
        {taxes > 0 ? <div className="bs-financial-tax-part" style={{ height: areaHeight(taxes, financial) }}><span>税金相当額</span><strong>{compactYen(taxes)}</strong></div> : null}
        <div className="bs-financial-remaining-part" style={{ height: areaHeight(remaining, financial) }}><span>税金との差額</span><strong>{compactYen(remaining)}</strong></div>
      </> : <div className="bs-financial-shortfall"><span>税金に対する不足額</span><strong>{compactYen(-remaining)}</strong></div>}
    </div>
  </div>;
}

function BsAccountBlock({ account, areaTotal, amountTotal, hasCallout, printDetail, active, hover }: {
  account: BsAccount;
  areaTotal: number;
  amountTotal: number;
  hasCallout: boolean;
  printDetail: boolean;
  active: boolean;
  hover: CalloutHover;
}) {
  const className = ["bs-account", account.tone, account.items ? "grouped-account" : "", accountDensity(account.value, areaTotal), active ? "is-callout-active" : ""].filter(Boolean).join(" ");
  return <div className={className} data-bs-key={account.key} data-print-detail={printDetail ? "true" : undefined} style={{ height: areaHeight(account.value, areaTotal) }} {...(hasCallout ? hover(account.key) : {})}>
    {account.items
      ? <>
        <div className="bs-account-heading"><span>{account.label}</span><strong><BsAmount value={account.value} total={amountTotal} /></strong></div>
        <BsSubtotals items={account.items} total={amountTotal} />
      </>
      : <>
        <div><span>{account.label}</span>{account.caption ? <small className={account.captionClassName}>{account.caption}</small> : null}</div>
        <strong><BsAmount value={account.value} total={amountTotal} /></strong>
      </>}
  </div>;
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
  const callouts = balanceCallouts(view, new Set()).filter((callout) => callout.print !== null);
  // 区画・番号の印・表の下の注記のどれに触れても、対応する組をまとめて強調する。
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const hover: CalloutHover = (key) => ({ onPointerEnter: () => setActiveKey(key), onPointerLeave: () => setActiveKey(null) });
  const sides = ([
    { side: "asset", headingId: `assets-heading-${headingSuffix}`, heading: "資産の部", accounts: assetAccounts, areaTotal: displayedAssetTotal, footerLabel: view.giftAdditionJpy > 0 ? "資産合計（贈与加算含む）" : "資産合計", footerValue: displayedAssetTotal },
    { side: "funding", headingId: `funding-heading-${headingSuffix}`, heading: "負債・純資産の部", accounts: fundingAccounts, areaTotal: fundingAreaTotal, footerLabel: "負債・純資産合計", footerValue: liabilities + forecastAdjustments + displayedNetWorth },
  ] as const).map((entry) => ({ ...entry, callouts: callouts.filter((callout) => callout.side === entry.side) }));

  return <article className={`panel balance-panel print-section-balance balance-report-${headingSuffix}`}>
    <PanelHeader title={reportTitle} action={<>{action}<span className="bs-page-number">全体図　1 / 2</span></>} />
    {taxIncluded && deemedBenefitMissingCount > 0 ? <p className="insurance-data-note" role="note"><AlertTriangle />死亡保険金・死亡退職金が未入力の明細 {deemedBenefitMissingCount}件は、税金ありB/Sでは0円として計算しています。</p> : null}
    <div className="classified-bs" role="group" aria-label={`貸借対照表・${taxIncluded ? "税金あり" : "税金なし"}`}>
      {sides.map((entry) => <section key={entry.side} className={`classified-bs-side ${entry.side}-side`} aria-labelledby={entry.headingId}>
        <h4 id={entry.headingId}><span>{entry.heading}</span></h4>
        <div className="bs-account-area">
          {entry.accounts.map((account) => taxIncluded && account.key === "financial" ? <FinancialTaxBlock key={account.key} financial={account.value} taxes={view.displayedTaxes} total={displayedAssetTotal} /> : <BsAccountBlock key={account.key} account={account} areaTotal={entry.areaTotal} amountTotal={displayedAssetTotal} hasCallout={entry.callouts.some((callout) => callout.key === account.key)} printDetail={entry.callouts.some((callout) => callout.key === account.key && callout.print !== null)} active={account.key === activeKey} hover={hover} />)}
          {entry.callouts.map((callout) => <span key={callout.key} data-callout-key={callout.key} className={`bs-callout-marker${callout.key === activeKey ? " is-active" : ""}`} style={{ top: `${callout.anchor}%` }} aria-hidden="true" {...hover(callout.key)}>{calloutMark(callout.print!.no)}</span>)}
        </div>
        <footer><span>{entry.footerLabel}</span><strong>{compactYen(entry.footerValue)}</strong></footer>
      </section>)}
    </div>
    <p className="guarantee-note" role="note">※ 個人保証残高（B/S外）：<strong>{compactYen(guarantees)}</strong><span><br />※ {taxIncluded ? subtitle : "保険は解約返戻金で表示しています。"}</span></p>
    <section className="bs-detail-page" aria-label={`${reportTitle}の内訳`}>
        <header className="bs-detail-heading"><h2>{reportTitle}内訳</h2><span>内訳　2 / 2</span></header>
        <p className="bs-detail-guide">全体図と同じ左右の並び・科目名で表示しています。丸数字は全体図の同じ番号に対応しています。</p>
        <div className="bs-detail-columns">{sides.map(entry => <table key={entry.side} className="bs-detail-table"><caption>{entry.heading}</caption><thead><tr><th>科目・内訳</th><th className="number">金額</th><th className="number">構成比</th></tr></thead><tbody>{entry.accounts.map(account => {
          const mark = callouts.find(callout => callout.key === account.key)?.print;
          return <Fragment key={account.key}><tr className={`bs-detail-account-row ${account.tone}`} data-detail-key={account.key} {...hover(account.key)}><th scope="row">{mark ? <span className="bs-detail-marker">{calloutMark(mark.no)}</span> : null}{account.label}{account.caption ? <small>{account.caption}</small> : null}</th><td className="number">{compactYen(account.value)}</td><td className="number">{percentOf(account.value, displayedAssetTotal)}%</td></tr>{account.items?.map(item => <tr key={item.label} className="bs-detail-item-row"><th scope="row">{item.label}</th><td className="number">{compactYen(item.value)}</td><td className="number">{percentOf(item.value, displayedAssetTotal)}%</td></tr>)}</Fragment>;
        })}{taxIncluded && entry.side === "asset" ? <tr className="bs-detail-comparison-row"><th scope="row">金融資産・保険資産 − 税金</th><td className="number">{compactYen(view.displayedAssets.financial - view.displayedTaxes)}</td><td>参考</td></tr> : null}</tbody><tfoot><tr><th scope="row">{entry.footerLabel}（再掲）</th><td className="number" colSpan={2}>{compactYen(entry.footerValue)}</td></tr></tfoot></table>)}</div>
    </section>
  </article>;
}

export function BalanceScenarioActions({ taxIncluded, isCurrent, taxApiStatus, onSelectScenario, onCalculateTax, onOpenForecast }: {
  taxIncluded: boolean;
  isCurrent: boolean;
  taxApiStatus: TaxCalcStatus;
  onSelectScenario: (scenario: "without-tax" | "with-tax") => void;
  onCalculateTax: () => void;
  onOpenForecast: () => void;
}) {
  return <div className="balance-panel-actions">
    <div className="balance-scenario-switch" role="group" aria-label="貸借対照表の表示パターン">
      <button type="button" aria-pressed={!taxIncluded} onClick={() => onSelectScenario("without-tax")}><span>税金なし</span><small>メイン</small></button>
      <button type="button" aria-pressed={taxIncluded} onClick={() => onSelectScenario("with-tax")}><span>税金あり</span><small>サブ</small></button>
    </div>
    {/* 税金の操作は税金なしのB/Sには効かないので、税金ありを選んだときだけ出す。 */}
    {isCurrent && taxIncluded ? <>
      <button className="text-button compact tax-api-button" type="button" onClick={onCalculateTax} disabled={taxApiStatus === "loading"} aria-live="polite">{taxApiStatus === "loading" ? <LoaderCircle className="spin" /> : <Calculator />}{taxCalcLabel(taxApiStatus, false)}</button>
      <button className="text-button compact" type="button" onClick={onOpenForecast}>税金を入力</button>
    </> : null}
  </div>;
}
