import type { CSSProperties } from "react";
import Link from "next/link";
import { AlertTriangle, Calculator } from "lucide-react";
import { PersonName } from "@/components/person-name";
import { ScrollRegion } from "@/components/scroll-region";
import { isRelationshipOnlyName } from "@/lib/family";
import { yenNumber } from "@/lib/format";
import { INHERITANCE_TAX_BRACKETS, PROGRESSIVE_TAX_MAX_COLUMNS, progressiveTaxColumns, spreadLabels, type ProgressiveTaxColumn } from "@/lib/inheritance-tax-brackets";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { inheritanceTaxStaleness } from "@/lib/inheritance-tax-integration";
import { fiscalYearLabel, sectionLabels, type Portfolio, type Snapshot } from "@/lib/portfolio-view";

/**
 * グラフの中の位置は、すべて縦の長さに対する % で置く（縦の長さは CSS が画面と印刷で変える）。
 * 文字どうしの最小の間隔は、一番短いときに字1行分（14px）が空く割合。
 * 印刷の縦の長さは globals.css の --progressive-tax-height の一番短いとき（画面の 230px）と同じ。
 */
const LABEL_GAP = 14 / 230 * 100;
const LEADER_WIDTH = 12;

/** 万円単位の数字。「1,544×15%＝231.6」と式のまま検算できるよう、端数は丸めずに書く。 */
const manYenNumber = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 4 });
const manYen = (jpy: number) => manYenNumber.format(jpy / 10_000);

