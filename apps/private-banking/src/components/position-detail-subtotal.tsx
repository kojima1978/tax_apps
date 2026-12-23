import { type DetailColumn } from "@/lib/position-detail-pages";
import { type Position, deemedBenefitJpy, hasDeemedBenefit } from "@/lib/portfolio-view";
import { triangleYenNumber, yenNumber } from "@/lib/format";

export function DetailSubtotalRow({ rows, columns, taxBurden, withActions = false, pinnedKey }: {
  rows: Position[]; columns: DetailColumn[]; taxBurden: (position: Position) => number | null; withActions?: boolean;
  /** 画面で左に固定している列。小計の行も同じ列を固定する。 */
  pinnedKey?: string;
}) {
  function total(key: string) {
    if (key === "value") return yenNumber.format(rows.reduce((sum, row) => sum + row.valueJpy, 0));
    if (key === "死亡保険金" || key === "死亡退職金") return rows.every(hasDeemedBenefit) ? yenNumber.format(rows.reduce((sum, row) => sum + deemedBenefitJpy(row), 0)) : "—";
    if (key === "tax") {
      const amounts = rows.map(taxBurden);
      return amounts.length && amounts.every((amount) => amount !== null) ? triangleYenNumber(amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0)) : "—";
    }
    return "";
  }
  return <tfoot className="position-detail-subtotal"><tr><th scope="row" data-column="number" className={withActions ? "fixed-number" : undefined}>小計</th>{columns.map((column) => <td key={column.key} data-column={column.key} className={`${column.key === pinnedKey ? "fixed-name " : ""}${column.alignment ?? "text"}`}>{total(column.key)}</td>)}{withActions ? <td className="category-row-actions-cell" colSpan={2} /> : null}</tr></tfoot>;
}
