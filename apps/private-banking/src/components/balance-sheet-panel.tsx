"use client";

import { AlertTriangle, Calculator, LoaderCircle } from "lucide-react";
import { type CSSProperties, Fragment, ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PanelHeader } from "@/components/panel-header";
import { DENSE_AREA_RATIO, MICRO_AREA_RATIO, SMALL_AREA_RATIO, balanceCallouts, type BalanceView, type BsAccount, type BsCallout, type BsCalloutPlace } from "@/lib/balance-view";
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
/** 注記番号は丸数字（①〜⑳）。それを超える件数は現実には無いが、念のため括弧つき数字で出す。 */
const calloutMark = (no: number) => no <= 20 ? String.fromCharCode(0x2460 + no - 1) : `(${no})`;

type CalloutHover = (key: string) => { onPointerEnter: () => void; onPointerLeave: () => void };

/**
 * 区画の印・注記・注記の番号を CSS のアンカー（anchor-name）として名付ける。矢印（`.bs-callout-link`）は
 * この3点の位置をブラウザに解かせて引くので、画面幅・印刷の寸法が変わっても JS で測り直さずに付いてくる。
 * 税金なし・税金ありの2枚が同じ文書に並ぶ（印刷）ので、名前に B/S の別を入れて衝突させない。
 */
const calloutAnchors = (scope: string, key: string) => ({ src: `--bs-${scope}-${key}-src`, note: `--bs-${scope}-${key}-note`, mark: `--bs-${scope}-${key}-mark` });
const cssVars = (vars: Record<string, string | number>) => vars as CSSProperties;

/**
 * 注記は画面と印刷で要る・要らないが別々に決まる（balance-view.ts の balanceCallouts）。片方にしか
 * 要らない要素には `bs-only-screen` / `bs-only-print` を付けて、もう片方では出さない（globals.css）。
 */
const mediaClass = (screen: boolean, print: boolean) => screen && print ? "" : screen ? " bs-only-screen" : " bs-only-print";
const samePlace = (a: BsCalloutPlace, b: BsCalloutPlace) => a.no === b.no && a.lane === b.lane && a.lanes === b.lanes;
/** 番号・通り道が画面と印刷で同じなら要素は1つ、違えば媒体ごとに1つずつ描く。 */
function calloutVariants(callout: BsCallout): Array<{ media: string; place: BsCalloutPlace }> {
  const { screen, print } = callout;
  if (screen && print && samePlace(screen, print)) return [{ media: "", place: screen }];
  return [...(screen ? [{ media: " bs-only-screen", place: screen }] : []), ...(print ? [{ media: " bs-only-print", place: print }] : [])];
}

/**
 * 画面で内訳が区画からはみ出している区画の key。区画の高さはウィンドウの高さで変わるので、描いた後に測る
 * （下の余白だけが削れているのは字が読めるので、はみ出しに数えない）。印刷のレイアウト中は測らない
 * （印刷は balance-view.ts が紙の寸法で決める）。注記を出しても表の高さは変わらないので、測り直しが循環しない。
 */
function useScreenClippedAccounts(view: BalanceView) {
  const ref = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState<ReadonlySet<string>>(() => new Set());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      if (window.matchMedia?.("print").matches) return;
      const keys = [...root.querySelectorAll<HTMLElement>(".bs-account.grouped-account[data-bs-key]")]
        .filter((account) => account.scrollHeight - parseFloat(getComputedStyle(account).paddingBottom) > account.clientHeight + 1)
        .map((account) => account.dataset.bsKey!);
      setClipped((current) => keys.length === current.size && keys.every((key) => current.has(key)) ? current : new Set(keys));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    root.querySelectorAll(".bs-account").forEach((account) => observer.observe(account));
    return () => observer.disconnect();
  }, [view]);
  return [ref, clipped] as const;
}

function BsAmount({ value, total }: { value: number; total: number }) {
  return <><span className="bs-money">{compactYen(value)}</span><em className="bs-percent">{percentOf(value, total)}%</em></>;
}

function BsSubtotals({ items, total }: { items: ReadonlyArray<{ label: string; value: number }>; total: number }) {
  return <dl className="bs-subtotals">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd><BsAmount value={item.value} total={total} /></dd></div>)}</dl>;
}

/** 区画1つ。小分類つき（items）と補足文つき（caption）の2種類を同じ部品で描く。 */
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

/** 表の下の注記1件。区画と同じ色の帯・番号で対応を示し、内訳があれば字下げして並べる。 */
function BsCalloutNote({ callout, amountTotal, active, hover, anchors }: { callout: BsCallout; amountTotal: number; active: boolean; hover: CalloutHover; anchors: ReturnType<typeof calloutAnchors> }) {
  return <div className={`bs-callout-note ${callout.tone}${mediaClass(Boolean(callout.screen), Boolean(callout.print))}${active ? " is-active" : ""}`} style={cssVars({ "--bs-note-anchor": anchors.note })} {...hover(callout.key)}>
    <div className="bs-callout-note-head">{calloutVariants(callout).map(({ media, place }) => <b key={media} className={media.trim() || undefined} style={cssVars({ "--bs-mark-anchor": anchors.mark })}>{calloutMark(place.no)}</b>)}<strong>{callout.label}</strong><span className="bs-callout-note-amount"><BsAmount value={callout.value} total={amountTotal} /></span></div>
    {callout.items.length > 0 ? <BsSubtotals items={callout.items} total={amountTotal} /> : null}
  </div>;
}

