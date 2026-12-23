"use client";

import { BenefitRecipientLines } from "@/components/benefit-recipient-lines";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Columns3, Copy, Pencil, Plus, Table2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import { detailGroup, positionDetailTableValue } from "@/lib/position-display";
import { DETAIL_PAGES, defaultColumns, detailColumns, detailNavigation, detailPageFor, detailPageGroup, matchesDetailPage, parseColumnPreferences, type ColumnPreferences, type DetailPage } from "@/lib/position-detail-pages";
import { type Position, type PositionSection, type Snapshot, positionSection, propertyTypeOf, valuationDetailLine, sectionLabels } from "@/lib/portfolio-view";
import { triangleYenNumber, yenNumber } from "@/lib/format";
import { ScrollRegion } from "@/components/scroll-region";
import { DetailSubtotalRow } from "@/components/position-detail-subtotal";
import { CarryoverBadge } from "@/components/carryover-badge";
import { type CarriedOverPositions } from "@/lib/position-trend";
import { useMovedRowFollow } from "@/components/use-moved-row-follow";

type Props = {
  snapshot: Snapshot; taxBurden: (p: Position) => number | null; carriedOver?: CarriedOverPositions | null;
  onAdd: (s: PositionSection, category?: string, propertyType?: "LAND" | "BUILDING") => void;
  onBulkManage: (page: DetailPage) => void; onEdit: (p: Position) => void;
  /** その行の内容を写した登録画面を開く。登録した明細はその行のすぐ下に入る。 */
  onCopy: (p: Position) => void;
  onDelete: (p: Position) => void;
  onReorder: (s: PositionSection, ids: number[]) => Promise<boolean>; saving: boolean; spotlightId?: number | null;
};
/**
 * 固定する列の幅。科目を切り替えても固定した列が同じ場所・同じ幅に出るよう、全科目でこの1組だけを使う（科目ごとの列幅の設定は効かせない）。
 * 並び順は44pxのボタン2つ、操作は3つ分。右側の固定位置（globals.css）と揃える。
 */
const NUMBER_COLUMN_WIDTH = 44;
const ORDER_COLUMN_WIDTH = 44 * 2;
const ACTIONS_COLUMN_WIDTH = 44 * 3;
const PINNED_NAME_WIDTH = 160;
const PINNED_VALUE_WIDTH = 130;

type NavigationProps = { snapshot: Snapshot; root: string; pageKey: string };

export function PositionDetailNavigation({ snapshot, root, pageKey }: NavigationProps) {
  const params = useSearchParams(); const router = useRouter();
  const next = new URLSearchParams(params.toString()); next.delete("position"); next.delete("detailGroup");
  const suffix = next.size ? `?${next}` : "";
  const navigation = useMemo(() => detailNavigation(snapshot.positions), [snapshot.positions]);
  const currentGroup = navigation.find((group) => group.pages.some((page) => page.key === pageKey));
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const tabs = tabsRef.current;
    const active = tabs?.querySelector("[aria-current]");
    if (!tabs || !active) return;
    const strip = tabs.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < strip.left) tabs.scrollLeft += tab.left - strip.left;
    else if (tab.right > strip.right) tabs.scrollLeft += tab.right - strip.right;
  }, [pageKey]);
  const giftCount = new Set(giftAdjustmentsOf(snapshot.giftAdjustments).assets.map((asset) => `${asset.familyMemberId}-${asset.giftDate.slice(0, 4)}-${asset.regime}`)).size;
  const propertyPages = currentGroup?.label === "不動産";
  const categoryPages = propertyPages
    ? [...currentGroup.pages.filter((page) => page.propertyType === "LAND"), ...currentGroup.pages.filter((page) => page.propertyType === "BUILDING")]
    : currentGroup?.pages;
  return <>
    <nav ref={tabsRef} className="detail-group-links" aria-label="中分類">
      {navigation.map((group) => <Link key={group.label} href={`${root}/${group.first.key}${suffix}`} scroll={false} aria-current={group === currentGroup ? "location" : undefined} data-empty={group.count === 0 ? "" : undefined}>{group.label}<span>{group.count}件</span></Link>)}
      <Link href={`${root}/gifts${suffix}`} scroll={false} aria-current={pageKey === "gifts" ? "location" : undefined} data-empty={giftCount === 0 ? "" : undefined}>生前贈与・贈与税<span>{giftCount}件</span></Link>
    </nav>
    <label className="detail-category-select">科目別ページ<select aria-label="科目別ページ" value={pageKey} onChange={(event) => router.push(`${root}/${event.target.value}${suffix}`, { scroll: false })}>{navigation.map((group) => <optgroup key={group.label} label={`${group.label}（${group.count}件）`}>{group.pages.map((page) => <option key={page.key} value={page.key}>{page.label}（{page.count}件）</option>)}</optgroup>)}<optgroup label="生前贈与・贈与税"><option value="gifts">生前贈与・贈与税（{giftCount}件）</option></optgroup></select></label>
    {categoryPages ? <nav className={`detail-category-nav detail-category-links${propertyPages ? " property-category-links" : ""}`} aria-label={`${currentGroup?.label}の科目`}>{categoryPages.map((page) => <Link key={page.key} href={`${root}/${page.key}${suffix}`} scroll={false} aria-current={page.key === pageKey ? "page" : undefined} data-empty={page.count === 0 ? "" : undefined}>{page.label}<span>{page.count}件</span></Link>)}</nav> : null}
  </>;
}

