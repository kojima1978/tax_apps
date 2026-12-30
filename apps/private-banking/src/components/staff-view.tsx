"use client";

import { AlertTriangle, ExternalLink, LoaderCircle, RefreshCw, Search, UserCog } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackToClientList } from "@/components/back-to-client-list";
import { ListPager, PageSizeSelect } from "@/components/list-pager";
import { PanelHeader } from "@/components/panel-header";
import { usePrinting } from "@/components/use-printing";
import { API_BASE } from "@/lib/api";
import { matchesSearchTerms, searchTerms } from "@/lib/clients";
import { needsPaging, PAGE_SIZE_DEFAULT, pageSlice } from "@/lib/pagination";
import type { Staff } from "@/lib/staff";
import type { StaffDirectorySyncResult } from "@/lib/staff-directory/sync";

/** 社員台帳の画面（ゲートウェイ経由で同じホストに居る） */
const STAFF_DIRECTORY_PAGE = "/staff-directory/";

type StatusFilter = "active" | "retired" | "unlinked" | "all";
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "在籍" },
  { value: "retired", label: "退職" },
  { value: "unlinked", label: "未連携" },
  { value: "all", label: "すべて" },
];

const isUnlinked = (row: Staff) => row.staffDirectoryId === null;
const matchesStatus = (row: Staff, status: StatusFilter) => {
  if (status === "all") return true;
  if (status === "unlinked") return isUnlinked(row);
  if (isUnlinked(row)) return false;
  return status === "active" ? row.isActive : !row.isActive;
};

const syncTime = (iso: string) => new Date(iso).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * 担当者の一覧。顧客一覧の「担当者」から開く独立した画面。
 *
 * 担当者は社員台帳（staff-directory）の写しなので、ここでは追加・修正・退職をしない
 * （台帳で直せば、次にこの画面か選択欄を開いたとき＝最大5分後に写る）。見せるのは
 * 担当件数と、台帳に居ない「未連携」の担当者 ── 未連携の人は選択の候補から外れ、
 * 担当していた顧客の「担当 ○○」だけが残るので、顧客側で担当者を選び直してもらう。
 */
