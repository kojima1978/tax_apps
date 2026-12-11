"use client";

import { giftRegimes } from "@/lib/gift-adjustments";
import { benefitMember } from "@/lib/benefit-recipients";
import { buildGiftTaxReferenceRows, buildPositionTaxableValue, type GiftTaxReference } from "@/lib/position-tax-burden";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { List, Save, Scale, Search, UsersRound } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { CommaNumberInput } from "@/components/form-fields";
import { type Position, type PositionSection, type Snapshot, positionSection, middleClassification, propertyTypeOf, deemedConfig, deemedAllocations, deemedBenefitJpy, hasDeemedBenefit, splitBenefit, categoryLabels, fractionTotal, ownershipFraction, smallLotTypeOptions, loanCategories, sectionLabels } from "@/lib/portfolio-view";
import { comparePositionClassification } from "@/lib/position-order";
import { legalHeirNames, type FamilyMember } from "@/lib/family";
import { matchesSearchTerms, searchTerms } from "@/lib/clients";
import { yenNumber, triangleYenNumber, valuationNumber } from "@/lib/format";
import { positionAllocationAmounts, positionAllocationLabel, positionCaption, positionDetailFields, positionKeyInfo } from "@/lib/position-display";
import { positionPrintSize } from "@/lib/position-print-size";
import { estimateSmallLotReduction, smallLotSharedLimitNote } from "@/lib/small-lot-valuation";
import { ScrollRegion } from "@/components/scroll-region";
import { CarryoverBadge } from "@/components/carryover-badge";
import { type CarriedOverPositions } from "@/lib/position-trend";

type AllocationPayload = { positionId: number; amounts: Array<{ familyMemberId: number; amountJpy: number }> };
type AllocationSummary = { amountJpy: number };
type AllocationFocusTarget = { positionId: number; familyMemberId?: number };

const giftYearFormat = new Intl.DateTimeFormat("ja-JP-u-ca-japanese", { era: "narrow", year: "numeric", timeZone: "UTC" });
function giftYearLabel(year: number) {
  const parts = giftYearFormat.formatToParts(new Date(Date.UTC(year, 11, 31)));
  const era = parts.find(part => part.type === "era")?.value ?? "";
  const eraYear = parts.find(part => part.type === "year")?.value ?? "";
  return `${year}年（${era}${(eraYear === "元" ? "1" : eraYear).padStart(2, "0")}年）`;
}

const sectionMeta: Record<PositionSection, { label: string; order: number }> = {
  ASSET: { label: "資産の部", order: 0 },
  LIABILITY: { label: "負債の部", order: 1 },
  CONTINGENT: { label: "偶発債務（B/S外）", order: 2 },
};

function MiddleClassificationBadge({ position }: { position: Position }) {
  const classification = middleClassification(position);
  return <span className={`position-section-badge section-${positionSection(position)}`}>{classification === "金融資産・保険資産" ? <><span className="position-classification-line">金融資産</span><span className="position-classification-line">保険資産</span></> : classification === "事業関連資産" ? <><span className="position-classification-line">事業関連</span><span className="position-classification-line">資産</span></> : classification === "債務・葬儀費用等" ? <><span className="position-classification-line">債務・葬儀</span><span className="position-classification-line">費用等</span></> : classification}</span>;
}

function PositionSectionHeading({ rows, index, familyCount, withActions = false }: { rows: Position[]; index: number; familyCount: number; withActions?: boolean }) {
  const section = positionSection(rows[index]);
  if (index > 0 && positionSection(rows[index - 1]) === section) return null;
  return <tbody className="position-summary-section-heading" data-section={section}><tr><th colSpan={familyCount + 6} scope="rowgroup"><span>{sectionMeta[section].label}</span></th>{withActions ? <td className="position-summary-action-column" aria-hidden="true" /> : null}</tr></tbody>;
}

const summaryExcludedLabels = new Set(["科目", "土地・建物", "取得者", "負担者", "負担予定者", "所在地・金融機関等", "保管・所在場所", "受取人・取り分", "メモ"]);
const summaryTypeLabels = new Set(["預金種類", "証券種類", "資産種類", "事業名", "保険種類", "退職金制度", "建物種類", "地目"]);
const comparableSummaryText = (text: string) => text.normalize("NFKC").replace(/[\s・/():,、-]/g, "").toLowerCase();

function summaryFieldPriority(position: Position) {
  if (position.category === "DEPOSIT") return ["預金種類", "支店", "口座番号（末尾）", "満期日"];
  if (position.category === "SECURITIES") return ["証券種類", "銘柄コード", "株数・口数", "単価"];
  if (position.category === "PRIVATE_SHARES") return ["株数・口数", "単価"];
  if (["INSURANCE", "INSURANCE_RIGHTS"].includes(position.category)) return ["保険種類", "証券番号", "被保険者"];
  if (position.category === "RETIREMENT_ALLOWANCE") return ["退職金制度"];
  if (position.category === "BUSINESS_ASSETS") return ["資産種類", "事業名", "単価"];
  if (position.category === "COLLECTIBLES") return ["資産種類", "単価"];
  const propertyType = propertyTypeOf(position);
  if (propertyType === "BUILDING") return ["建物種類", "床面積", "持分"];
  if (propertyType === "LAND") return ["地目", "土地面積", "持分", "小規模宅地等の区分"];
  return ["資産種類", "事業名", "外貨金額", "円換算レート", "メモ"];
}

