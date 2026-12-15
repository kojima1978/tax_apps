import { PersonName } from "@/components/person-name";
import { compactYen } from "@/lib/format";
import { fiscalYearLabel, type Portfolio, type Snapshot } from "@/lib/portfolio-view";
import { TAX_QUICK_TABLE_STEP_JPY, familyCompositionLabel, quickTableManYen, quickTableRate, type TaxQuickTable } from "@/lib/tax-quick-table";

/**
 * 印刷の「相続税の早見表」。相続税シミュレーターの早見表から、概算と同じ相続人の構成で
 * 課税価格の合計額の前後21行を A4 横1ページに載せる。最も近い行に網掛けと「該当」の印。
 */
export function TaxQuickTablePrintView({ household, snapshot, table }: {
  household: Portfolio["household"];
  snapshot: Snapshot;
  table: TaxQuickTable;
}) {
  const { hasSpouse } = table.familyComposition;
  const first = table.rows[0].estateValueJpy;
  const last = table.rows[table.rows.length - 1].estateValueJpy;
  return <section className="tax-quick-table-print" aria-labelledby="tax-quick-table-print-title">
    <header className="inheritance-tax-report-heading">
      <div><h1 id="tax-quick-table-print-title">相続税の早見表</h1></div>
      <dl>
        <div><dt>対象</dt><dd><PersonName name={household.name} /></dd></div>
        <div><dt>年度</dt><dd>{fiscalYearLabel(snapshot)}</dd></div>
      </dl>
    </header>
    <dl className="report-print-assumptions">
      <div><dt>相続人の構成</dt><dd>{familyCompositionLabel(table.familyComposition)}</dd></div>
      <div><dt>課税価格の合計額（相続税の概算）</dt><dd>{compactYen(table.estateValueJpy)}</dd></div>
      <div><dt>表の範囲</dt><dd>{compactYen(first)}〜{compactYen(last)}（{compactYen(TAX_QUICK_TABLE_STEP_JPY)}刻み）</dd></div>
    </dl>
    <table className={`secondary-sim-table tax-quick-table${hasSpouse ? " tax-quick-table--spouse" : ""}`}>
      <caption className="sr-only">相続財産ごとの相続税額と負担率</caption>
      <thead>
        {hasSpouse ? <>
          <tr>
            <th scope="col" rowSpan={2}>相続財産</th>
            <th scope="colgroup" colSpan={3} className="tax-quick-table-group">1次相続（配偶者あり）</th>
            <th scope="colgroup" colSpan={2} className="tax-quick-table-group">2次相続（配偶者なし）</th>
          </tr>
          <tr>
            <th scope="col" className="number">相続税の総額<span>（万円）</span></th>
            <th scope="col" className="number">負担率</th>
            <th scope="col" className="number">配偶者の税額軽減後<span>（万円）</span></th>
            <th scope="col" className="number">相続税の総額<span>（万円）</span></th>
            <th scope="col" className="number">負担率</th>
          </tr>
        </> : <tr>
          <th scope="col">相続財産</th>
          <th scope="col" className="number">相続税の総額<span>（万円）</span></th>
          <th scope="col" className="number">負担率</th>
        </tr>}
      </thead>
      <tbody>
        {table.rows.map((row) => {
          const nearest = row.estateValueJpy === table.nearestJpy;
          return <tr key={row.estateValueJpy} className={nearest ? "secondary-sim-best" : undefined}>
            <th scope="row">{compactYen(row.estateValueJpy)}{nearest ? <span className="secondary-sim-badge">該当</span> : null}</th>
            <td className={`number${hasSpouse ? "" : " emphasis"}`}>{quickTableManYen(row.totalTaxJpy)}</td>
            <td className="number">{quickTableRate(row.effectiveTaxRate)}</td>
            {hasSpouse ? <>
              <td className="number emphasis">{quickTableManYen(row.taxAfterSpouseDeductionJpy)}</td>
              <td className="number">{row.secondary ? quickTableManYen(row.secondary.totalTaxJpy) : "—"}</td>
              <td className="number">{row.secondary ? quickTableRate(row.secondary.effectiveTaxRate) : "—"}</td>
            </> : null}
          </tr>;
        })}
      </tbody>
    </table>
    <ul className="report-print-premises">
      <li>相続税シミュレーターの早見表と同じ計算です。相続財産は課税価格の合計額（基礎控除前）、税額は万円未満を切り捨てて表示しています。</li>
      {hasSpouse ? <li>配偶者の税額軽減後は、配偶者が法定相続分を取得した場合の額です。2次相続は、同じ額の財産を配偶者のいない構成で相続した場合の額で、1次で配偶者が取得した財産や配偶者の固有財産は反映していません（二次相続の試算を参照）。</li> : null}
      <li>2割加算・各種税額控除・生命保険金等の受取人による按分は考慮していないため、相続税の概算とは一致しない場合があります。</li>
    </ul>
  </section>;
}
