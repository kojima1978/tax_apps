"use client";

import { AlertTriangle, ArrowDown, ArrowUp, Building2, ChevronRight, CircleHelp, DatabaseBackup, LoaderCircle, Menu, Search, Settings, Trash2, Upload, UserCog, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionMenu, type ActionMenuItem } from "@/components/action-menu";
import { ClientFields } from "@/components/client-fields";
import { Highlighted } from "@/components/highlighted";
import { ListPager, PageSizeSelect } from "@/components/list-pager";
import { ClientDeleteModal } from "@/components/client-delete-modal";
import { DateInput } from "@/components/date-input";
import { AppBrand, PortalLink } from "@/components/portal-link";
import { API_BASE } from "@/lib/api";
import { CLIENT_QUALITY_SHORT_LABELS, CLIENT_SORT_DEFAULT, CLIENT_SORT_MODES, type ClientSortMode, ClientSummary, clientStaffOptions, filterClients, searchTerms, sharedFiscalYear, showsUnassignedStaff, sortClients, sortQualityIssues } from "@/lib/clients";
import { CLIENT_LIST_STORAGE_KEY, type ClientListState, type ClientQualityFilter, initialClientListState } from "@/lib/client-list-state";
import { needsPaging, PAGE_SIZE_DEFAULT, pageSlice } from "@/lib/pagination";
import { defaultAsOfDate } from "@/lib/snapshot-date";
import { sectionLabels, type Portfolio } from "@/lib/portfolio-view";
import { compactYen } from "@/lib/format";
import { SECTION_ICONS } from "@/components/section-icons";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
import { useModalDialog } from "@/components/use-modal-dialog";
import { usePrinting } from "@/components/use-printing";

/** 顧客ページのうち、一覧から最初に開く画面。 */
export const CLIENT_HOME_SECTION = "balance";

/**
 * 顧客一覧の上に並べる、顧客をまたぐ画面への口。よく開く画面は広い画面でボタンに出し、
 * たまにしか使わない設定・控えは「その他」へまとめる。狭い画面では全部「その他」に入る。
 * 担当者の台帳はここだけから開く（顧客の欄では選ぶだけにして、名前の揺れを1箇所で止める）。
 */
const TOOLBAR_LINKS = [
  { key: "properties", label: "不動産一覧", icon: Building2, href: "/properties" },
  { key: "staff", label: "担当者", icon: UserCog, href: "/staff" },
  { key: "help", label: "使い方", icon: CircleHelp, href: "/help" },
] satisfies (ActionMenuItem & { href: string })[];
const TOOLBAR_MENU_LINKS: ActionMenuItem[] = [
  // 広い画面ではボタンで出ているので、メニューの中では隠す。
  ...TOOLBAR_LINKS.map((link) => ({ ...link, className: "client-toolbar-narrow-only" })),
  { key: "settings", label: "共通設定", icon: Settings, href: "/settings" },
  { key: "backup", label: "バックアップ", icon: DatabaseBackup, href: "/backup" },
  { key: "restore", label: "データ復元", icon: Upload, href: "/restore" },
];

export const clientHref = (householdId: number) => `/customers/${householdId}/${CLIENT_HOME_SECTION}`;
const qualityIssuesFor = (client: ClientSummary) => client.qualityIssues ?? [];