function positionSupplement(position: Position) {
  if (position.category === "SECURITIES") return position.currency === "JPY" && position.assetDetails?.securityCode ? [position.assetDetails.securityCode] : [];
  if (position.category === "RETIREMENT_ALLOWANCE") return [];
  if (propertyTypeOf(position) === "BUILDING") {
    const fields = positionDetailFields(position);
    const floorArea = fields.find(([label]) => label === "床面積")?.[1];
    return [`床面積：${floorArea ?? "未登録"}`, ...fields
      .filter(([label]) => label === "固定資産税評価額")
      .map(([label, value]) => `${label}：${value}`)];
  }
  if (["INSURANCE", "INSURANCE_RIGHTS"].includes(position.category)) return positionDetailFields(position)
    .filter(([label]) => ["保険種類", "証券番号"].includes(label))
    .map(([label, value]) => `${label}：${value}`);
  const config = deemedConfig(position);
  const excluded = new Set(summaryExcludedLabels);
  const reference = positionReferenceInfo(position);
  reference.sourceLabels.forEach((label) => excluded.add(label));
  if (config) { excluded.add(config.surrenderLabel); excluded.add(config.label); excluded.add("被保険者"); }
  const displayedValues = new Set([position.name, positionKeyInfo(position), positionCaption(position)]
    .flatMap(text => [text, ...text.split(/[・\s/:\-]+/)])
    .map(comparableSummaryText));
  const fields = positionDetailFields(position).filter(([label, value]) => !excluded.has(label)
    && (position.category !== "PRIVATE_SHARES" || ["株数・口数", "単価"].includes(label))
    && !(summaryTypeLabels.has(label) && displayedValues.has(comparableSummaryText(value))));
  const priorities = summaryFieldPriority(position);
  const rank = new Map(priorities.map((label, index) => [label, index]));
  return fields
    .map(([label, value], index) => ({ label, value, index, rank: rank.get(label) ?? priorities.length + index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, 2)
    .map(({ label, value }) => position.category === "PRIVATE_SHARES" && label === "株数・口数" ? `株数：${value}株` : `${label}：${value}`);
}

function PositionSupplement({ position }: { position: Position }) {
  const lines = positionSupplement(position);
  if (lines.length === 0) return null;
  return <div className={`position-summary-supplement${propertyTypeOf(position) ? " position-summary-property-supplement" : ""}`} title={lines.join(" / ")}>{lines.map((line) => <span key={line}>{line}</span>)}</div>;
}

function PositionSubjectHeading({ position }: { position: Position }) {
  const retirement = position.category === "RETIREMENT_ALLOWANCE";
  const name = retirement ? position.institution : position.name;
  return <><span className="position-summary-caption">{positionCaption(position)}</span><span className="position-summary-title"><strong>{name || (retirement ? "勤務先未登録" : "名称未登録")}</strong></span></>;
}

/** 一覧で比較する主金額。保険・退職金は相続時に受け取る給付額、それ以外は現在の評価額。 */
function primaryAmount(position: Position) {
  const config = deemedConfig(position);
  if (!config) return { label: "評価額", valueJpy: position.valueJpy, registered: true };
  return { label: config.label, valueJpy: deemedBenefitJpy(position), registered: hasDeemedBenefit(position) };
}

function primaryAmountText(position: Position) {
  const amount = primaryAmount(position);
  return amount.registered ? yenNumber.format(amount.valueJpy) : "未登録";
}

type ReferenceInfo = { label: string; value: string; sourceLabels: string[]; lines?: Array<{ label: string; value: string }> };

function PositionPeopleInfo({ position, members }: { position: Position; members: FamilyMember[] }) {
  if (propertyTypeOf(position) === "BUILDING") {
    const location = positionKeyInfo(position).match(/^([\s\S]*?)\s+(家屋番号[\s\S]*)$/);
    if (location) return <span className="position-summary-property-location"><span>{location[1]}</span><span>{location[2]}</span></span>;
  }
  if (!["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(position.category)) return <>{positionKeyInfo(position)}</>;
  return <span className="position-summary-insurance-people"><span>受取人</span>{deemedAllocations(position).map((allocation, index) => <span key={index}>{benefitMember(allocation, members)?.name || allocation.recipient || "未設定"}（{allocation.numerator}/{allocation.denominator}）</span>)}</span>;
}

/** 主金額と対比して判断に使う情報。計算根拠ではなく、科目固有の判断材料を優先する。 */
function positionReferenceInfo(position: Position) {
  const config = deemedConfig(position);
  const details = position.assetDetails ?? {};
  const info = (label: string, value: string, sourceLabels: string[] = [label]): ReferenceInfo => ({ label, value, sourceLabels });
  if (config) return info(config.surrenderLabel, yenNumber.format(position.valueJpy));
  if (["PRIVATE_SHARES", "SECURITIES"].includes(position.category) && position.valuationQuantity !== null && position.valuationUnitPrice !== null) {
    return info("株数×単価", `${valuationNumber.format(position.valuationQuantity)}株×${valuationNumber.format(position.valuationUnitPrice)}${position.currency === "JPY" ? "円" : position.currency}`, ["株数・口数", "単価"]);
  }
  if (position.currency !== "JPY") {
    return info("外貨・換算", `${valuationNumber.format(position.originalAmount)} ${position.currency} × ${valuationNumber.format(position.fxRate)}円`, ["外貨金額", "円換算レート"]);
  }
  if (position.category === "DEPOSIT") {
    if (details.maturityDate) return info("満期日", details.maturityDate);
    if (details.accountSuffix) return info("口座番号（末尾）", details.accountSuffix);
  }
  if (position.category === "SECURITIES" && position.valuationQuantity !== null) return info("保有数量", valuationNumber.format(position.valuationQuantity), ["株数・口数"]);
  if (position.category === "INSURANCE_RIGHTS" && details.insuredPerson) return info("被保険者", details.insuredPerson);
  const propertyType = propertyTypeOf(position);
  if (propertyType) {
    const shareRegistered = position.ownershipNumerator !== null && position.ownershipDenominator !== null || position.ownershipShare !== null;
    const share = shareRegistered ? ownershipFraction(position) : "";
    const smallLot = propertyType === "LAND" && details.smallLotType && details.smallLotType !== "NONE"
      ? smallLotTypeOptions.find((option) => option.value === details.smallLotType)?.label ?? details.smallLotType
      : "";
    const parts = [{ label: "小規模宅地等", value: smallLot }, { label: "持分", value: share }].filter((item) => item.value);
    if (parts.length > 0) return { ...info(parts.map((item) => item.label).join("・"), parts.map((item) => item.value).join("／"), propertyType === "LAND" ? ["小規模宅地等の区分", "持分"] : ["持分"]), lines: parts };
  }
  if (position.category === "PRIVATE_SHARES") {
    return info("単価", position.valuationUnitPrice === null ? "未登録" : `${valuationNumber.format(position.valuationUnitPrice)}円`, ["単価", "株数・口数"]);
  }
  if (["BUSINESS_ASSETS", "COLLECTIBLES"].includes(position.category) && details.storageLocation) return info("保管・所在場所", details.storageLocation);
  if (position.category === "LOAN_RECEIVABLE" || loanCategories.includes(position.category)) {
    const terms = [
      details.repaymentDueDate ? { label: "返済期限", value: details.repaymentDueDate } : null,
      typeof details.interestRate === "number" ? { label: "利率", value: `年${valuationNumber.format(details.interestRate)}%` } : null,
    ].filter((item): item is { label: string; value: string } => item !== null);
    if (terms.length > 0) return info(terms.map((item) => item.label).join("・"), terms.map((item) => item.value).join("／"), ["返済期限", "利率"]);
    if (details.collateral) return info("担保", details.collateral);
  }
  if (position.category === "LEASE_OBLIGATION" && details.contractEndDate) return info("契約終了日", details.contractEndDate);
  if (["ACCOUNTS_PAYABLE", "FUNERAL_EXPENSES"].includes(position.category) && details.paymentDueDate) return info("支払期限", details.paymentDueDate);
  if (position.category === "DEPOSITS_RECEIVED") {
    if (details.relatedProperty) return info("対象物件", details.relatedProperty);
    if (details.returnTerms) return info("返還条件", details.returnTerms);
  }
  if (position.category === "GUARANTEE") {
    const guarantee = [
      details.principalDebtor ? { label: "主債務者", value: details.principalDebtor } : null,
      details.guaranteeExpiryDate ? { label: "保証期限", value: details.guaranteeExpiryDate } : null,
    ].filter((item): item is { label: string; value: string } => item !== null);
    if (guarantee.length > 0) return info(guarantee.map((item) => item.label).join("・"), guarantee.map((item) => item.value).join("／"), ["主債務者", "保証期限"]);
  }
  return info("参考情報", "—", []);
}

function PositionPrimaryAmount({ position, taxableAmount }: { position: Position; taxableAmount: number | null }) {
  const received = <strong aria-label={position.category === "INSURANCE" ? `生命保険金の受取金 ${primaryAmountText(position)}` : undefined}>{primaryAmountText(position)}</strong>;
  const smallLot = propertyTypeOf(position) === "LAND" && estimateSmallLotReduction(position) !== null;
  if (!smallLot && !["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(position.category)) return received;
  const taxableText = !smallLot && !hasDeemedBenefit(position) ? "未登録" : taxableAmount === null ? "未計算" : yenNumber.format(taxableAmount);
  return <div className="position-summary-benefit-amount">{received}<small aria-label={`${smallLot ? "小規模宅地等の特例適用後" : "生命保険金の課税対象"} ${taxableText}`} title={smallLot ? "明細ごとの特例適用後の評価額（概算）" : "課税対象額（非課税額控除後）"}>（{taxableText}）{smallLot ? "※" : null}</small></div>;
}

function PositionMoneyLines({ position, burden, taxableAmount }: { position: Position; burden: number | null; taxableAmount: number | null }) {
  const amount = primaryAmount(position);
  return <div className="position-summary-money-lines">
    <div><span>{amount.label}</span><PositionPrimaryAmount position={position} taxableAmount={taxableAmount} /></div>
    <div><span>相続税額</span><strong>{burden === null ? "—" : triangleYenNumber(burden)}</strong></div>
  </div>;
}

function PositionReferenceInfo({ position }: { position: Position }) {
  const details = position.assetDetails ?? {};
  const reference = positionReferenceInfo(position);
  const lines = (reference.lines ? reference.lines.map(({ label, value }) => [label, value]) : position.category === "GUARANTEE"
    ? [["主債務者", details.principalDebtor], ["保証期限", details.guaranteeExpiryDate]]
    : position.category === "LOAN_RECEIVABLE" || loanCategories.includes(position.category)
      ? [["返済期限", details.repaymentDueDate], ["利率", typeof details.interestRate === "number" ? `年${valuationNumber.format(details.interestRate)}%` : undefined]]
      : []).filter(([, value]) => value);
  if (lines.length > 0) return <span className="position-summary-reference-lines">{lines.map(([label, value]) => <span key={label}><span className="position-summary-secondary-label">{label}</span><span>{value}</span></span>)}</span>;
  if (reference.value === "—") return <>—</>;
  if (reference.label === "外貨・換算") return <span className="position-summary-fx-conversion">{reference.value}</span>;
  if (reference.label === "株数×単価") return <span className="position-summary-unit-calculation">{reference.value}</span>;
  return <><span className="position-summary-secondary-label">{reference.label}</span>{reference.value}</>;
}

function MoneyColumnHeading() {
  return <><span className="position-summary-heading-main">評価額</span><span className="position-summary-heading-sub">／相続税額</span></>;
}

function allocationSummaries(position: Position, familyMembers: FamilyMember[]) {
  const result = new Map<number, AllocationSummary>();
  const config = deemedConfig(position);
  if (config) {
    const allocations = deemedAllocations(position);
    const amounts = splitBenefit(deemedBenefitJpy(position), allocations);
    allocations.forEach((allocation, index) => {
      const member = benefitMember(allocation, familyMembers);
      if (!member) return;
      const current = result.get(member.id)?.amountJpy ?? 0;
      const amountJpy = current + (amounts[index] ?? 0);
      result.set(member.id, { amountJpy });
    });
    return result;
  }
  for (const allocation of positionAllocationAmounts(position)) {
    result.set(allocation.familyMemberId, {
      amountJpy: allocation.amountJpy,
    });
  }
  return result;
}

function allocationTaxSummaries(burden: number | null, basis: number, allocations: Map<number, AllocationSummary>) {
  const byMember = new Map<number, number>();
  if (burden === null) return { byMember, unallocatedTax: null };
  if (basis <= 0) return { byMember, unallocatedTax: burden };
  const allocated = [...allocations.values()].reduce((sum, allocation) => sum + allocation.amountJpy, 0);
  const weights = [
    ...[...allocations.entries()].map(([memberId, allocation], index) => ({ memberId, index, amount: allocation.amountJpy })),
    { memberId: null, index: allocations.size, amount: Math.max(0, basis - allocated) },
  ].filter((item) => item.amount > 0);
  const absoluteBurden = Math.abs(burden);
  const apportioned = weights.map((item) => {
    const exact = absoluteBurden * item.amount / basis;
    return { ...item, amountJpy: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  const remainder = absoluteBurden - apportioned.reduce((sum, item) => sum + item.amountJpy, 0);
  const remainderOrder = [...apportioned].sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; index < remainder; index += 1) remainderOrder[index % remainderOrder.length].amountJpy += 1;
  const sign = burden < 0 ? -1 : 1;
  let unallocatedTax = 0;
  for (const item of apportioned) {
    if (item.memberId === null) unallocatedTax = sign * item.amountJpy;
    else byMember.set(item.memberId, sign * item.amountJpy);
  }
  return { byMember, unallocatedTax };
}

function listAllocationTotals(positions: Snapshot["positions"], familyMembers: FamilyMember[], gifts: GiftTaxReference[] = []) {
  const byMember = new Map(familyMembers.map((member) => [member.id, 0]));
  let netTotal = 0;
  let unallocatedTotal = 0;
  for (const position of positions) {
    const section = positionSection(position);
    if (section === "CONTINGENT" || (section === "LIABILITY" && !position.includedInNetWorth)) continue;
    const sign = section === "LIABILITY" ? -1 : 1;
    const basis = deemedConfig(position) ? deemedBenefitJpy(position) : position.valueJpy;
    const allocations = allocationSummaries(position, familyMembers);
    const allocated = [...allocations.values()].reduce((sum, allocation) => sum + allocation.amountJpy, 0);
    netTotal += sign * basis;
    unallocatedTotal += sign * Math.max(0, basis - allocated);
    for (const member of familyMembers) {
      byMember.set(member.id, (byMember.get(member.id) ?? 0) + sign * (allocations.get(member.id)?.amountJpy ?? 0));
    }
  }
  for (const gift of gifts) {
    netTotal += gift.additionJpy;
    if (byMember.has(gift.familyMemberId)) byMember.set(gift.familyMemberId, byMember.get(gift.familyMemberId)! + gift.additionJpy);
    else unallocatedTotal += gift.additionJpy;
  }
  return { byMember, netTotal, unallocatedTotal };
}

/** 納付税額とは区別し、表示明細と同じ円単位の配分結果を縦計する。 */
function listTaxTotals(positions: Position[], familyMembers: FamilyMember[], taxBurden: (position: Position) => number | null, gifts: GiftTaxReference[] = []) {
  const byMember = new Map(familyMembers.map((member) => [member.id, 0]));
  let total = 0;
  let unallocatedTotal = 0;
  let calculatedCount = 0;
  let uncalculatedCount = 0;
  for (const position of positions) {
    const burden = taxBurden(position);
    if (burden === null) {
      if (positionSection(position) === "ASSET" || positionSection(position) === "LIABILITY" && position.includedInNetWorth) uncalculatedCount += 1;
      continue;
    }
    calculatedCount += 1;
    const basis = deemedConfig(position) ? deemedBenefitJpy(position) : position.valueJpy;
    const taxes = allocationTaxSummaries(burden, basis, allocationSummaries(position, familyMembers));
    total += burden;
    unallocatedTotal += taxes.unallocatedTax ?? 0;
    for (const member of familyMembers) {
      byMember.set(member.id, (byMember.get(member.id) ?? 0) + (taxes.byMember.get(member.id) ?? 0));
    }
  }
  for (const gift of gifts) {
    if (gift.taxJpy === null) { uncalculatedCount += 1; continue; }
    calculatedCount += 1; total += gift.taxJpy;
    if (byMember.has(gift.familyMemberId)) byMember.set(gift.familyMemberId, byMember.get(gift.familyMemberId)! + gift.taxJpy);
    else unallocatedTotal += gift.taxJpy;
  }
  return { byMember, total, unallocatedTotal, calculatedCount, uncalculatedCount };
}

function initialAllocationValues(positions: Snapshot["positions"], familyMembers: FamilyMember[]) {
  return Object.fromEntries(positions.map((position) => {
    const saved = new Map(positionAllocationAmounts(position).map((allocation) => [allocation.familyMemberId, allocation.amountJpy]));
    return [position.id, Object.fromEntries(familyMembers.map((member) => [member.id, String(saved.get(member.id) ?? "")]))];
  })) as Record<number, Record<number, string>>;
}

/** 法定相続分の端数を大きい順に1円ずつ配り、必ず評価額と一致させる。 */
function legalShareAmounts(valueJpy: number, legalHeirs: FamilyMember[]) {
  const exact = legalHeirs.map((member, index) => ({
    member,
    index,
    raw: valueJpy * member.civilShareNumerator! / member.civilShareDenominator!,
  }));
  const amounts = exact.map((item) => Math.floor(item.raw));
  const remainder = Math.round(valueJpy) - amounts.reduce((sum, amount) => sum + amount, 0);
  const order = [...exact].sort((a, b) => (b.raw - Math.floor(b.raw)) - (a.raw - Math.floor(a.raw)) || a.index - b.index);
  for (let index = 0; index < remainder; index += 1) amounts[order[index % order.length].index] += 1;
  return new Map(exact.map((item, index) => [item.member.id, amounts[index]]));
}

function AllocationMatrix({ rows, allPositions, familyMembers, saving, onSave, taxBurden, taxableValue, focusTarget }: {
  rows: Snapshot["positions"];
  allPositions: Snapshot["positions"];
  familyMembers: FamilyMember[];
  saving: boolean;
  onSave: (positions: AllocationPayload[]) => Promise<boolean>;
  taxBurden: (position: Snapshot["positions"][number]) => number | null;
  taxableValue: (position: Position) => number | null;
  focusTarget?: AllocationFocusTarget;
}) {
  const [values, setValues] = useState(() => initialAllocationValues(allPositions, familyMembers));
  const [dirtyIds, setDirtyIds] = useState<number[]>([]);
  const [bulkNotice, setBulkNotice] = useState("");
  useEffect(() => {
    if (!focusTarget) return;
    const frame = requestAnimationFrame(() => {
      const exactName = focusTarget.familyMemberId === undefined ? "" : `allocation-${focusTarget.positionId}-${focusTarget.familyMemberId}`;
      const selector = exactName ? `input[name="${exactName}"]` : `input[name^="allocation-${focusTarget.positionId}-"]`;
      const input = document.querySelector<HTMLInputElement>(selector);
      input?.scrollIntoView?.({ block: "center", inline: "center" });
      input?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusTarget]);
  const allEditablePositions = allPositions.filter((position) => !["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(position.category));
  const legalHeirs = familyMembers.filter((member) => member.acquisitionReason === "INHERITANCE" && member.relationship !== "SELF");
  const legalSharesComplete = legalHeirs.length > 0 && legalHeirs.every((member) => (member.civilShareNumerator ?? 0) > 0 && (member.civilShareDenominator ?? 0) > 0);
  const legalShareTotal = legalSharesComplete ? fractionTotal(legalHeirs.map((member) => ({ numerator: member.civilShareNumerator!, denominator: member.civilShareDenominator! }))) : null;
  const legalSharesValid = legalShareTotal !== null && legalShareTotal.numerator === legalShareTotal.denominator;
  const legalShareError = legalHeirs.length === 0
    ? "法定相続人が登録されていません。"
    : !legalSharesComplete
      ? "法定相続分が未設定の相続人がいます。親族関係で設定してください。"
      : !legalSharesValid
        ? "法定相続分の合計が1になっていません。親族関係で確認してください。"
        : "";
  const rowTotal = (positionId: number) => familyMembers.reduce((sum, member) => sum + (Number(values[positionId]?.[member.id]) || 0), 0);
  const updateRow = (positionId: number, next: Record<number, string>) => {
    setValues((current) => ({ ...current, [positionId]: next }));
    setDirtyIds((current) => current.includes(positionId) ? current : [...current, positionId]);
  };
  const updateAmount = (positionId: number, familyMemberId: number, amount: string) => updateRow(positionId, { ...values[positionId], [familyMemberId]: amount });
  const assignFullAmount = (position: Snapshot["positions"][number], familyMemberId: number) => {
    updateRow(position.id, Object.fromEntries(familyMembers.map((member) => [member.id, member.id === familyMemberId ? String(position.valueJpy) : ""])));
  };
  const assignRemaining = (position: Snapshot["positions"][number], familyMemberId: number) => {
    const remaining = position.valueJpy - rowTotal(position.id);
    if (remaining <= 0) return;
    const currentAmount = Number(values[position.id]?.[familyMemberId]) || 0;
    updateAmount(position.id, familyMemberId, String(currentAmount + remaining));
  };
  const splitEvenly = (position: Snapshot["positions"][number]) => {
    if (familyMembers.length === 0) return;
    const base = Math.floor(position.valueJpy / familyMembers.length);
    const remainder = Math.round(position.valueJpy) - base * familyMembers.length;
    updateRow(position.id, Object.fromEntries(familyMembers.map((member, index) => [member.id, String(base + (index < remainder ? 1 : 0))])));
  };
  const clearRow = (positionId: number) => updateRow(positionId, Object.fromEntries(familyMembers.map((member) => [member.id, ""])));
  const applyLegalShares = () => {
    if (!legalSharesValid || allEditablePositions.length === 0) return;
    if (!window.confirm(`生命保険・退職金を除く全${allEditablePositions.length}件を法定相続分で割り振ります。現在の入力内容を置き換えてよろしいですか？`)) return;
    setValues((current) => {
      const next = { ...current };
      for (const position of allEditablePositions) {
        const amounts = legalShareAmounts(position.valueJpy, legalHeirs);
        next[position.id] = Object.fromEntries(familyMembers.map((member) => [member.id, String(amounts.get(member.id) ?? "")]));
      }
      return next;
    });
    setDirtyIds(allEditablePositions.map((position) => position.id));
    setBulkNotice(`${allEditablePositions.length}件に法定相続分を適用しました。内容を確認して保存してください。`);
  };
  const invalidRows = allEditablePositions.filter((position) => {
    const total = rowTotal(position.id);
    return dirtyIds.includes(position.id) && total !== 0 && total !== position.valueJpy;
  });
  const save = async () => {
    const targets = allEditablePositions.filter((position) => dirtyIds.includes(position.id)).map((position) => ({
      positionId: position.id,
      amounts: familyMembers.map((member) => ({ familyMemberId: member.id, amountJpy: Number(values[position.id]?.[member.id]) || 0 })).filter((amount) => amount.amountJpy > 0),
    }));
    if (await onSave(targets)) { setDirtyIds([]); setBulkNotice(""); }
  };

  if (familyMembers.length === 0) return <div className="allocation-empty"><strong>割り振り先が登録されていません</strong><p>先に「親族関係」で相続人・受遺者を登録してください。</p></div>;
  return <>
    <div className="allocation-toolbar">
      <div><strong>一覧内で割り振りを編集</strong><p>1行目に取得額・負担額を入力し、2行目の操作で全額や残額を設定できます。</p>{legalShareError ? <p id="legal-share-error" className="allocation-legal-share-error">{legalShareError}</p> : null}</div>
      <div className="allocation-toolbar-actions"><button type="button" className="button secondary" onClick={applyLegalShares} disabled={saving || !legalSharesValid || allEditablePositions.length === 0} aria-describedby={legalShareError ? "legal-share-error" : undefined}><Scale />全明細を法定相続分で割り振る</button><button type="button" className="button primary" onClick={() => void save()} disabled={saving || dirtyIds.length === 0 || invalidRows.length > 0}><Save />割り振りを保存</button></div>
    </div>
    <ScrollRegion className="position-summary-scroll allocation-inline-scroll" label="資産・負債の割り振り編集"><table className="position-summary-table allocation-inline-table" aria-label="財産目録・分割案入力">
      <thead><tr><th className="number position-summary-sticky-number">No.</th><th className="center position-summary-sticky-section">中分類</th><th className="position-summary-sticky-subject">科目・名称</th><th className="position-summary-reference-heading">所在地・金融機関等</th><th className="number position-summary-sticky-money"><MoneyColumnHeading /></th>{familyMembers.map((member) => <th key={member.id} className="number position-summary-heir">{member.name}<span className="position-summary-heading-sub">取得・負担</span></th>)}<th className="number position-summary-unallocated">未割当</th><th>操作</th></tr></thead>
      {rows.map((position, index) => {
        const readOnly = ["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(position.category);
        const total = rowTotal(position.id);
        const remaining = position.valueJpy - total;
        const burden = taxBurden(position);
        const benefitAllocations = allocationSummaries(position, familyMembers);
        return <Fragment key={position.id}><PositionSectionHeading rows={rows} index={index} familyCount={familyMembers.length} withActions /><tbody className={`position-summary-group ${remaining < 0 ? "allocation-row-error" : ""}`}>
          <tr className="position-summary-primary-row">
            <td rowSpan={2} className="number position-summary-sticky-number" aria-label={`一覧番号 ${index + 1}`}>{index + 1}</td>
            <td rowSpan={2} className="center position-summary-sticky-section"><MiddleClassificationBadge position={position} /></td>
            <th scope="rowgroup" className="position-summary-sticky-subject"><PositionSubjectHeading position={position} /></th>
            <td className="position-summary-info" title={["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(position.category) ? undefined : positionKeyInfo(position)}><PositionPeopleInfo position={position} members={familyMembers} /></td>
            <td rowSpan={2} className="number position-summary-sticky-money"><PositionMoneyLines position={position} burden={burden} taxableAmount={taxableValue(position)} /></td>
            {familyMembers.map((member) => {
              const benefitAllocation = benefitAllocations.get(member.id);
              return <td key={member.id} className="number allocation-person-cell">{readOnly ? (benefitAllocation ? yenNumber.format(benefitAllocation.amountJpy) : "—") : <CommaNumberInput name={`allocation-${position.id}-${member.id}`} defaultValue="" value={values[position.id]?.[member.id] ?? ""} onValueChange={(value) => updateAmount(position.id, member.id, value)} maxFractionDigits={0} placeholder="0" required={false} ariaLabel={`${position.name}の${member.name}取得額`} />}</td>;
            })}
            <td className={`number position-summary-unallocated ${!readOnly && remaining !== 0 ? "has-unallocated" : ""}`}>{readOnly ? "受取人情報" : remaining > 0 ? yenNumber.format(remaining) : remaining < 0 ? `超過 ${yenNumber.format(Math.abs(remaining))}` : "—"}</td>
            <td rowSpan={2} className="allocation-inline-actions">{readOnly ? "—" : <><button type="button" className="button secondary compact" onClick={() => splitEvenly(position)}>均等割り</button><button type="button" className="button ghost compact" onClick={() => clearRow(position.id)}>クリア</button></>}</td>
          </tr>
          <tr className="position-summary-secondary-row">
            <td className="position-summary-sticky-subject"><span className="position-summary-name"><span className="position-summary-title">{(position.category === "RETIREMENT_ALLOWANCE" && position.name) ? <strong>{position.name || "名称未登録"}</strong> : null}</span><PositionSupplement position={position} /></span></td>
            <td className="position-summary-info"><PositionReferenceInfo position={position} /></td>
            {familyMembers.map((member) => <td key={member.id} className="number position-summary-person-share">{readOnly ? null : <div className="allocation-quick-actions"><button type="button" className="allocation-full-button" onClick={() => assignFullAmount(position, member.id)} disabled={saving} aria-label={`${position.name}の全額を${member.name}へ割り振る`}>全額</button><button type="button" className="allocation-full-button" onClick={() => assignRemaining(position, member.id)} disabled={saving || remaining <= 0} aria-label={`${position.name}の残額すべてを${member.name}へ割り振る`}>残額すべて</button></div>}</td>)}
            <td className="number position-summary-unallocated" />
          </tr>
        </tbody></Fragment>;
      })}
    </table></ScrollRegion>
    {invalidRows.length > 0 ? <p className="allocation-save-warning" role="alert">{invalidRows.length}件の割当合計が評価額と一致していません。</p> : <p className="allocation-save-status" aria-live="polite">{bulkNotice || (dirtyIds.length > 0 ? `${dirtyIds.length}件を変更中` : "保存済み")}</p>}
  </>;
}

export function PositionListView({ snapshot, taxBurden, carriedOver, onSaveAllocations = async () => false, familyMembers = [], saving }: {
  snapshot: Snapshot; taxBurden: (position: Snapshot["positions"][number]) => number | null;
  carriedOver?: CarriedOverPositions | null;
  onSaveAllocations?: (positions: AllocationPayload[]) => Promise<boolean>; familyMembers?: FamilyMember[]; saving: boolean;
}) {
  const taxableValue = useMemo(() => {
    const benefitTaxableValue = buildPositionTaxableValue(snapshot, legalHeirNames(familyMembers), familyMembers);
    return (position: Position) => {
      const reduction = propertyTypeOf(position) === "LAND" ? estimateSmallLotReduction(position) : null;
      if (reduction !== null) return snapshot.inheritanceTaxCalculation ? Math.round(position.valueJpy - reduction) : null;
      return benefitTaxableValue(position);
    };
  }, [snapshot, familyMembers]);
  const [allocationMode, setAllocationMode] = useState(false);
  const [allocationFocusTarget, setAllocationFocusTarget] = useState<AllocationFocusTarget>();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const query = params.get("q") ?? "";
  const section = params.get("listSection") ?? "all";
  const category = params.get("listCategory") ?? "all";
  const sort = params.get("listSort") ?? "classification";
  const carryoverCount = carriedOver ? snapshot.positions.filter((p) => carriedOver.ids.has(p.id)).length : 0;
  // 対象が無くなった（全部直した）あとに URL だけ残っていても、空の一覧にしない。
  const carryoverOnly = params.get("carryover") === "1" && carryoverCount > 0;
  function change(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === "" || value === "all" || (key === "listSort" && value === "classification")) next.delete(key); else next.set(key, value);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  }
  const rows = useMemo(() => {
    const terms = searchTerms(query);
    const filtered = snapshot.positions.filter((p) => (section === "all" || positionSection(p) === section) && (category === "all" || p.category === category) && (!carryoverOnly || carriedOver!.ids.has(p.id)) && matchesSearchTerms([p.name, middleClassification(p), positionKeyInfo(p), positionAllocationLabel(p), positionCaption(p), p.institution, p.assetDetails?.propertyAddress ?? "", p.note], terms));
    return filtered.sort((a, b) => sectionMeta[positionSection(a)].order - sectionMeta[positionSection(b)].order || (sort === "value-desc" ? primaryAmount(b).valueJpy - primaryAmount(a).valueJpy || a.id - b.id : sort === "value-asc" ? primaryAmount(a).valueJpy - primaryAmount(b).valueJpy || a.id - b.id : sort === "registered" ? a.id - b.id : comparePositionClassification(a, b)));
  }, [snapshot.positions, query, section, category, sort, carryoverOnly, carriedOver]);
  const allGifts = useMemo(() => buildGiftTaxReferenceRows(snapshot, legalHeirNames(familyMembers), familyMembers), [snapshot, familyMembers]);
  const giftRows = useMemo(() => allGifts.filter(row => !carryoverOnly && (section === "all" || section === "GIFT") && (category === "all" || category === `gift-${row.regime.toLowerCase()}`) && matchesSearchTerms(["生前贈与", giftRegimes[row.regime], "分割対象外", familyMembers.find(member=>member.id===row.familyMemberId)?.name ?? "", String(row.year)], searchTerms(query))), [allGifts, carryoverOnly, section, category, query, familyMembers]);
  const categories = [...new Set(snapshot.positions.map((p) => p.category))];
  const allocationTotals = useMemo(() => listAllocationTotals(snapshot.positions, familyMembers, allGifts), [snapshot.positions, familyMembers, allGifts]);
  const taxTotals = useMemo(() => listTaxTotals(rows, familyMembers, taxBurden, giftRows), [rows, familyMembers, taxBurden, giftRows]);
  const hasCalculatedTax = taxTotals.calculatedCount > 0;
  const taxTotalNote = !hasCalculatedTax ? "相続税の計算後に表示"
    : `表示明細の割り振り別合計${taxTotals.uncalculatedCount > 0 ? "（未計算の明細を除く）" : ""}。${snapshot.inheritanceTaxCalculation ? "控除・2割加算前の参考按分額" : "手入力の想定相続税の参考按分額"}で、納付税額とは異なります。`;
  function openAllocation(positionId: number, familyMemberId?: number) {
    setAllocationFocusTarget({ positionId, familyMemberId });
    setAllocationMode(true);
  }
  const giftInsertionIndex = rows.findIndex(position => positionSection(position) !== "ASSET");
  const giftReferenceRows = <>
      {giftRows.length ? <tbody className="position-summary-section-heading" data-section="GIFT"><tr><th colSpan={familyMembers.length+6} scope="rowgroup">生前贈与</th></tr></tbody> : null}
      {giftRows.map(gift => <tbody key={gift.key} className="position-summary-group position-summary-gift-reference" data-gift-key={gift.key}>
        <tr className="position-summary-primary-row">
          <td rowSpan={2} className="number position-summary-sticky-number">—</td>
          <td rowSpan={2} className="center position-summary-sticky-section">生前贈与</td>
          <th scope="rowgroup" className="position-summary-sticky-subject">{gift.regime === "CALENDAR" ? "贈与課税" : giftRegimes[gift.regime]}の加算分</th>
          <td className="position-summary-info">受贈者：{familyMembers.find(member=>member.id===gift.familyMemberId)?.name ?? "受贈者を確認"}</td>
          <td className="number position-summary-sticky-money position-summary-value-amount" aria-label="贈与加算対象額">{yenNumber.format(gift.additionJpy)}</td>
          {familyMembers.map(member=><td key={member.id} className="number position-summary-person-amount">{member.id===gift.familyMemberId ? <span>{yenNumber.format(gift.additionJpy)}</span> : "—"}</td>)}
          <td className="number position-summary-unallocated">—</td>
        </tr>
        <tr className="position-summary-secondary-row">
          <td className="position-summary-sticky-subject"><strong>{giftYearLabel(gift.year)}</strong></td>
          <td className="position-summary-info"><span className="position-summary-secondary-label">贈与税</span>{gift.registeredGiftTaxJpy === null ? "未登録" : yenNumber.format(gift.registeredGiftTaxJpy)}</td>
          <td className="number position-summary-sticky-money position-summary-tax-amount" aria-label="贈与分の参考相続税額">{gift.taxJpy === null ? "—" : triangleYenNumber(gift.taxJpy)}</td>
          {familyMembers.map(member=><td key={member.id} className="number position-summary-person-tax">{member.id===gift.familyMemberId ? gift.taxJpy === null ? "—" : triangleYenNumber(gift.taxJpy) : "—"}</td>)}
          <td className="number position-summary-unallocated">{!familyMembers.some(member=>member.id===gift.familyMemberId) && gift.taxJpy !== null ? triangleYenNumber(gift.taxJpy) : "—"}</td>
        </tr>
      </tbody>)}
  </>;
  const noteSentences = [
    "参考相続税額に相続税額の2割加算および各種税額控除は含めていません。",
    ...(allGifts.length ? ["生前贈与の参考行は取得・負担合計と参考相続税額の縦計に含めます。"] : []),
    ...(snapshot.positions.some(position => propertyTypeOf(position) === "LAND" && estimateSmallLotReduction(position) !== null) ? [`※ 小規模宅地等の括弧内は、明細ごとの特例適用後の概算額です。${smallLotSharedLimitNote}`] : []),
    allocationMode ? "生命保険・退職金は詳細画面の受取人情報を相続税計算に使用します。" : "生命保険金の括弧内は非課税額控除後の課税対象額です（相続税が未計算の場合は未計算）。貸借対照表では生命保険・退職金を解約返戻金・解約手当金で表示し、生命保険契約に関する権利は解約返戻金相当額で評価します。",
  ].flatMap(text => text.split("。").filter(Boolean).map(sentence => `${sentence}。`));
  return <>
    <h2 className="position-list-print-title">財産目録・分割案</h2>
    <section className="page-heading"><div><h1>財産目録・分割案</h1><p>{allocationMode ? "一覧の相続人列へ取得額・負担額を直接入力できます。" : "相続人・未割当の列から、取得額・負担額の割り振りを編集できます。"}</p></div><div className="page-heading-actions"><button className="button secondary allocation-mode-button" onClick={() => setAllocationMode((current) => !current)} disabled={saving}>{allocationMode ? <List /> : <UsersRound />}{allocationMode ? "編集を終了" : "割り振りを編集"}</button></div></section>
    <div className="position-list-filters">
      <label className="position-list-search"><span>検索</span><div><Search /><input type="search" aria-label="資産・負債を検索" value={query} onChange={(e) => change("q", e.target.value)} placeholder="名称・所在地・金融機関・受取人" /></div></label>
      <label>区分<select value={section} onChange={(e) => change("listSection", e.target.value)}><option value="all">すべて</option><option value="ASSET">資産</option><option value="LIABILITY">負債</option><option value="CONTINGENT">偶発債務（B/S外）</option>{allGifts.length ? <option value="GIFT">生前贈与（分割対象外）</option> : null}</select></label>
      <label>科目<select value={category} onChange={(e) => change("listCategory", e.target.value)}><option value="all">すべて</option>{categories.map((c) => <option key={c} value={c}>{categoryLabels[c] ?? c}</option>)}{allGifts.length ? Object.entries(giftRegimes).map(([key,label])=><option key={key} value={`gift-${key.toLowerCase()}`}>生前贈与・{label}</option>) : null}</select></label>
      <label>表示順<select value={sort} onChange={(e) => change("listSort", e.target.value)}><option value="classification">区分・中分類・科目順</option><option value="value-desc">区分内で金額の大きい順</option><option value="value-asc">区分内で金額の小さい順</option><option value="registered">区分内で登録順</option></select></label>
      {carryoverCount > 0 ? <label className="position-list-carryover" title={`${carriedOver!.previous!.fiscalYear}年度と金額が同じ明細だけを表示します`}><input type="checkbox" checked={carryoverOnly} onChange={(e) => change("carryover", e.target.checked ? "1" : "")} />前年のままだけ（{carryoverCount}件）</label> : null}
    </div>
    <p className="position-result-count" aria-live="polite">{rows.length}件（全{snapshot.positions.length}件中）{giftRows.length ? `・贈与参考 ${giftRows.length}行` : ""}{carryoverCount > 0 ? `・前年のまま${carryoverCount}件` : ""}</p>
    <section className="panel position-summary-panel">
      <div className={allocationMode ? "" : "allocation-editor-hidden"}><AllocationMatrix key={`${snapshot.id}-${familyMembers.map((member) => member.id).join("-")}`} rows={rows} allPositions={snapshot.positions} familyMembers={familyMembers} saving={saving} onSave={onSaveAllocations} taxBurden={taxBurden} taxableValue={taxableValue} focusTarget={allocationFocusTarget} /></div>
      <div className={allocationMode ? "allocation-view-hidden" : ""}><ScrollRegion className="position-summary-scroll" label="財産目録・分割案"><table className="position-summary-table" aria-label="財産目録・分割案" data-print-size={positionPrintSize(familyMembers.length)} data-print-layout={familyMembers.length <= 4 ? "wide" : "compact"}>
      <thead><tr><th className="number position-summary-sticky-number">No.</th><th className="center position-summary-sticky-section">中分類</th><th className="position-summary-sticky-subject">科目・名称</th><th className="position-summary-reference-heading">所在地・金融機関等</th><th className="number position-summary-sticky-money"><MoneyColumnHeading /></th>{familyMembers.map((member) => <th key={member.id} className="number position-summary-heir">{member.name}<span className="position-summary-heading-sub">取得／相続税額</span></th>)}<th className="number position-summary-unallocated">未割当</th></tr></thead>
      {rows.map((p, index) => {
        const burden = taxBurden(p);
        const config = deemedConfig(p);
        const allocations = allocationSummaries(p, familyMembers);
        const allocatedTotal = [...allocations.values()].reduce((sum, allocation) => sum + allocation.amountJpy, 0);
        const comparisonTotal = config ? deemedBenefitJpy(p) : p.valueJpy;
        const unallocated = Math.max(0, comparisonTotal - allocatedTotal);
        const allocatedTaxes = allocationTaxSummaries(burden, comparisonTotal, allocations);
        const allocationReadOnly = ["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(p.category);
        return <Fragment key={p.id}>{index === giftInsertionIndex ? giftReferenceRows : null}<PositionSectionHeading rows={rows} index={index} familyCount={familyMembers.length} /><tbody className="position-summary-group">
          <tr className="position-summary-primary-row">
            <td rowSpan={2} data-label="No." className={`number position-summary-sticky-number ${allocationReadOnly ? "" : "position-summary-allocation-target"}`} aria-label={`一覧番号 ${index + 1}`}>{allocationReadOnly
              ? <span className="position-summary-cell-link">{index + 1}</span>
              : <button type="button" className="position-summary-allocation-button" onClick={() => openAllocation(p.id)} aria-label={`${p.name}の割り振りを編集`}>{index + 1}</button>}</td>
            <td rowSpan={2} data-label="中分類" className="center position-summary-sticky-section"><span className="position-summary-cell-link"><MiddleClassificationBadge position={p} /></span></td>
            <th scope="rowgroup" className="position-summary-sticky-subject"><PositionSubjectHeading position={p} /></th>
            <td className="position-summary-info" title={["INSURANCE", "RETIREMENT_ALLOWANCE"].includes(p.category) ? undefined : positionKeyInfo(p)}><span className="position-summary-cell-link"><PositionPeopleInfo position={p} members={familyMembers} /></span></td>
            <td className="number position-summary-sticky-money position-summary-value-amount" aria-label={`${primaryAmount(p).label} ${primaryAmountText(p)}`}><span className="position-summary-cell-link"><PositionPrimaryAmount position={p} taxableAmount={taxableValue(p)} /></span></td>
            {familyMembers.map((member) => {
              const allocation = allocations.get(member.id);
              const content = allocation ? yenNumber.format(allocation.amountJpy) : "—";
              return <td key={member.id} className={`number position-summary-person-amount ${allocationReadOnly ? "" : "position-summary-allocation-target"}`}>{allocationReadOnly
                ? <span className="position-summary-cell-link">{content}</span>
                : <button type="button" className="position-summary-allocation-button" onClick={() => openAllocation(p.id, member.id)} aria-label={`${p.name}の${member.name}の取得・負担額を編集`}>{content}</button>}</td>;
            })}
            <td className={`number position-summary-unallocated ${unallocated > 0 ? "has-unallocated" : ""} ${allocationReadOnly ? "" : "position-summary-allocation-target"}`}>{allocationReadOnly
              ? <span className="position-summary-cell-link">{unallocated > 0 ? yenNumber.format(unallocated) : "—"}</span>
              : <button type="button" className="position-summary-allocation-button" onClick={() => openAllocation(p.id)} aria-label={`${p.name}の未割当額を編集`}>{unallocated > 0 ? yenNumber.format(unallocated) : "—"}</button>}</td>
          </tr>
          <tr className="position-summary-secondary-row">
            <td className="position-summary-sticky-subject"><span className="position-summary-cell-link"><span className="position-summary-name"><span className="position-summary-title">{(p.category === "RETIREMENT_ALLOWANCE" && p.name) ? <strong>{p.name || "名称未登録"}</strong> : null}<CarryoverBadge carriedOver={carriedOver} positionId={p.id} /></span><PositionSupplement position={p} /></span></span></td>
            <td className="position-summary-info"><span className="position-summary-cell-link"><PositionReferenceInfo position={p} /></span></td>
            <td className="number position-summary-sticky-money position-summary-tax-amount" aria-label={`相続税額 ${burden === null ? "未計算" : triangleYenNumber(burden)}`}><span className="position-summary-cell-link"><strong>{burden === null ? "—" : triangleYenNumber(burden)}</strong></span></td>
            {familyMembers.map((member) => {
              const tax = allocatedTaxes.byMember.get(member.id);
              const content = <strong>{tax === undefined ? "—" : triangleYenNumber(tax)}</strong>;
              return <td key={member.id} className={`number position-summary-person-tax ${allocationReadOnly ? "" : "position-summary-allocation-target"}`}>{allocationReadOnly
                ? <span className="position-summary-cell-link">{content}</span>
                : <button type="button" className="position-summary-allocation-button" onClick={() => openAllocation(p.id, member.id)} aria-label={`${p.name}の${member.name}の相続税額の割り振りを編集`}>{content}</button>}</td>;
            })}
            <td className={`number position-summary-unallocated position-summary-person-tax ${allocationReadOnly ? "" : "position-summary-allocation-target"}`}>{allocationReadOnly
              ? <span className="position-summary-cell-link"><strong>{allocatedTaxes.unallocatedTax ? triangleYenNumber(allocatedTaxes.unallocatedTax) : "—"}</strong></span>
              : <button type="button" className="position-summary-allocation-button" onClick={() => openAllocation(p.id)} aria-label={`${p.name}の未割当相続税額を編集`}><strong>{allocatedTaxes.unallocatedTax ? triangleYenNumber(allocatedTaxes.unallocatedTax) : "—"}</strong></button>}</td>
          </tr>
        </tbody></Fragment>;
      })}
      {giftInsertionIndex < 0 ? giftReferenceRows : null}
      <tfoot className="position-summary-totals">
        <tr>
          <th scope="row" colSpan={4}><span>取得・負担合計</span><small>{allGifts.length ? "全明細・生前贈与加算を含む" : "全明細"}</small></th>
          <td className="number position-summary-total-amount">{triangleYenNumber(allocationTotals.netTotal)}</td>
          {familyMembers.map((member) => <td key={member.id} className="number position-summary-total-amount">{triangleYenNumber(allocationTotals.byMember.get(member.id) ?? 0)}</td>)}
          <td className="number position-summary-unallocated">{allocationTotals.unallocatedTotal === 0 ? "—" : triangleYenNumber(allocationTotals.unallocatedTotal)}</td>
        </tr>
        <tr>
          <th scope="row" colSpan={4}><span>参考相続税額（加算・控除前・縦計）</span><small>{taxTotalNote}</small></th>
          <td className="number position-summary-total-tax">{hasCalculatedTax ? triangleYenNumber(taxTotals.total) : "—"}</td>
          {familyMembers.map((member) => <td key={member.id} className="number position-summary-total-tax">{hasCalculatedTax ? triangleYenNumber(taxTotals.byMember.get(member.id) ?? 0) : "—"}</td>)}
          <td className="number position-summary-unallocated">{hasCalculatedTax ? triangleYenNumber(taxTotals.unallocatedTotal) : "—"}</td>
        </tr>
      </tfoot>
    </table></ScrollRegion>{rows.length === 0 && giftRows.length === 0 ? <div className="position-detail-empty"><strong>{snapshot.positions.length ? "条件に一致する明細がありません" : "まだ明細が登録されていません"}</strong>{snapshot.positions.length ? <button className="button secondary" onClick={() => { const next = new URLSearchParams(params.toString()); ["q", "listSection", "listCategory", "carryover"].forEach((k) => next.delete(k)); router.replace(`${pathname}?${next}`, { scroll: false }); }}>絞り込みを解除</button> : <p>「{sectionLabels.positions}」で明細を登録してください。</p>}</div> : null}</div>
    </section>
    <div className="position-list-note position-list-notes" role="note" aria-label="財産目録・分割案の注記">
      {snapshot.inheritanceTaxCalculation && snapshot.inheritanceTaxCalculation.totalTaxBeforeDeductionsJpy > 0 && allGifts.some(row => row.additionJpy > 0 && row.taxJpy === null) ? <span className="position-list-note-sentence" role="status">贈与記録が計算時と異なるため、相続税を再計算してください。</span> : null}
      {noteSentences.map((sentence,index) => <span key={index} className="position-list-note-sentence">{sentence}</span>)}
    </div>
  </>;
}
