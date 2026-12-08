import { giftAdjustmentsOf } from "@/lib/gift-adjustments";
import { AlertTriangle, Calculator, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { PersonName } from "@/components/person-name";
import { compactYen, dateJaWithWareki, yenNumber } from "@/lib/format";
import { taxCalcLabel, type InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { fiscalYearLabel, totals, type Portfolio, type Snapshot } from "@/lib/portfolio-view";

// 計算の途中式を追えるよう、万円未満の端数も省略しない。
function exactMoney(value: number) {
  const absolute = Math.abs(value);
  const whole = Math.trunc(absolute / 10_000) * 10_000;
  const remainder = absolute - whole;
  if (remainder === 0) return value === 0 ? "0円" : compactYen(value);
  return `${value < 0 ? "△" : ""}${whole ? compactYen(whole).slice(0, -1) : ""}${yenNumber.format(remainder)}円`;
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
    <strong>{exactMoney(value)}</strong>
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
  const isStale = familyChanged || balanceChanged || (calculation.source.giftAdjustmentsSignature !== undefined && calculation.source.giftAdjustmentsSignature !== JSON.stringify(giftAdjustmentsOf(snapshot.giftAdjustments)));
  const smallLotReduction = calculation.source.smallLotReductionJpy ?? 0;
  const estateBeforeCalculationUnit = calculation.source.estimatedNetEstateJpy - smallLotReduction;
  const inputAdjustment = calculation.inputEstateValueJpy - estateBeforeCalculationUnit;
  const spouseDeduction = calculation.heirs.reduce((sum, heir) => sum + heir.spouseDeductionJpy, 0);
  const surcharge = calculation.heirs.reduce((sum, heir) => sum + heir.surchargeAmountJpy, 0);
  // 受取人へ帰属させた課税対象のみなし相続財産。
  const deemedAttributed = calculation.heirs.reduce((sum, heir) => sum + heir.deemedTaxableJpy, 0);
  const actualAcquisitions = calculation.acquisitionAllocationMode === "ACTUAL";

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

    {isStale ? <p className="tax-calc-stale" role="alert"><AlertTriangle /><span>計算後にB/S・家族情報・贈与記録が変更されています。最新条件で再計算してください。</span>{onRecalculate ? <button type="button" className="tax-calc-recalc" onClick={onRecalculate} disabled={recalculating}>{recalculating ? <LoaderCircle className="spin" /> : <RefreshCw />}{taxCalcLabel(recalculating ? "loading" : "idle", true)}</button> : null}</p> : null}

    <div className="tax-calc-columns">
      <article className="tax-calc-statement">
        <h2><Calculator />概算計算</h2>
        <div className="tax-calc-money-list">
          <MoneyRow label="金融資産・保険資産" value={calculation.source.financialAssetsJpy} />
          <MoneyRow label="不動産" value={calculation.source.realEstateJpy} />
          <MoneyRow label="事業関連資産" value={calculation.source.businessAssetsJpy} />
          <MoneyRow label="その他資産" value={calculation.source.otherAssetsJpy} />
          <MoneyRow label="登録財産評価額 合計" value={calculation.source.totalAssetsJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="債務・葬儀費用等" value={calculation.source.deductibleLiabilitiesJpy} operator="−" />
          <MoneyRow label="登録額基準の正味財産" value={calculation.source.estimatedNetEstateJpy} operator="＝" emphasis="subtotal" />
          {smallLotReduction > 0 ? <MoneyRow label="小規模宅地等の特例（概算）" value={smallLotReduction} operator="−" /> : null}
          {inputAdjustment !== 0 ? <MoneyRow label={estateBeforeCalculationUnit < 0 ? "遺産額の下限・端数調整" : "計算単位の端数調整"} value={Math.abs(inputAdjustment)} operator={inputAdjustment > 0 ? "＋" : "−"} /> : null}
          {calculation.insuranceSurrenderValueJpy > 0 ? <MoneyRow label="生命保険の解約返戻金" value={calculation.insuranceSurrenderValueJpy} operator="−" /> : null}
          {calculation.insuranceDeathBenefitJpy > 0 ? <MoneyRow label="死亡保険金" value={calculation.insuranceDeathBenefitJpy} operator="＋" /> : null}
          {calculation.insuranceDeathBenefitJpy > 0 ? <MoneyRow label="① 生命保険金の非課税額" value={calculation.insuranceNonTaxableAmountJpy} operator="−" /> : null}
          {calculation.retirementSurrenderValueJpy > 0 ? <MoneyRow label="退職金の解約返戻金" value={calculation.retirementSurrenderValueJpy} operator="−" /> : null}
          {calculation.retirementDeathBenefitJpy > 0 ? <MoneyRow label="死亡退職金" value={calculation.retirementDeathBenefitJpy} operator="＋" /> : null}
          {calculation.retirementDeathBenefitJpy > 0 ? <MoneyRow label="② 死亡退職金の非課税額" value={calculation.retirementNonTaxableAmountJpy} operator="−" /> : null}
          {(calculation.giftAdditionJpy ?? 0) > 0 ? <MoneyRow label="生前贈与の加算対象額" value={calculation.giftAdditionJpy!} operator="＋" /> : null}
          <MoneyRow label="相続税計算上の遺産額" value={calculation.estateValueJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="③ 基礎控除額" value={calculation.basicDeductionJpy} operator="−" />
          <MoneyRow label="課税遺産総額" value={calculation.taxableEstateJpy} operator="＝" emphasis="subtotal" />
          <MoneyRow label="相続税の総額" value={calculation.totalTaxBeforeDeductionsJpy} rate={calculation.effectiveTaxRateBeforeDeductions} />
          {surcharge > 0 ? <MoneyRow label="相続税額の2割加算" value={surcharge} operator="＋" /> : null}
          {(calculation.calendarGiftCreditJpy ?? 0) > 0 ? <MoneyRow label="暦年課税の贈与税額控除" value={calculation.calendarGiftCreditJpy!} operator="−" /> : null}
          {spouseDeduction > 0 ? <MoneyRow label="配偶者の税額軽減" value={spouseDeduction} operator="−" /> : null}
          {(calculation.settlementGiftCreditJpy ?? 0) > 0 ? <MoneyRow label="相続時精算課税の贈与税額控除" value={calculation.settlementGiftCreditJpy!} operator="−" /> : null}
          {(calculation.giftTaxRefundJpy ?? 0) > 0 ? <MoneyRow label="相続時精算課税の還付額" value={calculation.giftTaxRefundJpy!} /> : null}
          <MoneyRow label="相続税の納付税額（概算）" value={calculation.totalInheritanceTaxJpy} operator="＝" emphasis="total" />
        </div>
      </article>

      <article className="tax-calc-basis">
        <h2><ShieldCheck />計算根拠</h2>
        <ol>
          <li><strong>財産評価額と債務</strong><p>税金なしB/Sの登録額を起点に、登録済みの債務・葬儀関連費用を控除します。死亡給付金への置換と贈与加算は下段で反映します。個人保証などB/S外債務は控除していません。</p></li>
          <li><strong>{calculation.insuranceDeathBenefitJpy > 0 ? "① " : ""}生命保険金の非課税額</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.insuranceNonTaxableLimitJpy)}。実際の非課税額：{compactYen(calculation.insuranceNonTaxableAmountJpy)}（対象となる保険金が上限）。</p></li>
          {calculation.retirementDeathBenefitJpy > 0 ? <li><strong>② 死亡退職金の非課税額</strong><p>非課税限度額：500万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.retirementNonTaxableLimitJpy)}。実際の非課税額：{compactYen(calculation.retirementNonTaxableAmountJpy)}（対象となる退職金が上限）。生命保険金とは別枠で適用します。</p></li> : null}
          {calculation.giftAdjustmentsApplied && (snapshot.giftAdjustments?.assets.length ?? 0) > 0 ? <li><strong>生前贈与・贈与税</strong><p>登録済みの加算対象額を受贈者へ帰属させ、暦年課税の贈与税額控除は配偶者軽減前、相続時精算課税の控除・還付は軽減後に反映。日付からの対象判定は行いません。</p></li> : null}
          <li><strong>③ 基礎控除額</strong><p>3,000万円 ＋ 600万円 × 法定相続人 {calculation.legalHeirCount}人 ＝ {compactYen(calculation.basicDeductionJpy)}。</p></li>
          <li><strong>相続税の総額</strong><p>課税遺産総額を法定相続分で按分し、各法定取得額に速算税率を適用して合計。</p></li>
          <li><strong>納付税額の算出条件</strong><p>{actualAcquisitions ? "「財産目録・分割案」に登録した資産の取得額から負債の負担額を差し引き、その割合で分割対象財産を配分。" : "分割対象財産を法定相続分で按分。"}{deemedAttributed > 0 ? "死亡保険金・死亡退職金の課税対象額は指定受取人へ帰属。" : ""}{(calculation.giftAdditionJpy ?? 0) > 0 ? "贈与加算額は受贈者へ帰属。" : ""}各人の課税価格に応じて相続税の総額を割り振り、2割加算、配偶者の税額軽減、登録済みの贈与税額控除を反映。</p></li>
        </ol>
        <div className="tax-calc-assumptions">
          <strong>分割内容による変動</strong>
          <p>納付税額は、財産の分割内容や保険金等の受取人によって変わる概算です。</p>
        </div>
        <div className="tax-calc-assumptions">
          <strong>概算に含めていない主な項目</strong>
          <p>{smallLotReduction > 0 ? "未成年者・障害者控除、相次相続控除、外国税額控除（小規模宅地等の特例は選択宅地に概算適用）" : "小規模宅地等の特例、未成年者・障害者控除、相次相続控除、外国税額控除"}</p>
        </div>
      </article>
    </div>

    <footer className="tax-calc-notes">
      <p>※ B/S登録額を基礎とした概算です。</p>
      <p>適用ルール基準日：{dateJaWithWareki(calculation.taxRuleAsOf)}／本資料は申告税額を確定するものではありません。</p>
    </footer>
  </section>;
}
