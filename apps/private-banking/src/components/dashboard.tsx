"use client";

import { GiftAdjustmentsSection } from "@/components/gift-adjustments";
import type { GiftAdjustments } from "@/lib/gift-adjustments";

import {
  Calculator,
  ChevronLeft, ChevronRight, Link2, LoaderCircle, Menu, Settings, PanelLeftClose, PanelLeftOpen, Printer, ShieldCheck, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { BackupView } from "@/components/backup-view";
import { BalanceScenarioActions, BalanceSheetPanel } from "@/components/balance-sheet-panel";
import { BulkPositionModal } from "@/components/bulk-position-modal";
import { ClientDeleteModal } from "@/components/client-delete-modal";
import {
  DeleteSnapshotModal, ForecastModal, PrintGuideModal, SnapshotSettingsModal, YearCreationModal,
} from "@/components/dashboard-modals";
import { HistoryView } from "@/components/history-view";
import { FamilyView } from "@/components/family-view";
import { InheritanceTaxReport } from "@/components/inheritance-tax-report";
import { PersonView } from "@/components/person-view";
import { AppBrand, PortalLink } from "@/components/portal-link";
import { PositionModal } from "@/components/position-modal";
import { PositionDetailNavigation, PositionDetailsView } from "@/components/position-details-view";
import { PositionListView } from "@/components/position-list-view";
import { PositionDetailsPrintView } from "@/components/position-details-print-view";
import { PropertyPlanReport } from "@/components/property-plan-report";
import { ProgressiveTaxEmpty, ProgressiveTaxReport } from "@/components/progressive-tax-report";
import { buildPositionTaxBurden } from "@/lib/position-tax-burden";
import type { DetailPage } from "@/lib/position-detail-pages";
import { restoreHiddenIds } from "@/lib/position-order";
import { carriedOverPositions } from "@/lib/position-trend";
import { type PropertyPlan } from "@/lib/property-plan";
import { ActivityView } from "@/components/activity-view";
import { PRINT_SECTION_META, PrintFrontMatter } from "@/components/print-front-matter";
import { PersonFamilyPrintView } from "@/components/print-person-family";
import { SECTION_ICONS } from "@/components/section-icons";
import { SecondaryInheritanceSimulator } from "@/components/secondary-inheritance-simulator";
import { TaxQuickTablePrintView } from "@/components/print-tax-quick-table";
import { useTaxQuickTable } from "@/components/use-tax-quick-table";
import { SecondaryInheritancePrintView } from "@/components/print-secondary-inheritance";
import { NotFoundNotice } from "@/components/not-found-notice";
import { usePortfolio } from "@/components/use-portfolio";
import { ToastRegion, useToast } from "@/components/use-toast";
import { useUndoableDelete } from "@/components/use-undoable-delete";
import { YearSwitcher } from "@/components/year-switcher";
import { API_BASE } from "@/lib/api";
import { buildBalanceView, loanBreakdownTotals, successionAssetTotals } from "@/lib/balance-view";
import { legalHeirNames, type FamilyMemberDraft } from "@/lib/family";
import { balanceTaxState, taxCalcLabel } from "@/lib/inheritance-tax-calculation";
import { compactYen, dateJaWithWareki, unformatNumberInput } from "@/lib/format";
import {
  type BalanceScenario,
  type BulkPositionPayload,
  type BulkPositionRowOrder,
  type Position,
  type PositionSection,
  type PrintSection,
  type Section,
  type Snapshot,
  fiscalYearLabel,
  positionSection,
  printSectionForSection,
  propertyTypeOf,
  sectionLabels,
  totals,
  unprintableSections,
} from "@/lib/portfolio-view";
import { inheritanceTaxStaleness } from "@/lib/inheritance-tax-integration";
import { secondaryInheritanceState } from "@/lib/secondary-inheritance";

/** サイドバーのメニュー。key はそのまま URL の `/customers/<id>/<key>` になる。 */
// 名前と並びは lib の sectionLabels（タブ名と共通）、絵は section-icons（顧客一覧の「⋯」と共通）。
const SECTIONS = (Object.keys(sectionLabels) as Section[]).map((key) => ({ key, label: sectionLabels[key], icon: SECTION_ICONS[key] }));

/** 行を光らせておく長さ。送られた先を目で拾えれば十分なので短くする。 */
const SPOTLIGHT_MS = 2_400;

const deletedLabel = (positions: Position[]) => positions.length === 1 ? positions[0].name || "明細" : `${positions.length}件の明細`;

export function Dashboard({ householdId, section }: { householdId: number; section: Section }) {
  const { portfolio, notFound, saving, error, setError, load, mutate, router } = usePortfolio(householdId);
  const [balanceScenario, setBalanceScenario] = useState<BalanceScenario>("without-tax");
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkModalPage, setBulkModalPage] = useState<DetailPage | null>(null);
  const [editingPosition, setEditingPosition] = useState<Position | null>(null);
  // 「コピーして下に追加」の元の明細。
  const [copySource, setCopySource] = useState<Position | null>(null);
  // 表ごとの「追加」から開いたときは、その表の区分を選んだ状態でモーダルを開く。
  const [newPositionSection, setNewPositionSection] = useState<PositionSection>("ASSET");
  const [newPositionCategory, setNewPositionCategory] = useState<string | undefined>();
  const [newPositionPropertyType, setNewPositionPropertyType] = useState<"LAND" | "BUILDING" | undefined>();
  const [deletingSnapshot, setDeletingSnapshot] = useState<Snapshot | null>(null);
  const [forecastModalOpen, setForecastModalOpen] = useState(false);
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // 明細で開いている年度は URL のクエリで持ち、画面を移動しても選択が残るようにする。
  const workingSnapshotId = Number(searchParams.get("snapshot")) || null;
  // 不動産一覧から「?position=<明細ID>」で来たときの送り先。光らせるかどうかはクエリが
  // 載っているかどうかで決め、状態は持たない（クエリを落とせば目印も消える）。
  const spotlightId = Number(searchParams.get("position")) || null;
  const [yearCreationSourceId, setYearCreationSourceId] = useState<number | null>(null);
  const [snapshotSettingsModalOpen, setSnapshotSettingsModalOpen] = useState(false);
  const [fxSettingsModalOpen, setFxSettingsModalOpen] = useState(false);
  const [printGuideOpen, setPrintGuideOpen] = useState(false);
  const [printSession, setPrintSession] = useState(0);
  const openPrintGuide = () => {
    setPrintSession((session) => session + 1);
    setPrintGuideOpen(true);
  };
  const [printSections, setPrintSections] = useState<Set<PrintSection> | null>(null);
  const [clientDeleteOpen, setClientDeleteOpen] = useState(false);
  const [clientSaved, setClientSaved] = useState(false);
  const [taxCalculating, setTaxCalculating] = useState(false);
  const { toast, showToast, dismissToast } = useToast();
  // 削除の確認後も、「元に戻す」を押せる猶予を残す。
  const positionDelete = useUndoableDelete<Position>({
    delayMs: 6_000,
    commit: async (positions) => {
      const { ok } = await mutate("/positions", "DELETE", { ids: positions.map((position) => position.id) }, `${deletedLabel(positions)}を削除できませんでした。`);
      if (ok) await load();
    },
    commitOnUnload: (positions) => { void fetch(`${API_BASE}/positions`, { method: "DELETE", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: positions.map((position) => position.id) }) }); },
  });

  const current = portfolio?.snapshots.find((snapshot) => snapshot.isCurrent);
  const selectedSnapshot = portfolio?.snapshots.find((snapshot) => snapshot.id === workingSnapshotId) ?? current;
  // 削除の猶予中の明細は、確定前でも画面と集計から外しておく。
  const pendingDelete = positionDelete.pending;
  const pendingDeleteIds = useMemo(() => new Set(pendingDelete?.map((position) => position.id)), [pendingDelete]);
  const workingSnapshot = useMemo(
    () => selectedSnapshot && pendingDeleteIds.size > 0
      ? { ...selectedSnapshot, positions: selectedSnapshot.positions.filter((position) => !pendingDeleteIds.has(position.id)) }
      : selectedSnapshot,
    [selectedSnapshot, pendingDeleteIds],
  );
  const taxCalculation = workingSnapshot?.inheritanceTaxCalculation;
  const taxStaleness = useMemo(
    () => portfolio && workingSnapshot && taxCalculation ? inheritanceTaxStaleness(portfolio, workingSnapshot, taxCalculation) : null,
    [portfolio, workingSnapshot, taxCalculation],
  );
  const quickTable = useTaxQuickTable({
    householdId,
    snapshotId: workingSnapshot?.id,
    calculatedAt: taxStaleness === "fresh" ? taxCalculation?.calculatedAt : undefined,
    printSession,
    // 印刷ダイアログを開いている間と、選んで印刷している間だけ要る。
    enabled: printGuideOpen || Boolean(printSections?.has("tax-quick-table")),
  });
  const summary = useMemo(() => totals(workingSnapshot?.positions ?? []), [workingSnapshot]);
  const successionAssets = useMemo(() => successionAssetTotals(workingSnapshot?.positions ?? []), [workingSnapshot]);
  // 非課税枠の判定に使う法定相続人の氏名。受取人を選ぶだけで判定できるよう、入力欄では持たせない。
  const legalHeirNameSet = useMemo(() => legalHeirNames(portfolio?.familyMembers ?? []), [portfolio]);
  // 財産目録・分割案、資産・負債詳細とその印刷で同じ負担額を使う。
  const positionTaxBurden = useMemo(() => workingSnapshot ? buildPositionTaxBurden(workingSnapshot, legalHeirNameSet, portfolio?.familyMembers) : () => null, [workingSnapshot, legalHeirNameSet, portfolio?.familyMembers]);
  // 前の年度と金額が同じ明細（「前年のまま」の印）。財産目録・分割案、資産・負債詳細、まとめて入力で同じものを使う。
  const carriedOver = useMemo(() => portfolio && workingSnapshot ? carriedOverPositions(portfolio.snapshots, workingSnapshot) : null, [portfolio, workingSnapshot]);
  // 保険の被保険者・受取人の選択肢。本人と親族関係タブの登録者を氏名で並べる。
  const familyPeopleNames = useMemo(
    () => [...new Set([portfolio?.household.name, ...(portfolio?.familyMembers ?? []).map((member) => member.name)].filter((name): name is string => Boolean(name?.trim())))],
    [portfolio],
  );
  const loanBreakdown = useMemo(() => loanBreakdownTotals(workingSnapshot?.positions ?? []), [workingSnapshot]);
  // 税金・費用はすべて年度（Snapshot）が持つ。顧客側には写しを置かない。
  const estimatedInheritanceTax = workingSnapshot?.estimatedInheritanceTax ?? 0;
  const otherTaxes = workingSnapshot?.otherTaxes ?? 0;
  const successionCosts = workingSnapshot?.successionCosts ?? 0;
  const balanceView = (scenario: BalanceScenario) => buildBalanceView({
    scenario, summary, successionAssets, loanBreakdown, estimatedInheritanceTax, otherTaxes, successionCosts,
    giftAdjustments: workingSnapshot?.giftAdjustments, giftCalculation: workingSnapshot?.inheritanceTaxCalculation,
  });

  // 不動産一覧から送られてきた明細まで画面を送る。明細が描かれてから探すので、読み込みを待つ。
  // 修正は開かない（見るつもりのクリックで入力欄を開かない）。目印が消えるのと同時にクエリも
  // URL から落として、再読み込みや「戻る」で二度と発火しないようにする（見つからない明細でも落とす）。
  useEffect(() => {
    if (spotlightId === null || section !== "positions" || !workingSnapshot) return;
    document.getElementById(`position-${spotlightId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const timer = setTimeout(() => {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("position");
      router.replace(`${pathname.replace(/^\/private-banking/, "")}${next.size ? `?${next}` : ""}`, { scroll: false });
    }, SPOTLIGHT_MS);
    return () => clearTimeout(timer);
  }, [spotlightId, section, workingSnapshot, router, pathname, searchParams]);

  function openNewPosition(section: PositionSection, category?: string, propertyType?: "LAND" | "BUILDING") {
    setEditingPosition(null);
    setCopySource(null);
    setNewPositionSection(section);
    setNewPositionCategory(category);
    setNewPositionPropertyType(propertyType);
    setModalOpen(true);
  }

  /** 行の内容を写した登録画面を開く。登録した明細はその行のすぐ下に入る。 */
  function openCopyPosition(position: Position) {
    openNewPosition(positionSection(position), position.category === "LOAN" ? "LOAN_OTHER" : position.category, propertyTypeOf(position) ?? undefined);
    setCopySource(position);
  }

  function openEditPosition(position: Position) {
    setCopySource(null);
    setEditingPosition(position);
    setModalOpen(true);
  }

  function closePositionModal() {
    setModalOpen(false);
    setEditingPosition(null);
    setCopySource(null);
  }

  async function savePropertyPlan(position: Position, propertyPlan: PropertyPlan) {
    if (!workingSnapshot) return false;
    const { ok } = await mutate(`/positions/${position.id}`, "PATCH", { snapshotId: workingSnapshot.id, propertyPlan }, "不動産の方針を保存できませんでした。");
    if (ok) await load();
    return ok;
  }

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClientSaved(false);
    const body = { ...Object.fromEntries(new FormData(event.currentTarget).entries()), id: householdId };
    const { ok } = await mutate("/clients", "PATCH", body, "顧客情報を保存できませんでした。");
    if (!ok) return false;
    await load();
    setClientSaved(true);
    return true;
  }

  async function deleteClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = { id: householdId, confirmationClientCode: new FormData(event.currentTarget).get("confirmationClientCode") };
    const { ok } = await mutate("/clients", "DELETE", body, "顧客を削除できませんでした。");
    // 削除した顧客のURLに留まらないよう、一覧へ戻す。
    if (ok) router.replace("/");
  }

  async function savePosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = Object.fromEntries(form.entries()) as Record<string, unknown>;
    for (const fieldName of ["originalAmount", "valuationQuantity", "valuationUnitPrice", "adjustmentRate", "landArea", "roadsideValue", "fixedAssetTaxValue", "valuationMultiplier", "ownershipNumerator", "ownershipDenominator"]) {
      if (fieldName in fields) fields[fieldName] = unformatNumberInput(fields[fieldName] as FormDataEntryValue | undefined) ?? "";
    }
    const numericDetailFields = new Set(["deathBenefit", "retirementAllowance", "totalIssuedShares", "floorArea", "interestRate"]);
    const assetDetails: Record<string, unknown> = {};
    // 死亡保険金・死亡退職金の受取人は複数行あるので、`benefitAllocation.<行番号>.<項目>` を配列へ組み立てる。
    const allocationRows = new Map<number, Record<string, string | number>>();
    for (const [fieldName, rawValue] of Object.entries(fields)) {
      if (!fieldName.startsWith("assetDetail.")) continue;
      const detailName = fieldName.slice("assetDetail.".length);
      const value = String(rawValue).trim();
      const allocationField = /^benefitAllocation\.(\d+)\.(recipient|familyMemberId|numerator|denominator)$/.exec(detailName);
      if (allocationField) {
        const index = Number(allocationField[1]);
        const row = allocationRows.get(index) ?? {};
        if (allocationField[2] === "recipient" || value !== "") row[allocationField[2]] = allocationField[2] === "recipient" ? value : Number(value);
        allocationRows.set(index, row);
      }
      else if (value !== "") {
        assetDetails[detailName] = numericDetailFields.has(detailName) ? Number(value.replace(/,/g, "")) : value;
      }
      delete fields[fieldName];
    }
    if (allocationRows.size > 0) {
      assetDetails.benefitAllocations = [...allocationRows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
    }
    fields.assetDetails = assetDetails;
    try {
      fields.allocations = JSON.parse(String(fields.allocationsJson ?? "[]"));
    } catch {
      fields.allocations = [];
    }
    delete fields.allocationsJson;
    // 円換算レート未登録など、サーバ側で理由が分かる場合はその文言をそのまま出す。
    const fallback = editingPosition ? "修正できませんでした。入力内容を確認してください。" : "登録できませんでした。入力内容を確認してください。";
    const { ok, result } = await mutate(
      editingPosition ? `/positions/${editingPosition.id}` : "/positions",
      editingPosition ? "PUT" : "POST",
      { ...fields, snapshotId: workingSnapshot?.id, ...(copySource ? { insertAfterId: copySource.id } : {}) },
      fallback,
    );
    if (!ok) return;
    closePositionModal();
    await load();
    showToast(editingPosition ? "明細の変更を保存しました" : "明細を登録しました");
    // 途中に入った行は末尾を探しても見つからないので、入った場所を示す。
    if (copySource && typeof result?.id === "number") {
      const next = new URLSearchParams(searchParams.toString());
      next.set("position", String(result.id));
      router.replace(`${pathname.replace(/^\/private-banking/, "")}?${next}`, { scroll: false });
    }
  }

  async function saveBulkPositions(positions: BulkPositionPayload[], rowOrders: BulkPositionRowOrder[]) {
    if (!workingSnapshot) return false;
    const { ok } = await mutate("/positions/bulk", "PATCH", { snapshotId: workingSnapshot.id, positions, rowOrders }, "明細を一括保存できませんでした。入力内容を確認してください。");
    if (!ok) return false;
    setBulkModalPage(null);
    await load();
    const registered = positions.filter((position) => position.id == null).length;
    const updated = positions.length - registered;
    const changes = [registered ? `${registered}件を登録` : "", updated ? `${updated}件を更新` : "", rowOrders.length ? "並び順を保存" : ""].filter(Boolean);
    showToast(`${changes.join("、")}しました`);
    return true;
  }

  async function saveGiftAdjustments(adjustments: GiftAdjustments) {
    if (!workingSnapshot) return "対象年度がありません。";
    const { ok, result } = await mutate("/gift-adjustments", "PUT", { snapshotId: workingSnapshot.id, expectedUpdatedAt: workingSnapshot.updatedAt, adjustments }, "生前贈与・贈与税を保存できませんでした。");
    if (!ok) return String(result?.error ?? "保存できませんでした。再読み込み後にお試しください。");
    await load(); showToast("生前贈与・贈与税を保存しました。相続税を再計算してください。");
    return null;
  }

  async function savePositionAllocations(positions: Array<{ positionId: number; amounts: Array<{ familyMemberId: number; amountJpy: number }> }>) {
    if (!workingSnapshot || positions.length === 0) return false;
    const { ok } = await mutate("/positions/allocations", "PATCH", { snapshotId: workingSnapshot.id, positions }, "財産目録・分割案を保存できませんでした。入力内容を確認してください。");
    if (!ok) return false;
    await load();
    showToast("財産目録・分割案を保存しました");
    return true;
  }

  function deletePositions(positions: Position[]) {
    if (!window.confirm(positions.length === 1 ? `「${positions[0].name || "この明細"}」を削除しますか？` : `選んだ${positions.length}件の明細を削除しますか？`)) return;
    positionDelete.schedule(positions);
    showToast(`${deletedLabel(positions)}を削除しました`, { durationMs: 6_000, action: { label: "元に戻す", onClick: positionDelete.undo } });
  }

  async function reorderPositions(snapshotId: number, section: PositionSection, visibleIds: number[]) {
    // 削除の「元に戻す」を待っている明細は画面に無いがまだ登録されている。元の位置のまま一緒に送る
    // （抜いて送ると、明細の構成が違うとみなされて並び替えが保存されなかった）。
    const orderedIds = restoreHiddenIds(visibleIds, selectedSnapshot?.id === snapshotId
      ? selectedSnapshot.positions.filter((position) => positionSection(position) === section).map((position) => position.id) : [], pendingDeleteIds);
    const { ok } = await mutate("/positions/reorder", "PUT", { snapshotId, section, orderedIds }, "並び順を保存できませんでした。");
    if (!ok) return false;
    await load();
    return true;
  }

  async function deleteSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deletingSnapshot) return;
    const confirmationFiscalYear = new FormData(event.currentTarget).get("confirmationFiscalYear");
    const { ok } = await mutate(`/snapshots/${deletingSnapshot.id}`, "DELETE", { confirmationFiscalYear }, "年度データを削除できませんでした。");
    if (!ok) return;
    setDeletingSnapshot(null);
    // 削除した年度を URL に残さない。
    if (workingSnapshotId === deletingSnapshot.id) router.replace(`/customers/${householdId}/${section}`);
    await load();
    showToast(`${fiscalYearLabel(deletingSnapshot)}を削除しました`);
  }

  async function saveSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    // 同じ年度が既にある場合（409）は失敗ではなく分岐として扱い、その年度を開いて知らせる。
    const { ok, status, result } = await mutate("/snapshots", "POST", body, "年度を作成できませんでした。", { silentStatus: 409 });
    if (status === 409 && typeof result?.existingSnapshotId === "number") {
      setYearCreationSourceId(null);
      editSnapshot(result.existingSnapshotId);
      setError(`${result.error} 既存年度を表示しました。`);
      return;
    }
    if (!ok) return;
    setYearCreationSourceId(null);
    await load();
    showToast(`${body.fiscalYear}年度を追加しました`);
  }

  function closeFxSettings() {
    setFxSettingsModalOpen(false);
    if (!modalOpen && !bulkModalPage && window.matchMedia("(max-width: 820px)").matches) {
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".menu-button")?.focus());
    }
  }

  async function saveSnapshotSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workingSnapshot) return;
    // 円換算レートは `fxRate.USD` のような名前で並ぶので、通貨→レートの表にまとめ直して送る。
    const fields = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, unknown>;
    fields.estimatedInheritanceTax = unformatNumberInput(fields.estimatedInheritanceTax as FormDataEntryValue);
    fields.otherTaxes = unformatNumberInput(fields.otherTaxes as FormDataEntryValue);
    const fxOnly = fields.fxRatesOnly === "true";
    fields.fxRatesOnly = fxOnly;
    const fxRates: Record<string, number> = {};
    for (const [fieldName, rawValue] of Object.entries(fields)) {
      if (!fieldName.startsWith("fxRate.")) continue;
      const value = unformatNumberInput(rawValue as FormDataEntryValue);
      if (value) fxRates[fieldName.slice("fxRate.".length)] = Number(value);
      delete fields[fieldName];
    }
    fields.fxRates = fxRates;
    const { ok } = await mutate(`/snapshots/${workingSnapshot.id}`, "PUT", fields, "年度設定を保存できませんでした。");
    if (!ok) return;
    setSnapshotSettingsModalOpen(false);
    if (fxOnly) closeFxSettings();
    await load();
    showToast(`${fiscalYearLabel(workingSnapshot)}の${fxOnly ? "為替レート設定" : "年度設定"}を保存しました`);
  }

  // 表示年度はトップバーで全画面共通に選ぶので、どの画面へ移っても ?snapshot= を引き継ぐ。
  const sectionHref = (target: Section, snapshotId: number | null = workingSnapshotId) => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("position");
    if (snapshotId) next.set("snapshot", String(snapshotId)); else next.delete("snapshot");
    const path = target === "positions" && section === "positions" ? pathname.replace(/^\/private-banking/, "") : `/customers/${householdId}/${target}`;
    return `${path}${next.size ? `?${next}` : ""}`;
  };

  function editSnapshot(snapshotId: number) {
    router.push(sectionHref("positions", snapshotId));
  }

  async function saveForecast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!portfolio) return;
    if (!workingSnapshot) return;
    // 税金・費用は年度が持つので、開いている年度を指定して保存する。
    const fields = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, unknown>;
    for (const name of ["estimatedInheritanceTax", "otherTaxes", "successionCosts"]) fields[name] = unformatNumberInput(fields[name] as FormDataEntryValue);
    const body = { ...fields, householdId: portfolio.household.id, snapshotId: workingSnapshot.id };
    const { ok } = await mutate("/inheritance-estimate", "PUT", body, "税金・費用を保存できませんでした。");
    if (!ok) return;
    setForecastModalOpen(false);
    await load();
    // 入れた金額が見える側へ切り替える（計算したときと同じ）。
    setBalanceScenario("with-tax");
    showToast("税金・費用を保存しました");
  }

  async function saveFamilyMembers(members: FamilyMemberDraft[]) {
    if (!portfolio) return;
    const fallback = "家族情報を保存できませんでした。";
    const { ok, result } = await mutate("/family-members", "PUT", { householdId: portfolio.household.id, members }, fallback);
    // 保存できたかは FamilyView 側でも見ているので、失敗は例外として返す。
    if (!ok) throw new Error(result?.error ?? fallback);
    await load();
  }

  async function calculateInheritanceTaxViaApi() {
    if (!portfolio || taxCalculating) return;
    setTaxCalculating(true);
    const { ok } = await mutate("/inheritance-tax-calculate", "POST", { householdId: portfolio.household.id, snapshotId: workingSnapshot?.id }, "相続税を計算できませんでした。");
    if (!ok) { setTaxCalculating(false); return; }
    await load();
    setBalanceScenario("with-tax");
    setTaxCalculating(false);
    // ボタンは計算が済むと消えるので、済んだことは通知で知らせる。
    showToast("相続税を計算しました。");
  }

  if (notFound) return <NotFoundNotice title="この顧客は見つかりません" description="削除されたか、URL が違います。" />;
  if (!portfolio || !current) {
    // 読み込み中の文言は開いている画面の名前で出す。固定で「貸借対照表」と出していたころは、
    // 親族関係や本人情報のURLを直接開くと見出しと違うものを待っているように見えていた。
    const loadingLabel = SECTIONS.find((item) => item.key === section)?.label ?? "データ";
    return <main className="initial-loader"><PortalLink /><LoaderCircle className="spin" /><p>{error || `${loadingLabel}を読み込んでいます`}</p>{error ? <button className="button secondary" onClick={() => void load()}>再読み込み</button> : null}</main>;
  }
  // 表示中の年度。?snapshot= が無効なときは現在年度にフォールバックする。
  const reportSnapshot = workingSnapshot ?? current;
  // 未計算や再計算が必要な様式は、選択肢と印刷時の目次・本文の両方から外す。
  const secondaryState = secondaryInheritanceState(portfolio, reportSnapshot);
  const printUnavailable = unprintableSections(reportSnapshot, secondaryState, taxStaleness && taxStaleness !== "fresh" ? "stale" : quickTable.state);
  // ブラウザの印刷（Ctrl+P）はダイアログを通らないので、表示中の画面に対応する様式だけが対象になる。
  const naturalPrintSection = printSectionForSection(section);
  const currentPrintSection: PrintSection | null = naturalPrintSection && !printUnavailable[naturalPrintSection] ? naturalPrintSection : null;
  const includedPrintSections = printSections
    ? PRINT_SECTION_META.map(({ key }) => key).filter((key) => printSections.has(key) && !printUnavailable[key])
    : currentPrintSection ? [currentPrintSection] : [];
  /* 表紙・目次と本文は必ずこの一覧だけから作る。別々に判定していたときは、本人情報の画面から
     Ctrl+P すると目次に「本人・家族情報」が載るのに本文が1ページも出なかった。 */
  const printIncludes = (key: PrintSection) => includedPrintSections.includes(key);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">本文へ移動</a>
      <aside className={`sidebar ${menuOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`}>
        {/* 折りたたみ・閉じるボタンはスクロールしない外側に置く（.sidebar のコメント）。 */}
        <button className="sidebar-toggle" aria-label={sidebarCollapsed ? "サイドバーを展開" : "サイドバーを折りたたむ"} title={sidebarCollapsed ? "サイドバーを展開" : "サイドバーを折りたたむ"} aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}>{sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</button>
        <button className="close-menu" aria-label="メニューを閉じる" onClick={() => setMenuOpen(false)}><X /></button>
        <div className="sidebar-scroll">
          <AppBrand />
          <nav aria-label="メインメニュー">
            {SECTIONS.map(({ key, label, icon: Icon }) => <Link
              key={key}
              className={`nav-button ${section === key ? "active" : ""}`}
              href={sectionHref(key)}
              aria-current={section === key ? "page" : undefined}
              aria-label={label}
              title={label}
              onClick={() => setMenuOpen(false)}
            ><Icon /><span>{label}</span></Link>)}
          </nav>
          <div className="side-section"><p>外部連携</p><a className="side-link" href={`/inheritance-tax-app/?source=pb&householdId=${portfolio.household.id}`} aria-label="相続税シミュレーター" title="相続税シミュレーター"><Link2 /><span>相続税シミュレーター</span><ChevronRight /></a></div>
          <div className="sidebar-settings"><button type="button" className="nav-button" aria-label="設定" title="選択中の顧客・年度の設定" onClick={() => { setMenuOpen(false); setFxSettingsModalOpen(true); }}><Settings /><span>設定</span></button></div>
          <div className="security-note"><ShieldCheck /><div><strong>ローカル環境</strong><span>データは社内DBで管理</span></div></div>
        </div>
      </aside>

      <div className={`main-area ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        {includedPrintSections.length > 0 ? <PrintFrontMatter household={portfolio.household} snapshot={reportSnapshot} sections={includedPrintSections} /> : null}
        <header className="topbar">
          <button className="menu-button" aria-label="メニューを開く" onClick={() => setMenuOpen(true)}><Menu /></button>
          <div className="topbar-subject">
            <Link className="back-to-list" href="/" title="一覧に戻る"><ChevronLeft /><span className="topbar-label">一覧に戻る</span></Link>
            <button type="button" className="client-switcher-trigger" title={[portfolio.household.name, portfolio.household.clientCode, portfolio.household.assignedStaff ? `担当 ${portfolio.household.assignedStaff}` : ""].filter(Boolean).join("・")} onClick={() => router.push(sectionHref("profile", null))} aria-label={`本人情報を開く。現在は${portfolio.household.name}`}><span><strong>{portfolio.household.name}</strong><em>{portfolio.household.clientCode}{portfolio.household.assignedStaff ? `・担当 ${portfolio.household.assignedStaff}` : ""}</em></span>{/* その場で直すのではなく本人情報タブへ移動するので、編集ではなく遷移のアイコンにする。 */}<ChevronRight /></button>
          </div>
          <div className="top-actions"><YearSwitcher snapshots={portfolio.snapshots} selected={reportSnapshot} onSelect={(snapshotId) => router.replace(sectionHref(section, snapshotId))} onCreate={() => setYearCreationSourceId(reportSnapshot.id)} onEditSettings={() => setSnapshotSettingsModalOpen(true)} onPrint={openPrintGuide} /><button className="button secondary topbar-print" onClick={openPrintGuide} title="印刷・PDF出力"><Printer /><span className="topbar-label">印刷・PDF出力</span></button></div>
        </header>

        <main id="main-content" className="content">
          {/* 表紙だけが出て中身が1ページも無い印刷にならないよう、対象が無いことを紙の上でも言う。どの画面の紙か分かるよう画面名を添える。 */}
          {includedPrintSections.length === 0 ? <div className="print-empty-notice"><strong>{sectionLabels[section]}</strong><p>この画面に印刷できる内容はありません。右上の「印刷・PDF出力」から対象を選んでください。</p></div> : null}
          {printIncludes("profile-family") ? <div id="print-section-profile-family" className="report-document print-only-document"><PersonFamilyPrintView household={portfolio.household} members={portfolio.familyMembers} referenceDate={reportSnapshot.asOfDate} /></div> : null}
          {(section === "tax" || printIncludes("tax-calculation")) ? <div
            id="print-section-tax-calculation"
            className={`report-document tax-calculation-document ${section !== "tax" ? "print-only-document" : ""} ${printIncludes("tax-calculation") ? "" : "print-excluded-document"}`}
          >
            {reportSnapshot.inheritanceTaxCalculation
              ? <>
                <InheritanceTaxReport snapshot={reportSnapshot} planning={portfolio.planning} familyMembers={portfolio.familyMembers} calculation={reportSnapshot.inheritanceTaxCalculation} onRecalculate={section === "tax" ? () => void calculateInheritanceTaxViaApi() : undefined} recalculating={taxCalculating} progressiveTaxHref={sectionHref("progressive-tax", reportSnapshot.id)} />
              </>
              : section === "tax" ? <div className="tax-empty-state">
                {/* 計算ボタンは未計算のときだけ。計算後は、内容が変わったときだけ概算の注意に「再計算」が出る
                    （常に「再計算」を出していると、最新なのに計算し直しを求めているように見える）。 */}
                <Calculator className="tax-empty-icon" /><p>まだ相続税の概算を計算していません。</p>
                <p>表示年度のB/S・親族関係・贈与記録をもとに概算税額を計算し、貸借対照表の「税金あり」にも反映します。</p>
                {estimatedInheritanceTax > 0 ? <p>いまは手入力の相続税（{compactYen(estimatedInheritanceTax)}）を使っています。計算すると、計算結果に置き換わります。</p> : null}
                <button className="button primary" type="button" onClick={() => void calculateInheritanceTaxViaApi()} disabled={taxCalculating} aria-live="polite">{taxCalculating ? <LoaderCircle className="spin" /> : <Calculator />}{taxCalcLabel(taxCalculating, false)}</button>
              </div>
              : null}
          </div> : null}
          {section === "progressive-tax" || printIncludes("progressive-tax") ? <div
            id="print-section-progressive-tax"
            className={`report-document ${section !== "progressive-tax" ? "print-only-document" : ""} ${printIncludes("progressive-tax") ? "" : "print-excluded-document"}`}
          >{reportSnapshot.inheritanceTaxCalculation
            ? <ProgressiveTaxReport snapshot={reportSnapshot} planning={portfolio.planning} familyMembers={portfolio.familyMembers} calculation={reportSnapshot.inheritanceTaxCalculation} taxHref={sectionHref("tax", reportSnapshot.id)} />
            : <ProgressiveTaxEmpty taxHref={sectionHref("tax", reportSnapshot.id)} />}</div> : null}
          {section === "secondary-inheritance" ? <div className="report-document print-excluded-document"><SecondaryInheritanceSimulator key={reportSnapshot.id} householdId={portfolio.household.id} snapshot={reportSnapshot} planning={portfolio.planning} familyMembers={portfolio.familyMembers} familyHref={sectionHref("family")} onSaved={load} /></div> : null}
          {printIncludes("secondary-inheritance") && reportSnapshot.secondaryInheritanceSimulation?.result ? <div id="print-section-secondary-inheritance" className="report-document print-only-document"><SecondaryInheritancePrintView snapshot={reportSnapshot} simulation={{ ...reportSnapshot.secondaryInheritanceSimulation, result: reportSnapshot.secondaryInheritanceSimulation.result }} /></div> : null}
          {printIncludes("tax-quick-table") && quickTable.table ? <div id="print-section-tax-quick-table" className="report-document print-only-document"><TaxQuickTablePrintView snapshot={reportSnapshot} table={quickTable.table} /></div> : null}
          {(section === "balance" || printIncludes("balance")) ? (
            <div id="print-section-balance" className={`report-document ${section !== "balance" ? "print-only-document" : ""} ${printIncludes("balance") ? "" : "print-excluded-document"}`}>
              <section className="page-heading detail-page-heading">
                <div>
                  <h1>貸借対照表</h1>
                  <p>個人資産・負債を時価で俯瞰します。</p>
                  {reportSnapshot.isCurrent ? null : <p className="detail-heading-meta"><span className="detail-status historical">過年度を表示中</span><span>基準日 {dateJaWithWareki(reportSnapshot.asOfDate)}</span></p>}
                </div>
              </section>
              <section className={`dashboard-grid balance-report-series screen-${balanceScenario}`}>
                {(printSections?.has("balance") ? (["without-tax", "with-tax"] as const) : [balanceScenario]).map((reportScenario) => {
                  const view = balanceView(reportScenario);
                  return <BalanceSheetPanel
                    key={reportScenario}
                    view={view}
                    headingSuffix={reportScenario}
                    subtitle={`${reportSnapshot.isCurrent ? "" : `${fiscalYearLabel(reportSnapshot)}・`}${view.taxIncluded ? view.giftAdditionJpy > 0 ? "相続時予測（死亡給付金・贈与加算・税金を反映）" : "相続時予測（死亡給付金・税金を反映）" : "現在価値（保険は解約返戻金）"}`}
                    liabilities={summary.liabilities}
                    guarantees={summary.guarantees}
                    deemedBenefitMissingCount={successionAssets.deemedBenefitMissingCount}
                    action={reportScenario === balanceScenario ? <BalanceScenarioActions
                      taxIncluded={view.taxIncluded}
                      isCurrent={reportSnapshot.isCurrent}
                      taxState={balanceTaxState(Boolean(reportSnapshot.inheritanceTaxCalculation), taxStaleness === "fresh", estimatedInheritanceTax)}
                      inheritanceTax={estimatedInheritanceTax}
                      taxHref={sectionHref("tax", reportSnapshot.id)}
                      onSelectScenario={setBalanceScenario}
                      onOpenForecast={() => setForecastModalOpen(true)}
                    /> : undefined}
                  />;
                })}
              </section>
            </div>
          ) : null}

          {(section === "position-list" || printIncludes("position-list")) && workingSnapshot ? <div id="print-section-position-list" className={`report-document ${section !== "position-list" ? "print-only-document" : ""} ${printIncludes("position-list") ? "" : "print-excluded-document"}`}><PositionListView snapshot={workingSnapshot} taxBurden={positionTaxBurden} carriedOver={carriedOver} familyMembers={portfolio.familyMembers} onSaveAllocations={savePositionAllocations} saving={saving} /></div> : null}
          {section === "positions" && workingSnapshot ? <div className="report-document position-details-screen">{pathname.endsWith("/positions/gifts") ? <GiftAdjustmentsSection snapshot={workingSnapshot} members={portfolio.familyMembers} onSave={saveGiftAdjustments} detailPage navigation={<PositionDetailNavigation snapshot={workingSnapshot} root={pathname.replace(/\/positions(?:\/[^/]+)?$/, "/positions")} pageKey="gifts" />} /> : <PositionDetailsView snapshot={workingSnapshot} taxBurden={positionTaxBurden} carriedOver={carriedOver} onAdd={openNewPosition} onBulkManage={setBulkModalPage} onEdit={openEditPosition} onCopy={openCopyPosition} onDelete={deletePositions} onReorder={(side, orderedIds) => reorderPositions(workingSnapshot.id, side, orderedIds)} saving={saving} spotlightId={spotlightId} />}</div> : null}
          {printIncludes("details") && workingSnapshot ? <div id="print-section-details" className="report-document print-only-document"><PositionDetailsPrintView snapshot={workingSnapshot} taxBurden={positionTaxBurden} /><GiftAdjustmentsSection snapshot={workingSnapshot} members={portfolio.familyMembers} printDetail /></div> : null}
          {(section === "property-plan" || printIncludes("property-plan")) && workingSnapshot ? <div id="print-section-property-plan" className={`report-document ${section !== "property-plan" ? "print-only-document" : ""} ${printIncludes("property-plan") ? "" : "print-excluded-document"}`}><PropertyPlanReport key={workingSnapshot.id} snapshot={workingSnapshot} onChangePlan={section === "property-plan" ? savePropertyPlan : undefined} /></div> : null}
          {section === "profile" ? <div className="report-document print-excluded-document"><PersonView household={portfolio.household} referenceDate={reportSnapshot.asOfDate} saving={saving} saved={clientSaved} onSubmit={saveClient} onRequestDelete={() => { setError(""); setClientDeleteOpen(true); }} /></div> : null}
          {section === "family" ? <div className="report-document print-excluded-document"><FamilyView members={portfolio.familyMembers} referenceDate={reportSnapshot.asOfDate} saving={saving} onSave={saveFamilyMembers} /></div> : null}
          {(section === "history" || printIncludes("history")) ? <div id="print-section-history" className={`report-document ${section !== "history" ? "print-only-document" : ""} ${printIncludes("history") ? "" : "print-excluded-document"}`}><HistoryView key={portfolio.snapshots.map((snapshot) => snapshot.id).join("-")} snapshots={portfolio.snapshots} onCreate={() => setYearCreationSourceId(current.id)} onEditSnapshot={editSnapshot} onDeleteSnapshot={setDeletingSnapshot} saving={saving} /></div> : null}
          {section === "activity" ? <div className="report-document print-excluded-document"><ActivityView householdId={portfolio.household.id} householdName={portfolio.household.name} /></div> : null}
          {section === "backup" ? <div className="report-document print-excluded-document"><BackupView scope="household" portfolio={portfolio} /></div> : null}
        </main>
      </div>
      {/* 顧客削除のエラーは削除ダイアログの中に出すので、ここでは重ねて出さない。 */}
      <ToastRegion toast={toast} error={clientDeleteOpen ? undefined : error} onDismissToast={dismissToast} onDismissError={() => setError("")} />
      {menuOpen ? <button className="backdrop" aria-label="メニューを閉じる" onClick={() => setMenuOpen(false)} /> : null}
      {modalOpen ? <div hidden={fxSettingsModalOpen}><PositionModal currencyCodes={portfolio.currencies} position={editingPosition} insertAfter={copySource} positions={workingSnapshot?.positions} defaultSection={newPositionSection} defaultCategory={newPositionCategory} defaultPropertyType={newPositionPropertyType} people={familyPeopleNames} familyMembers={portfolio.familyMembers} legalHeirNames={legalHeirNameSet} fxRates={workingSnapshot?.fxRates ?? {}} onClose={closePositionModal} onSubmit={savePosition} saving={saving} onOpenFxSettings={() => setFxSettingsModalOpen(true)} /></div> : null}
      {bulkModalPage && workingSnapshot ? <div hidden={fxSettingsModalOpen}><BulkPositionModal initialPage={bulkModalPage} currencyCodes={portfolio.currencies} onOpenFxSettings={() => setFxSettingsModalOpen(true)} snapshot={workingSnapshot} carriedOver={carriedOver} people={familyPeopleNames} familyMembers={portfolio.familyMembers} legalHeirNames={legalHeirNameSet} onClose={() => setBulkModalPage(null)} onSubmit={saveBulkPositions} saving={saving} /></div> : null}
      {deletingSnapshot ? <DeleteSnapshotModal snapshot={deletingSnapshot} snapshotCount={portfolio.snapshots.length} onClose={() => setDeletingSnapshot(null)} onSubmit={deleteSnapshot} saving={saving} /> : null}
      {forecastModalOpen && workingSnapshot ? <ForecastModal snapshot={workingSnapshot} onClose={() => setForecastModalOpen(false)} onSubmit={saveForecast} saving={saving} /> : null}
      {yearCreationSourceId !== null ? <YearCreationModal snapshots={portfolio.snapshots} initialSourceId={yearCreationSourceId} onClose={() => setYearCreationSourceId(null)} onSubmit={saveSnapshot} onEditExisting={(snapshotId) => { setYearCreationSourceId(null); editSnapshot(snapshotId); }} saving={saving} /> : null}
      {snapshotSettingsModalOpen && workingSnapshot ? <SnapshotSettingsModal customerName={portfolio.household.name} currencyCodes={portfolio.currencies} onReloadCurrencies={() => void load()} snapshot={workingSnapshot} onClose={() => setSnapshotSettingsModalOpen(false)} onSubmit={saveSnapshotSettings} saving={saving} error={error} /> : null}
      {fxSettingsModalOpen && workingSnapshot ? <SnapshotSettingsModal customerName={portfolio.household.name} currencyCodes={portfolio.currencies} onReloadCurrencies={() => void load()} snapshot={workingSnapshot} fxOnly onClose={closeFxSettings} onSubmit={saveSnapshotSettings} saving={saving} error={error} /> : null}
      {clientDeleteOpen ? <ClientDeleteModal household={portfolio.household} snapshotCount={portfolio.snapshots.length} positionCount={portfolio.snapshots.reduce((count, snapshot) => count + snapshot.positions.length, 0)} error={error} saving={saving} onClose={() => setClientDeleteOpen(false)} onSubmit={deleteClient} /> : null}
      {printGuideOpen ? <PrintGuideModal section={section} unavailable={printUnavailable} onClose={() => setPrintGuideOpen(false)} onPrint={(sections) => {
        setPrintSections(new Set(sections));
        const cleanup = () => { setPrintSections(null); };
        window.addEventListener("afterprint", cleanup, { once: true });
        setPrintGuideOpen(false);
        window.setTimeout(() => window.print(), 100);
      }} /> : null}
    </div>
  );
}