export function PositionDetailsView(props: Props) {
  const params = useSearchParams(); const pathname = usePathname(); const router = useRouter();
  const root = pathname.replace(/\/positions(?:\/[^/]+)?$/, "/positions");
  const target = props.snapshot.positions.find((p) => p.id === props.spotlightId);
  const legacyGroup = params.get("detailGroup");
  const fallback = props.snapshot.positions.find((p) => !legacyGroup || detailGroup(p) === legacyGroup) ?? props.snapshot.positions[0];
  const page = DETAIL_PAGES.find((p) => pathname.endsWith(`/positions/${p.key}`)) ?? (target ? detailPageFor(target) : undefined) ?? (fallback ? detailPageFor(fallback) : undefined) ?? DETAIL_PAGES[0];
  const search = params.toString();
  useEffect(() => {
    if (pathname !== root) return;
    const next = new URLSearchParams(search); next.delete("detailGroup");
    router.replace(`${root}/${page.key}${next.size ? `?${next}` : ""}`, { scroll: false });
  }, [pathname, root, page.key, search, router]);
  return <CategoryTable key={`${page.key}-${props.snapshot.id}`} {...props} page={page} root={root} />;
}

function CategoryTable({ page, root, snapshot, taxBurden, carriedOver, onAdd, onBulkManage, onEdit, onCopy, onDelete, onReorder, saving, spotlightId }: Props & { page: DetailPage; root: string }) {
  const columns = useMemo(() => detailColumns(page), [page]);
  const identityColumn = columns.find((column) => column.required && column.alignment === "text");
  const [preferences, setPreferences] = useState(() => defaultColumns(columns));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storageNotice, setStorageNotice] = useState("");
  const storageKey = `pb.position-columns.v1.${page.key}`;
  useEffect(() => {
    try {
      // 保存した列設定は初回描画の後にブラウザから読み込む。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreferences(parseColumnPreferences(localStorage.getItem(storageKey), columns));
    } catch { /* 保存が利用できない環境でも標準表示を使える。 */ }
  }, [storageKey, columns]);
  function update(next: ColumnPreferences) {
    setPreferences(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setStorageNotice("この科目の列設定を保存しました。"); }
    catch { setStorageNotice("このブラウザでは列設定を保存できません。今回の表示には適用しています。"); }
  }
  const orderedColumns = preferences.order.map((key) => columns.find((c) => c.key === key)).filter((c): c is typeof columns[number] => Boolean(c));
  // 金額は、設定の並び順に関わらず画面では必ず右端（並び順の手前）に置く。設定の並び順どおりに出すのは印刷だけ。
  const shown = orderedColumns.filter((c) => preferences.visible.includes(c.key));
  const visibleColumns = [...shown.filter((c) => c.key !== "value"), ...shown.filter((c) => c.key === "value")];
  // 左に固定する列。名称にあたる列の無い科目（現金・預貯金）では、先頭の列をその場所に置く。
  const pinnedColumn = identityColumn ?? visibleColumns.find((c) => c.key !== "value");
  const flexibleColumns = visibleColumns.filter((c) => c.key !== "value" && c !== pinnedColumn);
  const flexibleWidth = flexibleColumns.reduce((sum, c) => sum + preferences.widths[c.key], 0);
  const pinnedWidth = NUMBER_COLUMN_WIDTH + (pinnedColumn ? PINNED_NAME_WIDTH : 0) + PINNED_VALUE_WIDTH + ORDER_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH;
  /** 枠が余ったら、余りは固定しない列だけで分け合う。表まかせにすると固定した列まで広がり、科目ごとに位置がずれる。 */
  function columnWidth(key: string) {
    if (key === pinnedColumn?.key) return PINNED_NAME_WIDTH;
    if (key === "value") return PINNED_VALUE_WIDTH;
    const width = preferences.widths[key];
    return `max(${width}px, calc((100cqw - ${pinnedWidth}px) * ${(width / flexibleWidth).toFixed(6)}))`;
  }
  // 並び替えは保存を待たずに画面へ映す。待つ間ボタンを止めると、続けて押した分が捨てられていた。
  const [draftOrder, setDraftOrder] = useState<number[] | null>(null);
  const queuedOrder = useRef<{ section: PositionSection; ids: number[] } | null>(null);
  const reordering = draftOrder !== null;
  const positions = useMemo(() => {
    if (!draftOrder) return snapshot.positions;
    const rank = new Map(draftOrder.map((id, index) => [id, index]));
    const ordered = snapshot.positions.filter((p) => rank.has(p.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    let next = 0;
    return snapshot.positions.map((p) => rank.has(p.id) ? ordered[next++] : p);
  }, [snapshot.positions, draftOrder]);
  const rows = positions.filter((p) => matchesDetailPage(p, page));
  const carryoverCount = carriedOver ? rows.filter((p) => carriedOver.ids.has(p.id)).length : 0;
  function reorderColumn(key: string, delta: number) {
    const order = [...preferences.order]; const from = order.indexOf(key); const to = from + delta;
    if (key === identityColumn?.key || to < (identityColumn ? 1 : 0) || to >= order.length) return false;
    [order[from], order[to]] = [order[to], order[from]]; update({ ...preferences, order }); return true;
  }
  function neighbor(p: Position, delta: number) {
    const group = positions.filter((item) => positionSection(item) === positionSection(p) && item.category === p.category && propertyTypeOf(item) === propertyTypeOf(p));
    return group[group.findIndex((item) => item.id === p.id) + delta];
  }
  function move(p: Position, delta: number) {
    const target = neighbor(p, delta); if (!target || (saving && !reordering)) return false;
    const section = positionSection(p); const ordered = positions.filter((item) => positionSection(item) === section);
    const from = ordered.findIndex((item) => item.id === p.id); const to = ordered.findIndex((item) => item.id === target.id);
    const [moved] = ordered.splice(from, 1); ordered.splice(to, 0, moved);
    const ids = ordered.map((item) => item.id);
    queuedOrder.current = { section, ids }; setDraftOrder(ids);
    if (!reordering) void saveQueuedOrder();
    return true;
  }
  /** 保存は1つずつ。保存中に続けて動かした分は、最後の並びだけを次に送る。失敗したら登録済みの並びへ戻す。 */
  async function saveQueuedOrder() {
    while (queuedOrder.current) {
      const { section, ids } = queuedOrder.current;
      queuedOrder.current = null;
      if (!await onReorder(section, ids)) { queuedOrder.current = null; rowFollow.forget(); }
    }
    setDraftOrder(null);
  }
  const rowFollow = useMovedRowFollow(rows.map((p) => p.id), (key, direction) => {
    const target = rows.find((p) => String(p.id) === key);
    return target ? move(target, direction) : false;
  });
  const columnFollow = useMovedRowFollow(preferences.order, reorderColumn);
  const busy = saving || reordering;
  const movedRow = rowFollow.movedPosition === null ? undefined : rows[rowFollow.movedPosition - 1];
  const add = () => onAdd(page.section, page.category, page.propertyType);
  function cell(p: Position, key: string) {
    if (key === "受取人・取り分") return <BenefitRecipientLines position={p} />;
    if (key === "name") return <><strong className="position-detail-name">{p.name || (page.category === "RETIREMENT_ALLOWANCE" ? "—" : "名称未登録")}</strong>{identityColumn?.key === "name" ? <CarryoverBadge carriedOver={carriedOver} positionId={p.id} /> : null}</>;
    if (key === "value") return yenNumber.format(p.valueJpy);
    if (key === "tax") { const burden = taxBurden(p); return burden === null ? "—" : triangleYenNumber(burden); }
    if (key === "method") return p.valuationMethod || "金額を直接入力";
    if (key === "formula") return valuationDetailLine(p) || "—";
    if (key === "currency") return p.currency;
    if (key === "original") return `${p.originalAmount.toLocaleString("ja-JP")} ${p.currency}`;
    if (key === "fx") return p.fxRate.toLocaleString("ja-JP");
    if (key === "所在地・金融機関等" && identityColumn?.key !== "name") return <><strong>{positionDetailTableValue(p, key)}</strong><CarryoverBadge carriedOver={carriedOver} positionId={p.id} /></>;
    return positionDetailTableValue(p, key);
  }
  return <>
    <section className="page-heading"><div><h1>{sectionLabels.positions}</h1><p>{page.label}を登録・編集します。1件ずつ追加、または表でまとめて入力できます。</p></div><div className="page-heading-actions"><button className="button primary" onClick={add} disabled={busy}><Plus />{page.label}を追加</button><button className="button secondary" onClick={() => onBulkManage(page)} disabled={busy}><Table2 />まとめて入力</button></div></section>
    <PositionDetailNavigation snapshot={snapshot} root={root} pageKey={page.key} />
    <div className="category-table-toolbar">
      <p className="position-result-count">中分類：{detailPageGroup(page)} ／ {page.label}・{rows.length}件・{snapshot.fiscalYear}年度{snapshot.isCurrent ? "（現在）" : "（過年度）"}{page.section === "CONTINGENT" ? "・B/S外" : ""}{carryoverCount > 0 ? `・前年のまま${carryoverCount}件` : ""}</p>
      <button type="button" className="button secondary" aria-expanded={settingsOpen} aria-controls="detail-column-settings" onClick={() => setSettingsOpen((v) => !v)}><Columns3 />表示する列</button>
    </div>
    {settingsOpen ? <section id="detail-column-settings" className="panel detail-column-settings" aria-label="列の表示設定"><header><div><h2>{page.label}の列設定</h2><p>{Boolean(identityColumn) ? `${identityColumn?.label}と金額は常に表示します。` : "金額は常に表示します。"}設定は科目ごとにこのブラウザに保存します。</p></div><button className="button secondary" onClick={() => update(defaultColumns(columns))}>標準表示に戻す</button></header><div className="detail-column-options" data-move-scope>{orderedColumns.map((c, index) => <div key={c.key} className={`detail-column-option${columnFollow.isMoved(c.key) ? " is-just-moved" : ""}`}><label><input type="checkbox" aria-label={`${c.label}を表示`} checked={preferences.visible.includes(c.key)} disabled={c.required} onChange={(e) => update({ ...preferences, visible: e.target.checked ? [...preferences.visible, c.key] : preferences.visible.filter((key) => key !== c.key) })} />{c.label}</label>{c.key === "value" ? <span className="column-width-label">右に固定（順番は印刷用）</span> : c === pinnedColumn ? <span className="column-width-label">左に固定</span> : <label className="column-width-label">幅<input type="number" aria-label={`${c.label}の列幅`} min={90} max={600} step={10} value={preferences.widths[c.key]} onChange={(e) => { const width = Number(e.target.value); if (width >= 90 && width <= 600) update({ ...preferences, widths: { ...preferences.widths, [c.key]: width } }); }} /><span>px</span></label>}<button className="icon-button" aria-label={`${c.label}の列を前へ`} disabled={c.key === identityColumn?.key || index <= (Boolean(identityColumn) ? 1 : 0)} {...columnFollow.buttonProps(c.key, -1)}><ArrowUp /></button><button className="icon-button" aria-label={`${c.label}の列を後ろへ`} disabled={c.key === identityColumn?.key || index === orderedColumns.length - 1} {...columnFollow.buttonProps(c.key, 1)}><ArrowDown /></button></div>)}</div>{storageNotice ? <p role="status">{storageNotice}</p> : null}</section> : null}
    <section className="panel category-table-panel"><ScrollRegion className="category-table-scroll" label={`${page.label}の明細表`}><table className="category-detail-table" data-category={page.category} data-property-type={page.propertyType} style={{ width: pinnedWidth + flexibleWidth }}><caption className="sr-only">{page.label}の明細</caption><colgroup><col data-column-width="number" style={{ width: NUMBER_COLUMN_WIDTH }} />{visibleColumns.map((c) => <col key={c.key} data-column-width={c.key} style={{ width: columnWidth(c.key) }} />)}<col data-column-width="order" style={{ width: ORDER_COLUMN_WIDTH }} /><col data-column-width="actions" style={{ width: ACTIONS_COLUMN_WIDTH }} /></colgroup><thead><tr><th scope="col" className="number fixed-number">No.</th>{visibleColumns.map((c) => <th key={c.key} scope="col" data-column={c.key} className={`${c.key === pinnedColumn?.key ? "fixed-name" : ""} ${c.alignment ?? "text"}`}>{c.label}</th>)}<th scope="col" className="center category-row-actions-cell">並び順</th><th scope="col" className="center category-row-actions-cell">操作</th></tr></thead><tbody data-move-scope>{rows.map((p, index) => <tr id={`position-${p.id}`} key={p.id} className={spotlightId === p.id ? "is-spotlight" : rowFollow.isMoved(p.id) ? "is-just-moved" : undefined}><td className="number fixed-number" aria-label={`詳細番号 ${index + 1}`}>{index + 1}</td>{visibleColumns.map((c) => <td key={c.key} data-column={c.key} className={`${c.key === pinnedColumn?.key ? "fixed-name" : ""} ${c.alignment ?? "text"}`}>{cell(p, c.key)}</td>)}<td className="category-row-actions-cell"><div className="category-row-actions"><button className="icon-button" aria-label={`${p.name}を前へ移動`} title="上へ移動" disabled={(saving && !reordering) || !neighbor(p, -1)} {...rowFollow.buttonProps(p.id, -1)}><ArrowUp /></button><button className="icon-button" aria-label={`${p.name}を後ろへ移動`} title="下へ移動" disabled={(saving && !reordering) || !neighbor(p, 1)} {...rowFollow.buttonProps(p.id, 1)}><ArrowDown /></button></div></td><td className="category-row-actions-cell"><div className="category-row-actions"><button className="icon-button" aria-label={`${p.name}を修正（操作）`} title="修正" disabled={busy} onClick={() => onEdit(p)}><Pencil /></button><button className="icon-button" aria-label={`${p.name}をコピーして下に追加`} title="コピーして下に追加" disabled={busy} onClick={() => onCopy(p)}><Copy /></button><button className="icon-button danger" aria-label={`${p.name}を削除`} title="削除" disabled={busy} onClick={() => onDelete(p)}><Trash2 /></button></div></td></tr>)}</tbody><DetailSubtotalRow rows={rows} columns={visibleColumns} taxBurden={taxBurden} pinnedKey={pinnedColumn?.key} withActions /></table></ScrollRegion><p className="sr-only" role="status">{movedRow ? `${movedRow.name || "明細"}を${rowFollow.movedPosition}番目へ移動しました` : ""}</p>{rows.length === 0 ? <div className="position-detail-empty"><strong>この科目の明細はまだありません</strong><button className="button primary" onClick={add} disabled={busy}><Plus />{page.label}を追加</button></div> : null}</section>
    <p className="position-list-note">必要な列は「表示する列」から追加でき、収まらない場合は横スクロールできます。{pinnedColumn ? `${pinnedColumn.label}列は左側、` : null}{visibleColumns.find((column) => column.key === "value")?.label ?? "金額"}・並び順・操作の列は右側に、どの科目でも同じ幅・同じ位置で固定しています。</p>
  </>;
}
