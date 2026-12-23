"use client";

import { BenefitRecipientLines } from "@/components/benefit-recipient-lines";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Columns3, Pencil, Plus, Table2, Trash2 } from "lucide-react";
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

type Props = {
  snapshot: Snapshot; taxBurden: (p: Position) => number | null; carriedOver?: CarriedOverPositions | null;
  onAdd: (s: PositionSection, category?: string, propertyType?: "LAND" | "BUILDING") => void;
  onBulkManage: (page: DetailPage) => void; onEdit: (p: Position) => void; onDelete: (p: Position) => void;
  onReorder: (s: PositionSection, ids: number[]) => Promise<boolean>; saving: boolean; spotlightId?: number | null;
};
/** No. 列と操作列の幅。並び順・操作はそれぞれ44pxのボタン2つを並べる幅。 */
const NUMBER_COLUMN_WIDTH = 44;
const ACTIONS_COLUMN_WIDTH = 44 * 2;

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

function CategoryTable({ page, root, snapshot, taxBurden, carriedOver, onAdd, onBulkManage, onEdit, onDelete, onReorder, saving, spotlightId }: Props & { page: DetailPage; root: string }) {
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
  const visibleColumns = orderedColumns.filter((c) => preferences.visible.includes(c.key));
  const rows = snapshot.positions.filter((p) => matchesDetailPage(p, page));
  const carryoverCount = carriedOver ? rows.filter((p) => carriedOver.ids.has(p.id)).length : 0;
  function reorderColumn(key: string, delta: number) {
    const order = [...preferences.order]; const from = order.indexOf(key); const to = from + delta;
    if (key === identityColumn?.key || to < (identityColumn ? 1 : 0) || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]]; update({ ...preferences, order });
  }
  function neighbor(p: Position, delta: number) {
    const group = snapshot.positions.filter((item) => positionSection(item) === positionSection(p) && item.category === p.category && propertyTypeOf(item) === propertyTypeOf(p));
    return group[group.findIndex((item) => item.id === p.id) + delta];
  }
  function move(p: Position, delta: number) {
    const target = neighbor(p, delta); if (!target || saving) return;
    const section = positionSection(p); const ordered = snapshot.positions.filter((item) => positionSection(item) === section);
    const from = ordered.findIndex((item) => item.id === p.id); const to = ordered.findIndex((item) => item.id === target.id);
    const [moved] = ordered.splice(from, 1); ordered.splice(to, 0, moved); void onReorder(section, ordered.map((item) => item.id));
  }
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
    <section className="page-heading"><div><h1>{sectionLabels.positions}</h1><p>{page.label}を登録・編集します。1件ずつ追加、または表でまとめて入力できます。</p></div><div className="page-heading-actions"><button className="button primary" onClick={add} disabled={saving}><Plus />{page.label}を追加</button><button className="button secondary" onClick={() => onBulkManage(page)} disabled={saving}><Table2 />まとめて入力</button></div></section>
    <PositionDetailNavigation snapshot={snapshot} root={root} pageKey={page.key} />
    <div className="category-table-toolbar">
      <p className="position-result-count">中分類：{detailPageGroup(page)} ／ {page.label}・{rows.length}件・{snapshot.fiscalYear}年度{snapshot.isCurrent ? "（現在）" : "（過年度）"}{page.section === "CONTINGENT" ? "・B/S外" : ""}{carryoverCount > 0 ? `・前年のまま${carryoverCount}件` : ""}</p>
      <button type="button" className="button secondary" aria-expanded={settingsOpen} aria-controls="detail-column-settings" onClick={() => setSettingsOpen((v) => !v)}><Columns3 />表示する列</button>
    </div>
    {settingsOpen ? <section id="detail-column-settings" className="panel detail-column-settings" aria-label="列の表示設定"><header><div><h2>{page.label}の列設定</h2><p>{Boolean(identityColumn) ? `${identityColumn?.label}と金額は常に表示します。` : "金額は常に表示します。"}設定は科目ごとにこのブラウザに保存します。</p></div><button className="button secondary" onClick={() => update(defaultColumns(columns))}>標準表示に戻す</button></header><div className="detail-column-options">{orderedColumns.map((c, index) => <div key={c.key} className="detail-column-option"><label><input type="checkbox" aria-label={`${c.label}を表示`} checked={preferences.visible.includes(c.key)} disabled={c.required} onChange={(e) => update({ ...preferences, visible: e.target.checked ? [...preferences.visible, c.key] : preferences.visible.filter((key) => key !== c.key) })} />{c.label}</label><label className="column-width-label">幅<input type="number" aria-label={`${c.label}の列幅`} min={90} max={600} step={10} value={preferences.widths[c.key]} onChange={(e) => { const width = Number(e.target.value); if (width >= 90 && width <= 600) update({ ...preferences, widths: { ...preferences.widths, [c.key]: width } }); }} /><span>px</span></label><button className="icon-button" aria-label={`${c.label}の列を前へ`} disabled={c.key === identityColumn?.key || index <= (Boolean(identityColumn) ? 1 : 0)} onClick={() => reorderColumn(c.key, -1)}><ArrowUp /></button><button className="icon-button" aria-label={`${c.label}の列を後ろへ`} disabled={c.key === identityColumn?.key || index === orderedColumns.length - 1} onClick={() => reorderColumn(c.key, 1)}><ArrowDown /></button></div>)}</div>{storageNotice ? <p role="status">{storageNotice}</p> : null}</section> : null}
    <section className="panel category-table-panel"><ScrollRegion className="category-table-scroll" label={`${page.label}の明細表`}><table className="category-detail-table" data-category={page.category} data-property-type={page.propertyType} style={{ width: visibleColumns.reduce((sum, c) => sum + preferences.widths[c.key], 0) + NUMBER_COLUMN_WIDTH + ACTIONS_COLUMN_WIDTH * 2 }}><caption className="sr-only">{page.label}の明細</caption><colgroup><col data-column-width="number" style={{ width: NUMBER_COLUMN_WIDTH }} />{visibleColumns.map((c) => <col key={c.key} data-column-width={c.key} style={{ width: preferences.widths[c.key] }} />)}<col data-column-width="order" style={{ width: ACTIONS_COLUMN_WIDTH }} /><col data-column-width="actions" style={{ width: ACTIONS_COLUMN_WIDTH }} /></colgroup><thead><tr><th scope="col" className="number fixed-number">No.</th>{visibleColumns.map((c) => <th key={c.key} scope="col" data-column={c.key} className={`${c.key === identityColumn?.key ? "fixed-name" : ""} ${c.alignment ?? "text"}`}>{c.label}</th>)}<th scope="col" className="center category-row-actions-cell">並び順</th><th scope="col" className="center category-row-actions-cell">操作</th></tr></thead><tbody>{rows.map((p, index) => <tr id={`position-${p.id}`} key={p.id} className={spotlightId === p.id ? "is-spotlight" : undefined}><td className="number fixed-number" aria-label={`詳細番号 ${index + 1}`}>{index + 1}</td>{visibleColumns.map((c) => <td key={c.key} data-column={c.key} className={`${c.key === identityColumn?.key ? "fixed-name" : ""} ${c.alignment ?? "text"}`}>{cell(p, c.key)}</td>)}<td className="category-row-actions-cell"><div className="category-row-actions"><button className="icon-button" aria-label={`${p.name}を前へ移動`} disabled={saving || !neighbor(p, -1)} onClick={() => move(p, -1)}><ArrowUp /></button><button className="icon-button" aria-label={`${p.name}を後ろへ移動`} disabled={saving || !neighbor(p, 1)} onClick={() => move(p, 1)}><ArrowDown /></button></div></td><td className="category-row-actions-cell"><div className="category-row-actions"><button className="icon-button" aria-label={`${p.name}を修正（操作）`} disabled={saving} onClick={() => onEdit(p)}><Pencil /></button><button className="icon-button danger" aria-label={`${p.name}を削除`} disabled={saving} onClick={() => onDelete(p)}><Trash2 /></button></div></td></tr>)}</tbody><DetailSubtotalRow rows={rows} columns={visibleColumns} taxBurden={taxBurden} withActions /></table></ScrollRegion>{rows.length === 0 ? <div className="position-detail-empty"><strong>この科目の明細はまだありません</strong><button className="button primary" onClick={add} disabled={saving}><Plus />{page.label}を追加</button></div> : null}</section>
    <p className="position-list-note">必要な列は「表示する列」から追加でき、収まらない場合は横スクロールできます。{Boolean(identityColumn) ? `${identityColumn?.label}列は左側、` : null}{visibleColumns.find((column) => column.key === "value")?.label ?? "金額"}と操作の列は右側に固定しています。</p>
  </>;
}