/** 小数の桁数を固定した万円の書き方。縦に並べたときに位がそろう。 */
function manYenFormatter(amounts: number[]) {
  const digits = Math.max(...amounts.map(decimalPlaces));
  const number = new Intl.NumberFormat("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (jpy: number) => number.format(jpy / 10_000);
}

/** 段の境目の金額（万円）。 */
const boundaryLabel = (jpy: number) => yenNumber.format(jpy / 10_000);

/** 万円で書いたときに要る小数の桁数（0～4）。 */
function decimalPlaces(jpy: number) {
  let digits = 0;
  for (let unit = 10_000; digits < 4 && jpy % unit !== 0; unit /= 10) digits += 1;
  return digits;
}

const memberName = ({ label, named }: ProgressiveTaxColumn["members"][number]) => named ? <PersonName name={label} /> : label;

const hasRealName = ({ label, named }: ProgressiveTaxColumn["members"][number]) => named && !isRelationshipOnlyName(label);

/**
 * 相続人1人の棒。まとめてもなお本数が多いとき（取得金額がばらばらのとき）は、段の金額を省いて「税率＝税額」だけにする（rateOnly）。
 * 下から税率の低い順に積み、段ごとの「金額×税率＝税額」を横に添え、棒の下に氏名・分ける前の取得金額・足した税額を書く。
 * 続柄だけ（配偶者・子1 など）は棒の下に出さない（読み上げ用の名前にだけ残す）。
 */
function Column({ column, maxJpy, gap, rateOnly, showNames }: { column: ProgressiveTaxColumn; maxJpy: number; gap: number; rateOnly: boolean; showNames: boolean }) {
  const percent = (jpy: number) => jpy / maxJpy * 100;
  const centers = column.slices.map((slice) => percent(slice.fromJpy + slice.amountJpy / 2));
  const labels = spreadLabels(centers, gap, 100);
  const taxText = manYenFormatter(column.slices.map((slice) => slice.taxJpy));
  const at = (index: number) => ({ "--at": `${labels[index]}%` }) as CSSProperties;
  const names = column.members.filter(hasRealName);
  return <div className="progressive-tax-column" role="group" aria-label={column.members.map((member) => member.label).join("・")}>
    <div className="progressive-tax-plot">
      <div className="progressive-tax-bar">
        {column.slices.map((slice) => <span
          key={slice.level}
          className={`progressive-tax-segment progressive-tax-level-${slice.level}`}
          style={{ bottom: `${percent(slice.fromJpy)}%`, height: `${percent(slice.amountJpy)}%` }}
        />)}
      </div>
      <svg className="progressive-tax-leaders" viewBox={`0 0 ${LEADER_WIDTH} 100`} preserveAspectRatio="none" aria-hidden="true">
        {centers.map((center, index) => <line key={column.slices[index].level} x1={1} y1={100 - center} x2={LEADER_WIDTH - 2} y2={100 - labels[index]} vectorEffect="non-scaling-stroke" />)}
      </svg>
      <ul className="progressive-tax-labels">
        {column.slices.map((slice, index) => <li key={slice.level} style={at(index)}>
          <span>{rateOnly ? null : `${manYen(slice.amountJpy)}万円×`}{slice.ratePercent}%＝</span><b>{taxText(slice.taxJpy)}万円</b>
        </li>)}
      </ul>
    </div>
    <div className={`progressive-tax-foot ${column.members.length > 1 ? "grouped" : ""}`}>
      {showNames ? <p>{names.map((member, index) => <span key={`${member.label}-${index}`}>{memberName(member)}{index < names.length - 1 ? "・" : ""}</span>)}</p> : null}
      <div className="progressive-tax-amounts"><dl>
        <dt>取得金額</dt><dd>{manYen(column.legalShareAmountJpy)}万円</dd>
        <dt>税額</dt><dd>{manYen(column.taxJpy)}万円</dd>
      </dl>{column.members.length > 1 ? <b className="progressive-tax-times" role="img" aria-label={`${column.members.length}人分`}>×{column.members.length}</b> : null}</div>
    </div>
  </div>;
}

/** 縦軸の目盛り（税率の境目）。詰まって重なるものは線だけ残して文字を省く。 */
function axisTicks(maxJpy: number, gap: number) {
  const ticks: { upToJpy: number; bottom: number; labelled: boolean }[] = [];
  let lastLabel = 0;
  for (const { upToJpy } of INHERITANCE_TAX_BRACKETS) {
    if (upToJpy > maxJpy) break;
    const bottom = upToJpy / maxJpy * 100;
    const labelled = bottom - lastLabel >= gap;
    if (labelled) lastLabel = bottom;
    ticks.push({ upToJpy, bottom, labelled });
  }
  return ticks;
}

/** 全員分の合計。まとめた棒は人数分を足す。 */
function Totals({ columns }: { columns: ProgressiveTaxColumn[] }) {
  const total = (amount: (column: ProgressiveTaxColumn) => number) => manYen(columns.reduce((sum, column) => sum + amount(column) * column.members.length, 0));
  return <div className="progressive-tax-amounts progressive-tax-total"><dl>
    <dt>取得金額の合計</dt><dd>{total((column) => column.legalShareAmountJpy)}万円</dd>
    <dt>税額の合計</dt><dd>{total((column) => column.taxJpy)}万円</dd>
  </dl></div>;
}

function Chart({ columns }: { columns: ProgressiveTaxColumn[] }) {
  const maxJpy = Math.max(...columns.map((column) => column.legalShareAmountJpy));
  const gap = LABEL_GAP;
  const rateOnly = columns.length > PROGRESSIVE_TAX_MAX_COLUMNS;
  // 合計は縦軸の下（左端）に置く。棒が3本以上だと縦軸の幅を広げる余地が無いので、グラフのすぐ下の行の左端に出す。
  const totalsBeside = columns.length <= 2;
  const ticks = axisTicks(maxJpy, gap);
  // 氏名のある人が1人でもいれば全員に氏名の行を取り、金額の行の高さを棒どうしでそろえる。
  const showNames = columns.some((column) => column.members.some(hasRealName));
  return <ScrollRegion label="相続人ごとの超過累進税率のグラフ" className="table-scroll progressive-tax-scroll">
    <div className={`progressive-tax-chart ${columns.length >= PROGRESSIVE_TAX_MAX_COLUMNS ? "dense" : ""} ${rateOnly ? "rate-only" : ""}`} role="group" aria-label="相続人ごとの超過累進税率のグラフ">
      <div className="progressive-tax-side">
        <div className="progressive-tax-axis" aria-hidden="true">
          <span style={{ bottom: 0 }}>0</span>
          {ticks.filter((tick) => tick.labelled).map((tick) => <span key={tick.upToJpy} style={{ bottom: `${tick.bottom}%` }}>{boundaryLabel(tick.upToJpy)}万円</span>)}
        </div>
        {totalsBeside ? <div className="progressive-tax-foot progressive-tax-side-foot"><Totals columns={columns} /></div> : null}
      </div>
      <div className="progressive-tax-columns">
        <div className="progressive-tax-grid" aria-hidden="true">{ticks.map((tick) => <i key={tick.upToJpy} style={{ bottom: `${tick.bottom}%` }} />)}</div>
        {columns.map((column, index) => <Column key={`${column.share}-${index}`} column={column} maxJpy={maxJpy} gap={gap} rateOnly={rateOnly} showNames={showNames} />)}
      </div>
    </div>
    {totalsBeside ? null : <div className="progressive-tax-foot progressive-tax-total-row"><Totals columns={columns} /></div>}
  </ScrollRegion>;
}

/** 税率の表の区分。金額はグラフの目盛りと同じ万円で書く。 */
function bracketRange(level: number) {
  const { upToJpy } = INHERITANCE_TAX_BRACKETS[level];
  const over = level > 0 ? `${boundaryLabel(INHERITANCE_TAX_BRACKETS[level - 1].upToJpy)}万円超` : "";
  return [over, Number.isFinite(upToJpy) ? `${boundaryLabel(upToJpy)}万円以下` : ""].filter(Boolean).join(" ");
}

/** グラフの計算の根拠になる税率の表（条文の文章は載せない）。表の色の印はグラフの段の色と同じで、凡例を兼ねる。 */
function Article16() {
  return <section className="progressive-tax-law" aria-labelledby="progressive-tax-law-title">
    <h2 id="progressive-tax-law-title">相続税法 第16条（相続税の総額）の税率</h2>
    <table aria-label="相続税法第16条の税率の表"><tbody>
      {INHERITANCE_TAX_BRACKETS.map(({ ratePercent }, level) => <tr key={ratePercent}>
        <th scope="row"><i className={`progressive-tax-swatch progressive-tax-level-${level}`} aria-hidden="true" />{bracketRange(level)}</th>
        <td>{ratePercent}%</td>
      </tr>)}
    </tbody></table>
  </section>;
}

/**
 * 「超過累進税率の計算」。相続税の総額のもとになる各人の税額を、税率の段ごとに分けて足し上げる。
 * 画面と印刷（A4 横1枚）で同じ部品を使う。税額は保存済みの概算から読み、ここで計算し直さない。
 */
export function ProgressiveTaxReport({ snapshot, planning, familyMembers, calculation, taxHref }: {
  snapshot: Snapshot;
  planning: Portfolio["planning"];
  familyMembers: Portfolio["familyMembers"];
  calculation: InheritanceTaxCalculation;
  /** 再計算する「相続税の概算」の画面。 */
  taxHref: string;
}) {
  const columns = progressiveTaxColumns(calculation);
  const stale = inheritanceTaxStaleness({ planning, familyMembers }, snapshot, calculation) !== "fresh";
  return <section className="inheritance-tax-report progressive-tax-report" aria-labelledby="progressive-tax-title">
    <header className="inheritance-tax-report-heading">
      <div><h1 id="progressive-tax-title">{sectionLabels["progressive-tax"]}</h1></div>
      <dl><div><dt>年度</dt><dd>{fiscalYearLabel(snapshot)}</dd></div></dl>
    </header>
    {stale ? <p className="tax-calc-stale" role="alert"><AlertTriangle /><span>計算後に内容が変わっています。相続税の概算を再計算してください。</span><Link className="tax-calc-recalc" href={taxHref}>相続税の概算を開く</Link></p> : null}
    {calculation.taxableEstateJpy <= 0 || columns.length === 0
      ? <p className="progressive-tax-none">課税遺産総額が0円のため、相続税はかかりません。</p>
      : <>
        <Chart columns={columns} />
        <Article16 />
      </>}
  </section>;
}

/** 概算をまだ計算していない年度の案内。計算のボタンは「相続税の概算」だけに置く。 */
export function ProgressiveTaxEmpty({ taxHref }: { taxHref: string }) {
  return <div className="tax-empty-state">
    <Calculator className="tax-empty-icon" />
    <p>まだ相続税の概算を計算していません。</p>
    <p>相続税の概算を計算すると、各人の税額を税率の段ごとに表示します。</p>
    <Link className="button primary" href={taxHref}>相続税の概算を開く</Link>
  </div>;
}
