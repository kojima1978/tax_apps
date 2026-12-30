"use client";

import { BenefitRecipientLines } from "@/components/benefit-recipient-lines";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DetailSubtotalRow } from "@/components/position-detail-subtotal";
import { positionDetailTableValue } from "@/lib/position-display";
import { DETAIL_PAGES, DETAIL_PRINT_WIDTHS, defaultColumns, detailColumns, detailPageGroup, matchesDetailPage, parseColumnPreferences, type DetailPage } from "@/lib/position-detail-pages";
import { triangleYenNumber, yenNumber } from "@/lib/format";
import { fiscalYearLabel, type Position, type Snapshot, valuationDetailLine } from "@/lib/portfolio-view";

/** 計算根拠の左に置く金額の列。左から並べる順。 */
const AMOUNT_KEYS = ["value", "死亡保険金", "死亡退職金"];

type Props = { snapshot: Snapshot; taxBurden: (position: Position) => number | null };

function cellText(position: Position, key: string, taxBurden: Props["taxBurden"]) {
  if (key === "受取人・取り分") return <BenefitRecipientLines position={position} />;
  if (key === "name") return position.name || "名称未登録";
  if (key === "value") return yenNumber.format(position.valueJpy);
  if (key === "tax") { const burden = taxBurden(position); return burden === null ? "—" : triangleYenNumber(burden); }
  if (key === "method") return position.valuationMethod || "金額を直接入力";
  if (key === "formula") return valuationDetailLine(position) || `入力額 ${position.valueJpy.toLocaleString("ja-JP")}円`;
  if (key === "currency") return position.currency;
  if (key === "original") return `${position.originalAmount.toLocaleString("ja-JP")} ${position.currency}`;
  if (key === "fx") return position.fxRate.toLocaleString("ja-JP");
  return positionDetailTableValue(position, key);
}

function PrintCategoryTable({ page, rows, taxBurden }: { page: DetailPage; rows: Position[]; taxBurden: Props["taxBurden"] }) {
  const columns = useMemo(() => detailColumns(page), [page]);
  const [preferences, setPreferences] = useState(() => defaultColumns(columns));
  useEffect(() => {
    try {
      // 入力画面で保存した科目別の列設定を、印刷表にもそのまま反映する。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreferences(parseColumnPreferences(localStorage.getItem(`pb.position-columns.v1.${page.key}`), columns));
    } catch { /* 保存領域を使えない場合は標準列で印刷する。 */ }
  }, [columns, page.key]);
  const visible = preferences.order
    .map((key) => columns.find((column) => column.key === key))
    .filter((column): column is typeof columns[number] => column !== undefined && column.key !== "method" && (preferences.visible.includes(column.key) || column.key === "formula"));
  // 右端の2列は、保存した列順にかかわらず全科目で「金額・計算根拠」にする。ほかの列は保存した列順のまま左に並べる。
  const amounts = visible.filter((column) => AMOUNT_KEYS.includes(column.key)).sort((a, b) => AMOUNT_KEYS.indexOf(a.key) - AMOUNT_KEYS.indexOf(b.key));
  const columnsInPrint = [...visible.filter((column) => !AMOUNT_KEYS.includes(column.key) && column.key !== "formula"), ...amounts, ...visible.filter((column) => column.key === "formula")];
  // 列をほぼ全部表示した表は、見出しの改行と余白の詰めで右端2列の幅を守る。
  const crowded = columnsInPrint.length > 13;
  // 入りきらない表でも「宅地」「上場株式」のような短い語は途中で割らず、長い文字の列だけを折り返す。
  const cellClass = (column: typeof columns[number], content: ReactNode) => `${column.alignment ?? "text"}${typeof content === "string" && column.key !== "formula" && content.length <= (crowded ? 4 : 10) ? " short" : ""}`;
  // 名称などの列が1つもないときは、残りの幅を No. に回して右端2列の幅を守る。
  const hasFlexible = columnsInPrint.some((column) => column.key !== "formula" && !AMOUNT_KEYS.includes(column.key));
  // 幅を決めるのは No. と右側の金額・計算根拠だけ。残りの列は中身の長さに合わせて自動で配分し、明細を1行に収める。
  const printWidth = (key: string) => key === "formula" ? DETAIL_PRINT_WIDTHS.basis : AMOUNT_KEYS.includes(key) ? DETAIL_PRINT_WIDTHS.amount : undefined;
  return <section className="position-detail-print-section">
    <header><h3>{detailPageGroup(page)} ／ {page.label}</h3><span>{rows.length}件</span></header>
    <table className="position-detail-print-table" data-category={page.category} data-property-type={page.propertyType} data-crowded={crowded || undefined}>
      <caption className="sr-only">{page.label}の明細</caption>
      <colgroup><col data-column="number" style={{ width: hasFlexible ? DETAIL_PRINT_WIDTHS.number : undefined }} />{columnsInPrint.map((column) => <col key={column.key} data-column={column.key} style={{ width: printWidth(column.key) }} />)}</colgroup>
      <thead><tr><th data-column="number" scope="col" className="number">No.</th>{columnsInPrint.map((column) => <th key={column.key} data-column={column.key} scope="col" className={column.alignment ?? "text"}>{column.label}</th>)}</tr></thead>
      <tbody>{rows.map((position, index) => <tr key={position.id}><td data-column="number" className="number" aria-label={`詳細番号 ${index + 1}`}>{index + 1}</td>{columnsInPrint.map((column) => { const content = cellText(position, column.key, taxBurden); return <td key={column.key} data-column={column.key} className={cellClass(column, content)}>{content}</td>; })}</tr>)}</tbody>
      <DetailSubtotalRow rows={rows} columns={columnsInPrint} taxBurden={taxBurden} />
    </table>
  </section>;
}

export function PositionDetailsPrintView({ snapshot, taxBurden }: Props) {
  const pages = DETAIL_PAGES.map((page) => ({ page, rows: snapshot.positions.filter((position) => matchesDetailPage(position, page)) })).filter(({ rows }) => rows.length > 0);
  return <div className="position-details-print">
    <header className="position-details-print-heading"><div><h2>資産・負債詳細</h2><p>科目別明細</p></div><span>{fiscalYearLabel(snapshot)}{snapshot.isCurrent ? "（現在）" : ""}</span></header>
    {pages.map(({ page, rows }) => <PrintCategoryTable key={page.key} page={page} rows={rows} taxBurden={taxBurden} />)}
    {pages.length === 0 ? <p className="print-empty-notice">登録されている資産・負債明細はありません。</p> : null}
  </div>;
}