export function ClientList() {
  const router = useRouter();
  const [clients, setClients] = useState<ClientSummary[] | null>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE_DEFAULT);
  const [sortMode, setSortMode] = useState<ClientSortMode>(CLIENT_SORT_DEFAULT);
  const [qualityFilter, setQualityFilter] = useState<ClientQualityFilter>("all");
  // 担当者で絞る（PB の担当者ID）。社員台帳の「担当件数」からは ?staffId= で開かれる
  const [staffFilter, setStaffFilterState] = useState<number | null>(null);
  const [restored, setRestored] = useState(false);
  const [creating, setCreating] = useState(false);
  const [qualityClient, setQualityClient] = useState<ClientSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<Portfolio | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteLoadingId, setDeleteLoadingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const printing = usePrinting();
  const deleteBusy = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/clients`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setClients(await response.json() as ClientSummary[]);
      setError("");
    } catch {
      setClients([]);
      setError("顧客一覧を読み込めませんでした。接続を確認してください。");
    }
  }, []);

  // 一覧の初回取得のみを安定したローダー経由で実行する。
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  // URL の ?staffId= と前回の条件は表示のあとで読む（サーバーで描くときはどちらも持たないため）
  useEffect(() => {
    let raw: string | null = null;
    try { raw = sessionStorage.getItem(CLIENT_LIST_STORAGE_KEY); } catch { /* 保存を禁じた環境では毎回既定で開く */ }
    const state = initialClientListState(raw, Number(new URLSearchParams(window.location.search).get("staffId")));
    /* eslint-disable react-hooks/set-state-in-effect */
    setQuery(state.query);
    setQualityFilter(state.quality);
    setStaffFilterState(state.staffId);
    setSortMode(state.sort);
    setPageSize(state.pageSize);
    setActiveIndex(state.index);
    setRestored(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    writeStaffIdToUrl(state.staffId);
  }, []);

  useEffect(() => {
    if (!restored) return;
    const state: ClientListState = { query, quality: qualityFilter, staffId: staffFilter, sort: sortMode, pageSize, index: activeIndex };
    try { sessionStorage.setItem(CLIENT_LIST_STORAGE_KEY, JSON.stringify(state)); } catch { /* 残せなくても一覧は使える */ }
  }, [restored, query, qualityFilter, staffFilter, sortMode, pageSize, activeIndex]);

  function setStaffFilter(id: number | null) {
    setStaffFilterState(id);
    setActiveIndex(0);
    writeStaffIdToUrl(id);
  }

  function changeQualityFilter(value: ClientQualityFilter) { setQualityFilter(value); setActiveIndex(0); }
  function changeSort(value: ClientSortMode) { setSortMode(value); setActiveIndex(0); }

  /** 検索語・確認状況・担当者をまとめて外す。並び順は条件ではないので残す。 */
  function clearFilters() {
    setQuery("");
    setQualityFilter("all");
    setStaffFilter(null);
    searchRef.current?.focus();
  }

  const terms = useMemo(() => searchTerms(query), [query]);
  const matched = useMemo(
    () => filterClients(clients ?? [], terms).filter((client) => staffFilter === null || client.staffId === staffFilter),
    [clients, terms, staffFilter],
  );
  // 以降はすべて「絞り込んで並べ替えた後」のこの1本だけを見る。矢印キーでの移動・
  // ページ送り・件数が並び替えと食い違わないようにするため。
  const qualityMatched = useMemo(() => matched.filter((client) => qualityFilter === "all"
    || (qualityFilter === "attention" && qualityIssuesFor(client).length > 0)
    || (qualityFilter === "critical" && qualityIssuesFor(client).some((issue) => issue.severity === "critical"))), [matched, qualityFilter]);
  const filtered = useMemo(() => sortClients(qualityMatched, sortMode), [qualityMatched, sortMode]);
  const qualityFilterLabel = qualityFilter === "attention" ? "要確認" : qualityFilter === "critical" ? "重要な不備" : "";
  const listIsFiltered = terms.length > 0 || qualityFilter !== "all" || staffFilter !== null;
  // 次の2つは絞り込みの前（全件）で決める。検索のたびに欄が出入りすると行の形が変わるため。
  const sharedYear = useMemo(() => sharedFiscalYear(clients ?? []), [clients]);
  const showsUnassigned = useMemo(() => showsUnassignedStaff(clients ?? []), [clients]);
  const showsCompany = useMemo(() => (clients ?? []).some((client) => client.relatedCompany), [clients]);
  const showsPaging = needsPaging(clients?.length ?? 0);
  const staffOptions = useMemo(() => clientStaffOptions(clients ?? []), [clients]);
  // 絞り込みで件数が減っても範囲外を指さないようにする。
  const highlightedIndex = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);
  // 描画するのはこのページのぶんだけ。ページは選択中の行から決めるので、
  // 矢印キーでの移動は絞り込んだ全件を通して回り、ページは後から付いてくる。
  const paged = useMemo(() => pageSlice(filtered, Math.floor(Math.max(highlightedIndex, 0) / pageSize) + 1, pageSize), [filtered, highlightedIndex, pageSize]);
  // 紙にはページ送りが無いので、隠れているページの顧客も出す。
  const shown = printing ? { rows: filtered, from: 0 } : paged;

  function moveHighlight(delta: number) {
    if (filtered.length === 0) return;
    const next = (highlightedIndex + delta + filtered.length) % filtered.length;
    setActiveIndex(next);
    itemRefs.current[next]?.scrollIntoView({ block: "nearest" });
  }

  function handleSearchKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); moveHighlight(1); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); moveHighlight(-1); return; }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[highlightedIndex];
      if (target) router.push(clientHref(target.id));
      return;
    }
    if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); setActiveIndex(0); }
  }

  async function requestDelete(client: ClientSummary) {
    if (deleteBusy.current) return;
    deleteBusy.current = true;
    setDeleteLoadingId(client.id);
    setError("");
    setNotice("");
    setDeleteError("");
    try {
      // 削除を選んだ時点で最新の年度・明細数を確認する。
      const response = await fetch(`${API_BASE}/portfolio?householdId=${client.id}`, { cache: "no-store" });
      if (!response.ok) throw new Error("削除対象の情報を読み込めませんでした。もう一度お試しください。");
      const portfolio = await response.json() as Portfolio;
      if (portfolio.household.id !== client.id) throw new Error("削除対象を確認できませんでした。");
      setDeleting(portfolio);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "削除対象の情報を読み込めませんでした。");
    } finally {
      setDeleteLoadingId(null);
      deleteBusy.current = false;
    }
  }

  async function deleteClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deleting || deleteBusy.current) return;
    const confirmationClientCode = String(new FormData(event.currentTarget).get("confirmationClientCode") ?? "");
    if (confirmationClientCode.toUpperCase() !== deleting.household.clientCode.toUpperCase()) return;
    deleteBusy.current = true;
    setSaving(true);
    setDeleteError("");
    try {
      const response = await fetch(`${API_BASE}/clients`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deleting.household.id, confirmationClientCode }),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? "顧客を削除できませんでした。");
      setClients((current) => current?.filter((client) => client.id !== deleting.household.id) ?? []);
      setNotice(`${deleting.household.name}を削除しました。`);
      setDeleting(null);
      searchRef.current?.focus();
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : "顧客を削除できませんでした。");
    } finally {
      setSaving(false);
      deleteBusy.current = false;
    }
  }

  async function createClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/clients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget).entries())),
      });
      const result = await response.json().catch(() => null) as (ClientSummary & { error?: string }) | null;
      if (!response.ok || !result) throw new Error(result?.error ?? "顧客を登録できませんでした。");
      router.push(clientHref(result.id));
    } catch (clientError) {
      setError(clientError instanceof Error ? clientError.message : "顧客を登録できませんでした。");
      setSaving(false);
    }
  }

  if (clients === null) {
    return <main className="initial-loader"><PortalLink /><LoaderCircle className="spin" /><p>顧客一覧を読み込んでいます</p></main>;
  }

  return <div className="client-home">
    <header className="client-home-header">
      <AppBrand />
    </header>

    <main className="client-home-main">
      <section className="page-heading client-list-page-heading"><div><h1>顧客一覧</h1></div></section>

      <section className="client-overview" aria-label="顧客管理の状況">
        <button type="button" aria-pressed={qualityFilter === "all"} onClick={() => changeQualityFilter("all")}><span>管理顧客</span><strong>{clients.length}件</strong></button>
        <button type="button" aria-pressed={qualityFilter === "attention"} onClick={() => changeQualityFilter(qualityFilter === "attention" ? "all" : "attention")}><span>要確認</span><strong>{clients.filter((client) => qualityIssuesFor(client).length > 0).length}件</strong></button>
        <button type="button" aria-pressed={qualityFilter === "critical"} onClick={() => changeQualityFilter(qualityFilter === "critical" ? "all" : "critical")}><span>重要な不備</span><strong>{clients.filter((client) => qualityIssuesFor(client).some((issue) => issue.severity === "critical")).length}件</strong></button>
        <div><span>{listIsFiltered ? "純資産合計（該当分）" : "純資産合計"}</span><strong>{compactYen(filtered.reduce((sum, client) => sum + (client.netWorth ?? 0), 0))}</strong></div>
      </section>

      {error ? <div className="error-banner" role="alert"><AlertTriangle />{error}<button onClick={() => setError("")} aria-label="閉じる"><X /></button></div> : null}
      {notice ? <p className="client-delete-notice" role="status">{notice}</p> : null}

      <div className="client-home-toolbar client-list-toolbar">
        <label className="client-search">
          <span className="sr-only">顧客を検索</span>
          <Search />
          <input
            ref={searchRef}
            type="search"
            role="combobox"
            aria-haspopup="grid"
            aria-expanded
            aria-controls="client-options"
            aria-activedescendant={highlightedIndex >= 0 ? `client-option-${filtered[highlightedIndex].id}` : undefined}
            autoFocus
            autoComplete="off"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
            onKeyDown={handleSearchKeys}
            placeholder="名前・コード・担当者・法人で検索"
          />
        </label>
        <button type="button" className="button primary" onClick={() => { setError(""); setCreating(true); }}><UserPlus />顧客を追加</button>
        {TOOLBAR_LINKS.map(({ key, label, icon: Icon, href }) => <Link key={key} className="button secondary client-toolbar-secondary" href={href}><Icon />{label}</Link>)}
        <ActionMenu
          id="client-toolbar-menu"
          label="その他の操作"
          className="client-toolbar-menu"
          triggerClassName="button secondary"
          trigger={<><Menu />その他</>}
          items={TOOLBAR_MENU_LINKS}
        />
      </div>
      {/* 削除の通知が role="status" を使うので、件数は aria-live だけで読み上げる。 */}
      <div className="client-list-tools">
        <div className="client-count-line">
        <p className="client-count" aria-live="polite">
          {/* 検索欄は紙に出ないので、検索語は印刷のときだけここに添える。 */}
          {printing && terms.length > 0 ? `検索：${query.trim()}・` : null}
          {qualityFilterLabel ? `${qualityFilterLabel}・` : null}
          {staffFilter !== null ? `担当 ${staffOptions.find((option) => option.id === staffFilter)?.name ?? "（担当の顧客なし）"}・` : null}
          {listIsFiltered ? `${filtered.length}件（全${clients.length}件中）` : `全${clients.length}件`}
          {sharedYear ? `・すべて${sharedYear}年度` : null}
        </p>
        {/* 0件のときは「該当する顧客がありません」の下に出すので、ここには重ねない。 */}
        {listIsFiltered && filtered.length > 0 ? <button type="button" className="text-button compact" onClick={clearFilters}><X />条件を解除</button> : null}
        </div>
        <div className="position-table-tools">
          {/* 狭い画面では、同じ絞り込みができる上の「要確認」「重要な不備」に任せて隠す。 */}
          <label className="client-quality-filter">
            <span>確認状況</span>
            <select aria-label="顧客の確認状況" value={qualityFilter} onChange={(event) => changeQualityFilter(event.target.value as ClientQualityFilter)}>
              <option value="all">すべて</option>
              <option value="attention">要確認</option>
              <option value="critical">重要な不備</option>
            </select>
          </label>
          {/* 担当者の居る顧客が無ければ出さない。URL で絞っているときは解除できるように残す */}
          {staffOptions.length > 0 || staffFilter !== null ? (
            <label>
              <span>担当者</span>
              <select aria-label="担当者で絞り込む" value={staffFilter ?? ""} onChange={(event) => setStaffFilter(event.target.value === "" ? null : Number(event.target.value))}>
                <option value="">すべて</option>
                {staffOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                {staffFilter !== null && !staffOptions.some((option) => option.id === staffFilter) ? <option value={staffFilter}>（担当の顧客なし）</option> : null}
              </select>
            </label>
          ) : null}
          <label>
            <span>表示順</span>
            <select aria-label="顧客一覧の表示順" value={sortMode} onChange={(event) => changeSort(event.target.value as ClientSortMode)}>
              {CLIENT_SORT_MODES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {showsPaging ? <PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setActiveIndex(0); }} /> : null}
        </div>
      </div>

      {/* この2つの囲みは印刷用。紙では表とその見出しとして扱わせ、列見出しを各ページに繰り返す。 */}
      <div className="client-list-table">
      {filtered.length === 0 ? null : <div className="client-list-head-group"><div className="client-list-head" role="group" aria-label="見出しで並べ替え">
        <div className="client-list-head-main">
          <span className="client-list-code"><SortHeading label="コード" mode="code" current={sortMode} onSort={changeSort} printing={printing} /></span>
          <span className="client-list-name"><SortHeading label="顧客名" mode="kana" current={sortMode} onSort={changeSort} printing={printing} /></span>
          <span className="client-list-kana">カナ</span>
          <span className="client-list-staff">{showsUnassigned ? "担当者" : null}</span>
          <span className="client-list-company">{showsCompany ? "関連法人" : null}</span>
          <span className="client-list-financial"><SortHeading label="純資産" mode="net-worth-desc" current={sortMode} onSort={changeSort} printing={printing} /></span>
          <span className="client-list-updated"><SortHeading label="最終更新" mode="updated-desc" current={sortMode} onSort={changeSort} printing={printing} /></span>
          {sharedYear ? null : <span className="client-list-head-year"><SortHeading label="年度" mode="year-desc" current={sortMode} onSort={changeSort} printing={printing} /></span>}
          <span className="client-list-head-chevron" />
        </div>
        <span className="client-list-quality-cell"><SortHeading label="確認事項" mode="quality" current={sortMode} onSort={changeSort} printing={printing} /></span>
        <span className="client-list-head-actions" />
      </div></div>}
      <div className="client-list" id="client-options" role="grid" aria-label="顧客">
        {shown.rows.map((client, indexInPage) => { const index = shown.from + indexInPage; return <div
          key={client.id}
          id={`client-option-${client.id}`}
          role="row"
          aria-selected={index === highlightedIndex}
          className={`client-list-row ${index === highlightedIndex ? "highlighted" : ""}`}
          onMouseEnter={() => setActiveIndex(index)}
        >
          <div role="gridcell" className="client-list-open-cell"><Link
            ref={(element) => { itemRefs.current[index] = element; }}
            className="client-list-item"
            href={clientHref(client.id)}
            onFocus={() => setActiveIndex(index)}
          >
          {/* 1行に収める。イニシャルの丸は情報を持たないので置かず、その位置に顧客コードを出す。 */}
          <span className="client-list-code"><Highlighted text={client.clientCode} terms={terms} /></span>
          <strong className="client-list-name"><Highlighted text={client.name} terms={terms} /></strong>
          {/* カナ・担当者・関連法人は列ごとに固定幅で置く（値が無い行も空けたまま。頭の位置が行ごとに動かないため）。
              何の列かは見出しが示すので、「担当」「純資産」「最終更新」は読み上げにだけ残す（見出しの無い狭い画面では純資産を見せる）。 */}
          <small className="client-list-kana">{client.nameKana ? <Highlighted text={client.nameKana} terms={terms} /> : null}</small>
          <small className="client-list-staff">
            {client.assignedStaff ? <><span className="sr-only">担当 </span><Highlighted text={client.assignedStaff} terms={terms} /></> : showsUnassigned ? "担当者未設定" : null}
          </small>
          <small className="client-list-company">{client.relatedCompany ? <Highlighted text={client.relatedCompany} terms={terms} /> : null}</small>
          <span className="client-list-financial"><small className="client-list-label">純資産 </small><strong>{compactYen(client.netWorth ?? 0)}</strong></span>
          <span className="client-list-updated"><small className="client-list-label">最終更新 </small><strong>{client.latestUpdatedAt ? new Date(client.latestUpdatedAt).toLocaleDateString("ja-JP") : "未更新"}</strong></span>
          {/* 全件同じ年度なら件数の横に1回だけ出しているので、行には出さない。 */}
          {sharedYear ? null : <span className="client-list-year">{client.latestFiscalYear ? `${client.latestFiscalYear}年度` : "年度なし"}</span>}
          <ChevronRight />
          </Link></div>
          <div role="gridcell" className="client-list-quality-cell">
            <ClientQualityBadge client={client} onOpen={() => setQualityClient(client)} />
          </div>
          <div role="gridcell"><ClientRowActions client={client} busy={deleteLoadingId !== null} loading={deleteLoadingId === client.id} onDelete={() => { void requestDelete(client); }} /></div>
        </div>; })}
      </div>
      </div>
      {filtered.length === 0 || !showsPaging ? null : <ListPager
        label="顧客一覧のページ切り替え"
        total={filtered.length}
        from={paged.from}
        shown={paged.rows.length}
        current={paged.current}
        last={paged.last}
        onChange={(page) => setActiveIndex((page - 1) * pageSize)}
      />}
      {filtered.length === 0 ? <div className="client-empty"><Search /><strong>該当する顧客がありません</strong><span>{clients.length === 0 ? "「顧客を追加」から登録してください。" : "検索条件を変えるか、条件を解除してください。"}</span>{listIsFiltered && clients.length > 0 ? <button type="button" className="button secondary" onClick={clearFilters}><X />条件を解除</button> : null}</div> : null}
    </main>

    {creating ? <ClientCreateModal error={error} saving={saving} onClose={() => setCreating(false)} onSubmit={createClient} /> : null}
    {qualityClient ? <ClientQualityModal client={qualityClient} onClose={() => setQualityClient(null)} /> : null}
    {deleting ? <ClientDeleteModal household={deleting.household} snapshotCount={deleting.snapshots.length} positionCount={deleting.snapshots.reduce((count, snapshot) => count + snapshot.positions.length, 0)} error={deleteError} saving={saving} onClose={() => setDeleting(null)} onSubmit={deleteClient} /> : null}
  </div>;
}

/** 再読み込みしても同じ担当者で絞ったままにする（履歴は積まない）。 */
function writeStaffIdToUrl(id: number | null) {
  const url = new URL(window.location.href);
  if (id === null) url.searchParams.delete("staffId");
  else url.searchParams.set("staffId", String(id));
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

/** 押すとその列で並べ替える見出し。向きは列ごとに1つ（「表示順」の選択肢と同じもの）だけ持つ。 */
/** 並べ替えを兼ねた列見出し。ブラウザは2ページ目以降に繰り返す見出しの中のボタンを描かないため、印刷中は文字だけにする。 */
function SortHeading({ label, mode, current, onSort, printing }: { label: string; mode: ClientSortMode; current: ClientSortMode; onSort: (mode: ClientSortMode) => void; printing: boolean }) {
  const active = mode === current;
  const Arrow = mode === "code" || mode === "kana" ? ArrowUp : ArrowDown;
  if (printing) return <span className="client-list-sort">{label}{active ? <Arrow aria-hidden="true" /> : null}</span>;
  return <button type="button" className="client-list-sort" aria-pressed={active} aria-label={`${label}：${CLIENT_SORT_MODES.find((option) => option.value === mode)?.label}に並べる`} onClick={() => onSort(mode)}>
    {label}{active ? <Arrow aria-hidden="true" /> : null}
  </button>;
}

/** 確認状況の印。件数だけだと開くまで中身が分からないので、先に直すものを1件名指しする。 */
function ClientQualityBadge({ client, onOpen }: { client: ClientSummary; onOpen: () => void }) {
  const [first, ...rest] = sortQualityIssues(qualityIssuesFor(client));
  if (!first) return <span className="client-quality-badge complete">確認済み</span>;
  return <button
    type="button"
    className={`client-quality-badge client-quality-button ${first.severity}`}
    aria-label={`${client.name}の確認事項を表示（${first.label}${rest.length > 0 ? `ほか${rest.length}件` : ""}）`}
    aria-haspopup="dialog"
    onClick={onOpen}
  ><AlertTriangle aria-hidden="true" /><span>{CLIENT_QUALITY_SHORT_LABELS[first.code]}</span>{rest.length > 0 ? <small>ほか{rest.length}件</small> : null}</button>;
}

function ClientQualityModal({ client, onClose }: { client: ClientSummary; onClose: () => void }) {
  const { dialogRef, onKeyDown } = useModalDialog<HTMLDivElement>({ onEscape: onClose });
  const issues = sortQualityIssues(qualityIssuesFor(client));
  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}>
    <div ref={dialogRef} tabIndex={-1} className="modal client-quality-modal" role="dialog" aria-modal="true" aria-labelledby="client-quality-title" aria-describedby="client-quality-help">
      <header><div><h2 id="client-quality-title">{client.name}の確認事項</h2><p>{client.clientCode}{client.latestFiscalYear ? `・${client.latestFiscalYear}年度` : ""}</p></div><button type="button" className="icon-button" aria-label="閉じる" onClick={onClose}><X /></button></header>
      <div className="client-quality-content">
        <p id="client-quality-help">項目を選ぶと修正画面を開きます。</p>
        <ul className="client-quality-issues">{issues.map((issue) => <li key={issue.code}>
          <Link className={`client-quality-issue ${issue.severity}`} href={`/customers/${client.id}/${issue.href}`} aria-label={`${issue.label}：修正画面を開く`}>
            <AlertTriangle aria-hidden="true" /><span><small>{issue.severity === "critical" ? "重要な不備" : "要確認"}</small><strong>{issue.label}</strong></span><span className="client-quality-fix">修正する<ChevronRight aria-hidden="true" /></span>
          </Link>
        </li>)}</ul>
      </div>
      <footer><button type="button" className="button secondary" onClick={onClose}>閉じる</button></footer>
    </div>
  </div>;
}

/**
 * 顧客行の「⋯」メニューから直接開ける画面。顧客を開いてからサイドバーで選び直す手間を省く。
 * 並びと名前は顧客を開いた後のサイドバー（dashboard.tsx の SECTIONS）に揃える ──
 * 同じ行き先が2通りの順で並んでいると、どちらの画面でも読み直すことになる。
 */
const CLIENT_MENU_SECTIONS = ["profile", "positions", "position-list", "balance"] as const;

function ClientRowActions({ client, busy, loading, onDelete }: { client: ClientSummary; busy: boolean; loading: boolean; onDelete: () => void }) {
  const items: ActionMenuItem[] = [
    ...CLIENT_MENU_SECTIONS.map((section) => ({ key: section, label: sectionLabels[section], icon: SECTION_ICONS[section], href: `/customers/${client.id}/${section}` })),
    { key: "delete", label: "顧客を削除", icon: Trash2, danger: true, onSelect: onDelete },
  ];
  return <ActionMenu id={`client-menu-${client.id}`} label={`${client.name}の操作`} items={items} busy={busy} loading={loading} className="client-row-actions" />;
}

function ClientCreateModal({ error, saving, onClose, onSubmit }: {
  error: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const currentYear = new Date().getFullYear();
  const [fiscalYear, setFiscalYear] = useState(String(currentYear));
  const [asOfDate, setAsOfDate] = useState(defaultAsOfDate(currentYear));
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy: saving, initialFocus: 'input[name="name"]' });

  function changeFiscalYear(value: string) {
    setFiscalYear(value);
    const year = Number(value);
    if (Number.isInteger(year) && year >= 1900 && year <= 2200) setAsOfDate(defaultAsOfDate(year));
  }

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal client-switcher-modal" role="dialog" aria-modal="true" aria-labelledby="client-create-title" aria-busy={saving}>
    <header><div><h2 id="client-create-title">顧客を追加</h2></div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header>
    <form className="client-create-form" onSubmit={onSubmit}>
      <p className="client-modal-guidance">新しい顧客専用の貸借対照表を作成します。既存顧客のデータとは分離して保存されます。</p>
      {error ? <p className="client-modal-error" role="alert"><AlertTriangle />{error}</p> : null}
      <div className="form-grid client-create-grid">
        <ClientFields />
        <label>開始年度<input name="fiscalYear" type="number" min="1900" max="2200" value={fiscalYear} onChange={(event) => changeFiscalYear(event.target.value)} required /></label>
        <div className="date-field">
          <label htmlFor="client-as-of-date">B/S基準日</label>
          <DateInput id="client-as-of-date" name="asOfDate" label="B/S基準日" min={`${fiscalYear}-01-01`} max={`${fiscalYear}-12-31`} value={asOfDate} onChange={setAsOfDate} describedBy="client-as-of-date-help" required />
          <small id="client-as-of-date-help" className="field-help">初期値は年度の1月1日です。必要な場合だけ変更してください。</small>
        </div>
      </div>
      <footer>
        {closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <>
          <button type="button" className="button secondary" onClick={requestClose} disabled={saving}>キャンセル</button>
          <button type="submit" className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" /> : <UserPlus />}登録して開く</button>
        </>}
      </footer>
    </form>
  </div></div>;
}