/**
 * 貸借対照表1枚。区画の高さは金額比そのままなので、表示値の計算は `buildBalanceView` に寄せ、
 * ここは受け取った数値を描くだけにしている（税金なし・税金ありの2枚を同じ部品で出す）。
 * 区画の中で字が読めない区画（面積が小さい・内訳がはみ出す）だけ、区画に番号の印を付け、表の真下の同じ側へ注記を並べて補う。
 * 印から注記へは余白を通る矢印を引いて、どの区画の内訳かをたどれるようにする
 * （資産の部は左の余白、負債・純資産の部は右の余白。印も同じ側の端に置く）。
 */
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
  const [bsRef, screenClipped] = useScreenClippedAccounts(view);
  const callouts = useMemo(() => balanceCallouts(view, screenClipped), [view, screenClipped]);
  // 区画・番号の印・表の下の注記のどれに触れても、対応する組をまとめて強調する。
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const hover: CalloutHover = (key) => ({ onPointerEnter: () => setActiveKey(key), onPointerLeave: () => setActiveKey(null) });
  const sides = ([
    { side: "asset", headingId: `assets-heading-${headingSuffix}`, heading: "資産の部", accounts: assetAccounts, areaTotal: displayedAssetTotal, footerLabel: view.giftAdditionJpy > 0 ? "資産合計（贈与加算含む）" : "資産合計", footerValue: displayedAssetTotal },
    { side: "funding", headingId: `funding-heading-${headingSuffix}`, heading: "負債・純資産の部", accounts: fundingAccounts, areaTotal: fundingAreaTotal, footerLabel: "負債・純資産合計", footerValue: liabilities + forecastAdjustments + displayedNetWorth },
  ] as const).map((entry) => ({ ...entry, callouts: callouts.filter((callout) => callout.side === entry.side) }));

  return <article className={`panel balance-panel print-section-balance balance-report-${headingSuffix}`}>
    <PanelHeader title={`貸借対照表（${taxIncluded ? "税金あり" : "税金なし"}）`} subtitle={subtitle} action={action} />
    <p className="bs-page-guide bs-only-print">全体図　1 / 2　｜　区画の丸数字は、次ページの同じ番号・科目名の内訳に対応しています。</p>
    {taxIncluded && deemedBenefitMissingCount > 0 ? <p className="insurance-data-note" role="note"><AlertTriangle />死亡保険金・死亡退職金が未入力の明細 {deemedBenefitMissingCount}件は、税金ありB/Sでは0円として計算しています。</p> : null}
    <div ref={bsRef} className="classified-bs" role="group" aria-label={`貸借対照表・${taxIncluded ? "税金あり" : "税金なし"}`}>
      {sides.map((entry) => <section key={entry.side} className={`classified-bs-side ${entry.side}-side`} aria-labelledby={entry.headingId}>
        <h4 id={entry.headingId}><span>{entry.heading}</span></h4>
        <div className="bs-account-area">
          {entry.accounts.map((account) => <BsAccountBlock key={account.key} account={account} areaTotal={entry.areaTotal} amountTotal={displayedAssetTotal} hasCallout={entry.callouts.some((callout) => callout.key === account.key)} printDetail={entry.callouts.some((callout) => callout.key === account.key && callout.print !== null)} active={account.key === activeKey} hover={hover} />)}
          {entry.callouts.flatMap((callout) => calloutVariants(callout).map(({ media, place }) => <span key={`${callout.key}${media}`} className={`bs-callout-marker${media}${callout.key === activeKey ? " is-active" : ""}`} style={cssVars({ top: `${callout.anchor}%`, "--bs-src-anchor": calloutAnchors(headingSuffix, callout.key).src })} aria-hidden="true" {...hover(callout.key)}>{calloutMark(place.no)}</span>))}
        </div>
        <footer><span>{entry.footerLabel}</span><strong>{compactYen(entry.footerValue)}</strong></footer>
      </section>)}
    </div>
    {callouts.length > 0 ? <div className={`bs-callout-notes${mediaClass(callouts.some((callout) => callout.screen), callouts.some((callout) => callout.print))}`} role="note" aria-label="小さい区画・枠内に収まらない内訳の注記">
      {sides.map((entry) => <div key={entry.side} className={`bs-callout-column ${entry.side}-notes`}>
        {entry.callouts.length > 0 ? <>
          <span className={`bs-callout-column-title${mediaClass(entry.callouts.some((callout) => callout.screen), entry.callouts.some((callout) => callout.print))}`}>{entry.heading}</span>
          {entry.callouts.map((callout) => <BsCalloutNote key={callout.key} callout={callout} amountTotal={displayedAssetTotal} active={callout.key === activeKey} hover={hover} anchors={calloutAnchors(headingSuffix, callout.key)} />)}
        </> : null}
      </div>)}
    </div> : null}
    {/* 矢印は表と注記の両方より後ろに置く（アンカーは先に配置が決まった要素しか参照できない）。
        何本目か（--bs-lane）で余白の中の通り道をずらし、同じ側に注記が重なっても線が重ならないようにする。
        何本目かは画面と印刷で注記の数が違えば変わるので、媒体ごとに振ってある。 */}
    {sides.flatMap((entry) => entry.callouts.flatMap((callout) => calloutVariants(callout).map(({ media, place }) => {
      const anchors = calloutAnchors(headingSuffix, callout.key);
      return <span key={`link-${callout.key}${media}`} className={`bs-callout-link ${entry.side}-link${media}${callout.key === activeKey ? " is-active" : ""}`} style={cssVars({ "--bs-src": anchors.src, "--bs-note": anchors.note, "--bs-mark": anchors.mark, "--bs-lane": place.lane, "--bs-lanes": place.lanes })} aria-hidden="true" />;
    })))}
    <p className="guarantee-note" role="note">※ 個人保証残高（B/S外）：<strong>{compactYen(guarantees)}</strong></p>
    <section className="bs-detail-page" aria-label={`貸借対照表（${taxIncluded ? "税金あり" : "税金なし"}）の内訳`}>
      <div className="bs-only-print">
        <header className="bs-detail-heading"><h2>貸借対照表（{taxIncluded ? "税金あり" : "税金なし"}）内訳</h2><span>内訳　2 / 2</span></header>
        <p className="bs-detail-guide">前ページと同じ左右の並び・科目名・色で表示しています。丸数字が付いた項目は、前ページの小さな区画の補足です。</p>
        <div className="bs-detail-columns">{sides.map(entry => <table key={entry.side} className="bs-detail-table"><caption>{entry.heading}</caption><thead><tr><th>科目・内訳</th><th className="number">金額</th><th className="number">構成比</th></tr></thead><tbody>{entry.accounts.map(account => {
          const mark = callouts.find(callout => callout.key === account.key)?.print;
          return <Fragment key={account.key}><tr className={`bs-detail-account-row ${account.tone}`} data-detail-key={account.key}><th scope="row">{mark ? <span className="bs-detail-marker">{calloutMark(mark.no)}</span> : null}{account.label}{account.caption ? <small>{account.caption}</small> : null}</th><td className="number">{compactYen(account.value)}</td><td className="number">{percentOf(account.value, displayedAssetTotal)}%</td></tr>{account.items?.map(item => <tr key={item.label} className="bs-detail-item-row"><th scope="row">{item.label}</th><td className="number">{compactYen(item.value)}</td><td className="number">{percentOf(item.value, displayedAssetTotal)}%</td></tr>)}</Fragment>;
        })}</tbody><tfoot><tr><th scope="row">{entry.footerLabel}（再掲）</th><td className="number" colSpan={2}>{compactYen(entry.footerValue)}</td></tr></tfoot></table>)}</div>
      </div>
    {view.giftTaxAdjustments ? <section className="gift-bs-note" aria-label="生前贈与・贈与税の調整"><h3>生前贈与・贈与税の調整</h3><dl>
      <div><dt>贈与加算額（税額計算用）</dt><dd>{compactYen(view.giftTaxAdjustments.additionJpy)}</dd></div>
      <div><dt>控除対象贈与税額（登録額）</dt><dd>{compactYen(view.giftTaxAdjustments.registeredTaxCreditJpy)}</dd></div>
      <div><dt>暦年贈与税額控除（適用額）</dt><dd>{view.giftTaxAdjustments.calendarCreditJpy === null ? "未計算" : compactYen(view.giftTaxAdjustments.calendarCreditJpy)}</dd></div>
      <div><dt>精算課税の控除（適用額）</dt><dd>{view.giftTaxAdjustments.settlementCreditJpy === null ? "未計算" : compactYen(view.giftTaxAdjustments.settlementCreditJpy)}</dd></div>
      <div><dt>精算課税の還付額</dt><dd>{view.giftTaxAdjustments.refundJpy === null ? "未計算" : compactYen(view.giftTaxAdjustments.refundJpy)}</dd></div>
    </dl><p>{view.giftTaxAdjustments.calculated ? "控除適用額は相続税に反映済みです。" : "贈与記録を反映するには相続税を再計算してください。"}税金ありB/Sの資産合計・純資産には贈与加算額を含めています。贈与済みの金額は分割対象外です。還付額は予定額の表示です。</p></section> : null}
    </section>
  </article>;
}

/** 貸借対照表パネルのヘッダー右側。シナリオ切替と、税金ありを見ている現在年度だけ出す税金の操作をまとめる。 */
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
