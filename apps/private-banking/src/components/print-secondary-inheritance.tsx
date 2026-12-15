import { PersonName } from "@/components/person-name";
import { SecondaryScenarioNote, SecondaryScenarioTable, secondaryCalculatedAtLabel } from "@/components/secondary-inheritance-simulator";
import { compactYen } from "@/lib/format";
import { fiscalYearLabel, type Portfolio, type Snapshot } from "@/lib/portfolio-view";
import type { SecondaryInheritanceSimulation } from "@/lib/secondary-inheritance";

/**
 * 印刷の「二次相続の試算」。保存済みの試算を A4 横1ページに載せる。
 * 試算が無い・前提が変わった年度は印刷の選択肢で選べないので、ここでは結果がある前提で描く。
 */
export function SecondaryInheritancePrintView({ household, snapshot, simulation }: {
  household: Portfolio["household"];
  snapshot: Snapshot;
  simulation: SecondaryInheritanceSimulation & { result: NonNullable<SecondaryInheritanceSimulation["result"]> };
}) {
  const { result } = simulation;
  return <section className="secondary-inheritance-print" aria-labelledby="secondary-inheritance-print-title">
    <header className="inheritance-tax-report-heading">
      <div><h1 id="secondary-inheritance-print-title">二次相続の試算</h1></div>
      <dl>
        <div><dt>対象</dt><dd><PersonName name={household.name} /></dd></div>
        <div><dt>年度</dt><dd>{fiscalYearLabel(snapshot)}</dd></div>
      </dl>
    </header>
    <dl className="secondary-inheritance-print-assumptions">
      <div><dt>一次の遺産額（課税価格の基礎）</dt><dd>{compactYen(result.primaryEstateValueJpy)}</dd></div>
      <div><dt>配偶者の固有財産</dt><dd>{compactYen(simulation.spouseOwnAssetsJpy)}</dd></div>
      <div><dt>二次相続の相続人</dt><dd>子 {result.heirCount}人</dd></div>
      <div><dt>試算日</dt><dd>{secondaryCalculatedAtLabel(result)}</dd></div>
    </dl>
    <SecondaryScenarioTable result={result} />
    <SecondaryScenarioNote result={result} />
    <ul className="secondary-inheritance-print-premises">
      <li>一次相続は表示年度のB/S・親族関係・贈与記録による相続税の概算と同じ条件で、配偶者の取得割合だけを変えて計算しています。</li>
      <li>二次相続の遺産額は「配偶者の固有財産＋一次で配偶者が取得した財産」（1万円単位）とし、子だけが法定相続分で相続するものとしています。</li>
      <li>二次相続までの財産の増減、相次相続控除、配偶者居住権、二次相続時の生命保険などは考慮していません。</li>
    </ul>
  </section>;
}
