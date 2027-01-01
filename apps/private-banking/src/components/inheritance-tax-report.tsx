import Link from "next/link";
import { ChartColumnStacked, AlertTriangle, Calculator, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { PersonName } from "@/components/person-name";
import { ScrollRegion } from "@/components/scroll-region";
import { compactYen, yenNumber } from "@/lib/format";
import { legalShareTaxRows } from "@/lib/inheritance-tax-brackets";
import { taxCalcLabel, type InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { smallLotSharedLimitNote } from "@/lib/small-lot-valuation";
import { inheritanceTaxStaleness } from "@/lib/inheritance-tax-integration";
import { fiscalYearLabel, type Portfolio, type Snapshot } from "@/lib/portfolio-view";

// 金額の丸めと「億」の書き方は貸借対照表と同じ compactYen に揃える（同じ資産合計が画面ごとに1万円ずれて見えないように）。
// 計算そのものの端数処理は変えていない。0円と正の端数は区別する。
/** 0円ではないが1万円に満たない金額の書き方。それ以外は null。 */
function underOneManYen(value: number) {
  return value !== 0 && Math.abs(value) < 10_000 ? `${value < 0 ? "△" : ""}1万円未満` : null;
}

/** 表の中の金額。単位（万円）は表の見出しに書くので数字だけ。 */
const displayManYen = (value: number) => underOneManYen(value)
  ?? `${value < 0 ? "△" : ""}${yenNumber.format(Math.round(Math.abs(value) / 10_000))}`;

const displayMoney = (value: number) => underOneManYen(value) ?? compactYen(value);

function MoneyRow({
  label,
  value,
  operator,
  emphasis,
  rate,
}: {
  label: string;
  value: number;
  operator?: "−" | "＋" | "＝";
  emphasis?: "subtotal" | "total";
  /** 税額の行に添える実効税率(%)。報告の要点なのでバッジで目立たせる。 */
  rate?: number;
}) {
  return <div className={`tax-calc-money-row ${emphasis ?? ""}`}>
    <span className="tax-calc-operator">{operator ?? ""}</span>
    <span>{label}{rate === undefined ? null : <small className="tax-calc-rate-badge">実効税率 <b>{rate.toFixed(1)}%</b></small>}</span>
    <strong>{displayMoney(value)}</strong>
  </div>;
}

/** 相続税の総額の計算過程。相続人ごとに法定取得額へ速算表を当て、税額を合計する。 */
function LegalShareTaxTable({ calculation, chartHref }: { calculation: InheritanceTaxCalculation; chartHref?: string }) {
  const rows = legalShareTaxRows(calculation);
  if (calculation.taxableEstateJpy <= 0) return <p>課税遺産総額が0円のため、相続税はかかりません。</p>;
  // 相続人ごとの内訳を持たない計算結果は無い想定だが、そのときは説明文だけにする。
  if (rows.length === 0) return <p>課税遺産総額を法定相続分で分け、それぞれ速算表で計算して合計します。</p>;
  return <>
    <p>課税遺産総額を法定相続分で分け、それぞれ速算表で計算して合計します。</p>
    <ScrollRegion label="相続税の総額の計算過程" className="table-scroll tax-calc-share-scroll"><table className="tax-calc-share-table">
      <caption>単位：万円</caption>
      <colgroup>
        <col className="tax-calc-heir-col" />
        <col className="tax-calc-share-col" />
        <col className="tax-calc-acquisition-col" />
        <col className="tax-calc-rate-col" />
        <col className="tax-calc-deduction-col" />
        <col className="tax-calc-amount-col" />
      </colgroup>
      <thead><tr><th scope="col">相続人</th><th scope="col">法定<wbr />相続分</th><th scope="col">法定相続分に<wbr />応ずる<wbr />取得金額</th><th scope="col">税率</th><th scope="col">控除額</th><th scope="col">税額</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.label}-${index}`}>
        <th scope="row">{row.named ? <span className="tax-calc-heir-name"><PersonName name={row.label} /></span> : row.label}</th>
        <td>{row.share}</td>
        <td>{displayManYen(row.legalShareAmountJpy)}</td>
        <td>{row.ratePercent}%</td>
        <td>{displayManYen(row.deductionJpy)}</td>
        <td>{displayManYen(row.taxJpy)}</td>
      </tr>)}</tbody>
      <tfoot><tr>
        <th scope="row">合計</th>
        <td />
        <td>{displayManYen(rows.reduce((sum, row) => sum + row.legalShareAmountJpy, 0))}</td>
        <td />
        <td />
        <td>{displayManYen(calculation.totalTaxBeforeDeductionsJpy)}</td>
      </tr></tfoot>
    </table></ScrollRegion>
    {chartHref ? <Link className="tax-calc-chart-link" href={chartHref}><ChartColumnStacked />税率の段ごとの計算をグラフで見る</Link> : null}
  </>;
}

export function InheritanceTaxReport({
  snapshot,
  planning,
  familyMembers,
  calculation,
  onRecalculate,
  recalculating,
  progressiveTaxHref,
}: {
  snapshot: Snapshot;
  planning: Portfolio["planning"];
  familyMembers: Portfolio["familyMembers"];
  calculation: InheritanceTaxCalculation;
  onRecalculate?: () => void;
  recalculating?: boolean;
  /** 同じ計算を段ごとに積み上げて見せる「超過累進税率の計算」の画面。 */
  progressiveTaxHref?: string;
}) {
  const staleness = inheritanceTaxStaleness({ planning, familyMembers }, snapshot, calculation);
  const smallLotReduction = calculation.source.smallLotReductionJpy ?? 0;
  // 計算側は対象の資産が無いと限度額を 0 で返す。説明は「500万円 × 人数」の式なので、
  // 支給なしでも式どおりの限度額を出す（非課税額そのものは計算側の値のまま）。
  const nonTaxableLimit = (limitJpy: number) => limitJpy > 0 ? limitJpy : 5_000_000 * calculation.legalHeirCount;
  const insuranceNonTaxableLimit = nonTaxableLimit(calculation.insuranceNonTaxableLimitJpy);
  const retirementNonTaxableLimit = nonTaxableLimit(calculation.retirementNonTaxableLimitJpy);
  const estateBeforeCalculationUnit = calculation.source.estimatedNetEstateJpy - smallLotReduction;
  const inputAdjustment = calculation.inputEstateValueJpy - estateBeforeCalculationUnit;

  return <section className="inheritance-tax-report" aria-labelledby="inheritance-tax-report-title">
    <header className="inheritance-tax-report-heading">
      <div>
        <h1 id="inheritance-tax-report-title">相続税の概算</h1>
      </div>
      <dl>
        <div><dt>年度</dt><dd>{fiscalYearLabel(snapshot)}</dd></div>
      </dl>
    </header>

    {staleness !== "fresh" ? <p className="tax-calc-stale" role="alert"><AlertTriangle /><span>{staleness === "rounding" ? "概算用の端数処理を切捨てに変更しました。再計算すると新しい結果に更新されます。" : "計算後にB/S・家族情報・贈与記録が変更されています。最新条件で再計算してください。"}</span>{onRecalculate ? <button type="button" className="tax-calc-recalc" onClick={onRecalculate} disabled={recalculating}>{recalculating ? <LoaderCircle className="spin" /> : <RefreshCw />}{taxCalcLabel(Boolean(recalculating), true)}</button> : null}</p> : null}

    <div className="tax-calc-columns">
      <article className="tax-calc-statement">
        <h2><Calculator />概算計算<small className="tax-calc-unit">1万円未満は四捨五入</small></h2>
        {smallLotReduction > 0 ? <p className="tax-calc-display-note" role="note"><strong>小規模宅地等の特例：明細ごとの減額を合計した概算です。</strong>{smallLotSharedLimitNote}共通の限度面積を超えると、相続税が過少に表示される場合があります。</p> : null}
        <div className="tax-calc-money-list">
          <MoneyRow label="金融資産・保険資産" value={calculation.source.financialAssetsJpy} />
          <MoneyRow label="不動産" value={calculation.source.realEstateJpy} />
          <MoneyRow label="事業関連資産" value={calculation.source.businessAssetsJpy} />
          <MoneyRow label="その他資産" value={calculation.source.otherAssetsJpy} />
          <MoneyRow label="資産 合計" value={calculation.source.totalAssetsJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="債務・葬儀費用等" value={calculation.source.deductibleLiabilitiesJpy} operator="−" />
          <MoneyRow label="純資産" value={calculation.source.estimatedNetEstateJpy} operator="＝" emphasis="subtotal" />
          {smallLotReduction > 0 ? <MoneyRow label="小規模宅地等の特例（概算）" value={smallLotReduction} operator="−" /> : null}
          {calculation.insuranceSurrenderValueJpy > 0 ? <MoneyRow label="生命保険の解約返戻金" value={calculation.insuranceSurrenderValueJpy} operator="−" /> : null}
          {calculation.insuranceDeathBenefitJpy > 0 ? <MoneyRow label="死亡保険金" value={calculation.insuranceDeathBenefitJpy} operator="＋" /> : null}
          {calculation.insuranceDeathBenefitJpy > 0 ? <MoneyRow label="① 生命保険金の非課税額" value={calculation.insuranceNonTaxableAmountJpy} operator="−" /> : null}
          {calculation.retirementSurrenderValueJpy > 0 ? <MoneyRow label="退職金の解約返戻金" value={calculation.retirementSurrenderValueJpy} operator="−" /> : null}
          {calculation.retirementDeathBenefitJpy > 0 ? <MoneyRow label="死亡退職金" value={calculation.retirementDeathBenefitJpy} operator="＋" /> : null}
          {calculation.retirementDeathBenefitJpy > 0 ? <MoneyRow label="② 死亡退職金の非課税額" value={calculation.retirementNonTaxableAmountJpy} operator="−" /> : null}
          {(calculation.giftAdditionJpy ?? 0) > 0 ? <MoneyRow label="生前贈与の加算対象額" value={calculation.giftAdditionJpy!} operator="＋" /> : null}
          {estateBeforeCalculationUnit < 0 ? <MoneyRow label="遺産額の下限調整" value={Math.abs(inputAdjustment)} operator="＋" /> : null}
          <MoneyRow label="相続税計算上の遺産額" value={calculation.estateValueJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="③ 基礎控除額" value={calculation.basicDeductionJpy} operator="−" />
          <MoneyRow label="課税遺産総額" value={calculation.taxableEstateJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="相続税の総額（加算・控除前）" value={calculation.totalTaxBeforeDeductionsJpy} rate={calculation.effectiveTaxRateBeforeDeductions} operator="＝" emphasis="total" />
        </div>
        <p className="tax-calc-display-note">表示の四捨五入により、内訳と合計が一致しない場合があります。</p>
      </article>

      <article className="tax-calc-basis">
        <h2><ShieldCheck />計算根拠</h2>
        <ol>
          <li><strong>① 生命保険金の非課税額</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(insuranceNonTaxableLimit)}。</p></li>
          <li><strong>② 死亡退職金の非課税額（生命保険金とは別枠）</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(retirementNonTaxableLimit)}。</p></li>
          {calculation.giftAdjustmentsApplied && (snapshot.giftAdjustments?.assets.length ?? 0) > 0 ? <li><strong>生前贈与の加算</strong><p>登録済みの加算対象額を相続税計算上の遺産額に含めています。</p></li> : null}
          <li><strong>③ 基礎控除額</strong><p>3,000万円 ＋ 600万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.basicDeductionJpy)}。</p></li>
          <li><strong>相続税の総額</strong><LegalShareTaxTable calculation={calculation} chartHref={progressiveTaxHref} /></li>
        </ol>
        <div className="tax-calc-assumptions">
          <strong>概算の前提</strong>
          <p>B/S登録額に基づく、2割加算・各種税額控除前の総額です。</p>
          <p>小規模宅地等の特例：{smallLotReduction > 0 ? "選択宅地に概算適用" : "未適用"}</p>
        </div>
      </article>
    </div>

  </section>;
}
