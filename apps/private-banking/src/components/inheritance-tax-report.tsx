import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import { AlertTriangle, Calculator, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { PersonName } from "@/components/person-name";
import { compactYen, dateJaWithWareki, yenNumber } from "@/lib/format";
import { taxCalcLabel, type InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { fiscalYearLabel, totals, type Portfolio, type Snapshot } from "@/lib/portfolio-view";

// 概算の読みやすさを優先し、表示は万円未満を切り捨てる。0円と正の端数は区別する。
function displayMoney(value: number) {
  const absolute = Math.abs(value);
  const sign = value < 0 ? "△" : "";
  if (absolute > 0 && absolute < 10_000) return `${sign}1万円未満`;
  return `${sign}${yenNumber.format(Math.floor(absolute / 10_000))}万円`;
}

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

export function InheritanceTaxReport({
  household,
  snapshot,
  planning,
  calculation,
  onRecalculate,
  recalculating,
}: {
  household: Portfolio["household"];
  snapshot: Snapshot;
  planning: Portfolio["planning"];
  calculation: InheritanceTaxCalculation;
  onRecalculate?: () => void;
  recalculating?: boolean;
}) {
  const currentTotals = totals(snapshot.positions);
  const familyChanged = calculation.familyComposition.hasSpouse !== planning.hasSpouse
    || calculation.familyComposition.selectedRank !== planning.heirRank
    || calculation.familyComposition.heirCount !== (planning.heirRank === "none" ? 0 : planning.heirCount);
  const balanceChanged = currentTotals.assets !== calculation.source.totalAssetsJpy
    || currentTotals.liabilities !== calculation.source.deductibleLiabilitiesJpy;
  const smallLotReduction = calculation.source.smallLotReductionJpy ?? 0;
  const retirementNonTaxableLimit = calculation.retirementDeathBenefitJpy > 0
    ? calculation.retirementNonTaxableLimitJpy
    : 5_000_000 * calculation.legalHeirCount;
  const estateBeforeCalculationUnit = calculation.source.estimatedNetEstateJpy - smallLotReduction;
  const inputAdjustment = calculation.inputEstateValueJpy - estateBeforeCalculationUnit;
  const roundingChanged = estateBeforeCalculationUnit >= 0 && inputAdjustment > 0;
  const isStale = roundingChanged || familyChanged || balanceChanged || (calculation.source.giftAdjustmentsSignature !== undefined && calculation.source.giftAdjustmentsSignature !== JSON.stringify(giftAdjustmentsOf(snapshot.giftAdjustments)));

  return <section className="inheritance-tax-report" aria-labelledby="inheritance-tax-report-title">
    <header className="inheritance-tax-report-heading">
      <div>
        <h1 id="inheritance-tax-report-title">相続税の概算</h1>
      </div>
      <dl>
        <div><dt>対象</dt><dd><PersonName name={household.name} /></dd></div>
        <div><dt>年度</dt><dd>{fiscalYearLabel(snapshot)}</dd></div>
      </dl>
    </header>

    {isStale ? <p className="tax-calc-stale" role="alert"><AlertTriangle /><span>{roundingChanged ? "概算用の端数処理を切捨てに変更しました。再計算すると新しい結果に更新されます。" : "計算後にB/S・家族情報・贈与記録が変更されています。最新条件で再計算してください。"}</span>{onRecalculate ? <button type="button" className="tax-calc-recalc" onClick={onRecalculate} disabled={recalculating}>{recalculating ? <LoaderCircle className="spin" /> : <RefreshCw />}{taxCalcLabel(recalculating ? "loading" : "idle", true)}</button> : null}</p> : null}

    <div className="tax-calc-columns">
      <article className="tax-calc-statement">
        <h2><Calculator />概算計算<small className="tax-calc-unit">単位：万円（1万円未満切捨て）</small></h2>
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
          {inputAdjustment !== 0 ? <MoneyRow label={estateBeforeCalculationUnit < 0 ? "遺産額の下限調整" : roundingChanged ? "旧計算の丸め調整（要再計算）" : "概算用の端数切捨て（万円未満）"} value={Math.abs(inputAdjustment)} operator={inputAdjustment > 0 ? "＋" : "−"} /> : null}
          <MoneyRow label="相続税計算上の遺産額" value={calculation.estateValueJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="③ 基礎控除額" value={calculation.basicDeductionJpy} operator="−" />
          <MoneyRow label="課税遺産総額" value={calculation.taxableEstateJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="相続税の総額（加算・控除前）" value={calculation.totalTaxBeforeDeductionsJpy} rate={calculation.effectiveTaxRateBeforeDeductions} operator="＝" emphasis="total" />
        </div>
        <p className="tax-calc-display-note">表示端数の切捨てにより、内訳と合計が一致しない場合があります。</p>
      </article>

      <article className="tax-calc-basis">
        <h2><ShieldCheck />計算根拠</h2>
        <ol>
          <li><strong>{calculation.insuranceDeathBenefitJpy > 0 ? "① " : ""}生命保険金の非課税額</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.insuranceNonTaxableLimitJpy)}。<br />実際の非課税額：{compactYen(calculation.insuranceNonTaxableAmountJpy)}（対象となる保険金が上限）。</p></li>
          <li><strong>{calculation.retirementDeathBenefitJpy > 0 ? "② " : ""}死亡退職金の非課税額</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(retirementNonTaxableLimit)}。<br />実際の非課税額：{compactYen(calculation.retirementNonTaxableAmountJpy)}（対象となる退職金が上限）。<br />生命保険金とは別枠で適用します。</p></li>
          {calculation.giftAdjustmentsApplied && (snapshot.giftAdjustments?.assets.length ?? 0) > 0 ? <li><strong>生前贈与の加算</strong><p>登録済みの加算対象額を相続税計算上の遺産額に含めています。</p></li> : null}
          <li><strong>③ 基礎控除額</strong><p>3,000万円 ＋ 600万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.basicDeductionJpy)}。</p></li>
          <li><strong>相続税の総額</strong><p>課税遺産総額を法定相続分で按分し、各法定取得額に速算税率を適用して合計。</p></li>
        </ol>
        <div className="tax-calc-assumptions">
          <strong>概算の前提</strong>
          <p>B/S登録額に基づく、2割加算・各種税額控除前の総額です。</p>
          <p>小規模宅地等の特例：{smallLotReduction > 0 ? "選択宅地に概算適用" : "未適用"}</p>
          <p>ルール基準日：{dateJaWithWareki(calculation.taxRuleAsOf)}</p>
          <p>※ 申告税額・各人の納付税額ではありません。</p>
        </div>
      </article>
    </div>

  </section>;
}