export function StaffView() {
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [sync, setSync] = useState<StaffDirectorySyncResult | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE_DEFAULT);
  const [page, setPage] = useState(1);
  // 印刷はページ送りで隠れている人も含め、絞り込んだ全員を出す（不動産一覧と同じ）
  const printing = usePrinting();

  const load = useCallback(async () => {
    try {
      // 一覧の GET が期限切れなら写し直すので、状況はその後に読む
      const response = await fetch(`${API_BASE}/staff`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setStaff(await response.json() as Staff[]);
      const syncResponse = await fetch(`${API_BASE}/staff-directory`, { cache: "no-store" });
      if (syncResponse.ok) setSync(await syncResponse.json() as StaffDirectorySyncResult | null);
    } catch {
      setStaff((current) => current ?? []);
      setError("担当者の一覧を読み込めませんでした。");
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function resync() {
    if (syncing) return;
    setSyncing(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/staff-directory`, { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error();
      setSync(await response.json() as StaffDirectorySyncResult);
      await load();
    } catch {
      setError("社員台帳から読み直せませんでした。");
    } finally {
      setSyncing(false);
    }
  }

  const visibleStaff = useMemo(() => {
    const terms = searchTerms(query);
    return (staff ?? []).filter((row) => matchesStatus(row, status)
      && matchesSearchTerms([row.staffCode, row.name, row.nameKana, row.department], terms));
  }, [staff, query, status]);
  const paged = useMemo(() => pageSlice(visibleStaff, page, pageSize), [visibleStaff, page, pageSize]);
  const unlinkedCount = (staff ?? []).filter(isUnlinked).length;
  // フリガナは台帳で入れていない間は全員空なので、列ごと出さない（「—」が並ぶだけになる）。
  // 判定は絞り込み前の全員で ── 検索や在籍状態の切り替えで列が出たり消えたりしないように。
  const showKana = (staff ?? []).some((row) => row.nameKana.trim() !== "");

  return <div className="staff-page">
    <div className="page-heading"><div><BackToClientList /><h1>担当者</h1><p>担当者は社員台帳の写しです。追加・修正・退職は社員台帳で行います。</p></div></div>
    {error ? <p className="error-banner" role="alert"><AlertTriangle />{error}</p> : null}
    {sync && !sync.ok ? <p className="error-banner" role="alert"><AlertTriangle />{syncTime(sync.at)} に社員台帳から読み直せませんでした（{sync.error}）。前回までの写しで表示しています。</p> : null}
    {unlinkedCount > 0
      ? <p className="error-banner" role="status"><AlertTriangle />社員台帳に居ない担当者が{unlinkedCount}人います（在籍状態「未連携」）。候補には出ないので、担当している顧客は担当者を選び直してください。</p>
      : null}
    <article className="panel staff-panel">
      <PanelHeader
        title="担当者の一覧"
        subtitle="社員台帳で保存すると数秒でここへ写ります。写っていないときは「今すぐ読み直す」を押します。"
        action={<div className="staff-sync-actions">
          <a className="button secondary" href={STAFF_DIRECTORY_PAGE} target="_blank" rel="noreferrer"><ExternalLink />社員台帳を開く</a>
          <button type="button" className="button secondary" onClick={() => { void resync(); }} disabled={syncing}>{syncing ? <LoaderCircle className="spin" /> : <RefreshCw />}今すぐ読み直す</button>
        </div>}
      />
      <div className="staff-panel-body">
        {sync?.lastSuccessAt ? <p className="staff-sync-time">最終の読み直し: {syncTime(sync.lastSuccessAt)}</p> : null}
        <div className="staff-list-toolbar">
          <label className="staff-list-search"><span>検索</span><div><Search aria-hidden="true" /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="氏名・カナ・コード・部署" /></div></label>
          <label><span>在籍状態</span><select value={status} onChange={(event) => { setStatus(event.target.value as StatusFilter); setPage(1); }}>{STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          {needsPaging(staff?.length ?? 0) ? <PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setPage(1); }} /> : null}
          <p aria-live="polite">{visibleStaff.length}件（全{staff?.length ?? 0}件中）</p>
        </div>
        {/* 紙には入力欄の代わりに、どの条件で絞った何人かを1行で出す */}
        <p className="staff-print-conditions">在籍状態：{STATUS_OPTIONS.find((option) => option.value === status)?.label}{query.trim() ? `／検索：${query.trim()}` : ""}　{visibleStaff.length}件（全{staff?.length ?? 0}件中）</p>

        {staff === null
          ? <p className="staff-loading"><LoaderCircle className="spin" />読み込んでいます</p>
          : staff.length === 0
            ? <p className="staff-empty"><UserCog />担当者がまだいません。社員台帳で登録してください。</p>
            : visibleStaff.length === 0
              ? <p className="staff-empty"><UserCog />条件に一致する担当者がいません。</p>
              : <>
              {/* この囲みと見出しは印刷用。紙では表とその見出しとして扱わせ、列見出しを各ページに繰り返す。 */}
              <div className="staff-table">
              <div className="staff-print-head-group"><div className="staff-row staff-print-head">
                <div className={`staff-row-fields${showKana ? "" : " no-kana"}`}>
                  <span>コード</span>
                  <span>氏名</span>
                  {showKana ? <span>フリガナ</span> : null}
                  <span>部署</span>
                </div>
                <span className="staff-row-meta">担当顧客</span>
              </div></div>
              <ul className="staff-list">
                {(printing ? visibleStaff : paged.rows).map((row) => <li key={row.id} className={`staff-row${row.isActive && !isUnlinked(row) ? "" : " is-retired"}`} aria-label={row.name}>
                  <div className={`staff-row-fields${showKana ? "" : " no-kana"}`}>
                    <span className="staff-code">{row.staffCode}</span>
                    <span>{row.name}</span>
                    {showKana ? <span>{row.nameKana}</span> : null}
                    <span>{row.department}</span>
                  </div>
                  <span className="staff-row-meta">
                    {isUnlinked(row) ? <span className="staff-retired-tag">未連携</span> : row.isActive ? null : <span className="staff-retired-tag">退職</span>}
                    {row.clientCount === 0 ? "担当なし" : `担当 ${row.clientCount}件`}
                  </span>
                </li>)}
              </ul>
              </div>
              {needsPaging(staff?.length ?? 0) ? <ListPager
                label="担当者の一覧のページ切り替え"
                total={visibleStaff.length}
                from={paged.from}
                shown={paged.rows.length}
                current={paged.current}
                last={paged.last}
                onChange={setPage}
              /> : null}</>}
      </div>
    </article>
  </div>;
}
