import type { CSSProperties } from "react";
import Link from "next/link";
import { AlertTriangle, Calculator } from "lucide-react";
import { PersonName } from "@/components/person-name";
import { ScrollRegion } from "@/components/scroll-region";
import { yenNumber } from "@/lib/format";
import { INHERITANCE_TAX_BRACKETS, PROGRESSIVE_TAX_MAX_COLUMNS, progressiveTaxColumns, spreadLabels, type ProgressiveTaxColumn } from "@/lib/inheritance-tax-brackets";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import { inheritanceTaxStaleness } from "@/lib/inheritance-tax-integration";
import { fiscalYearLabel, sectionLabels, type Portfolio, type Snapshot } from "@/lib/portfolio-view";

/**
 * グラフの中の位置は、すべて縦の長さに対する % で置く（縦の長さは CSS が画面と印刷で変える）。
 * 文字どうしの最小の間隔は、短い方の印刷で字1行分（14px）が空く割合。
 * 印刷の縦の長さは globals.css の --progressive-tax-height（315px − 21px × 段の数）と同じ式。
 */
const labelGap = (levels: number) => 14 / (315 - 21 * levels) * 100;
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

function bracketRange(level: number) {
  const from = level === 0 ? "0" : boundaryLabel(INHERITANCE_TAX_BRACKETS[level - 1].upToJpy);
  const { upToJpy } = INHERITANCE_TAX_BRACKETS[level];
  return Number.isFinite(upToJpy) ? `${from}～${boundaryLabel(upToJpy)}万円` : `${from}万円超`;
}

const memberName = ({ label, named }: ProgressiveTaxColumn["members"][number]) => named ? <PersonName name={label} /> : label;

/** 表の見出しの氏名。まとめた列は代表の1人と人数で書く（全員の氏名はグラフの棒の下に出す）。 */
function HeirName({ column: { members } }: { column: ProgressiveTaxColumn }) {
  return <>
    {memberName(members[0])}
    {members.length > 1 ? <span className="progressive-tax-people"> ほか{members.length - 1}人（1人あたり）</span> : null}
  </>;
}

/**
 * 相続人1人の棒。まとめてもなお本数が多いとき（取得金額がばらばらのとき）は、段の金額を省いて「税率＝税額」だけにする（rateOnly）。
 * 下から税率の低い順に積み、段ごとの「金額×税率＝税額」を横に添え、その上に分ける前の取得金額、棒の下に氏名と足した税額を書く。
 */
function Column({ column, maxJpy, gap, rateOnly }: { column: ProgressiveTaxColumn; maxJpy: number; gap: number; rateOnly: boolean }) {
  const percent = (jpy: number) => jpy / maxJpy * 100;
  const centers = column.slices.map((slice) => percent(slice.fromJpy + slice.amountJpy / 2));
  const labels = spreadLabels([...centers, percent(column.legalShareAmountJpy)], gap, 100);
  const taxText = manYenFormatter(column.slices.map((slice) => slice.taxJpy));
  const at = (index: number) => ({ "--at": `${labels[index]}%` }) as CSSProperties;
  return <div className="progressive-tax-column">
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
        <li className="progressive-tax-amount" style={at(column.slices.length)}><span>取得金額 <strong>{manYen(column.legalShareAmountJpy)}万円</strong></span></li>
      </ul>
    </div>
    <div className={`progressive-tax-foot ${column.members.length > 1 ? "grouped" : ""}`}>
      {column.members.map((member, index) => <span key={`${member.label}-${index}`}>{memberName(member)}{index < column.members.length - 1 ? "・" : ""}</span>)}
      <b>税額 {column.members.length > 1 ? "各" : ""}{manYen(column.taxJpy)}万円</b>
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

function Chart({ columns }: { columns: ProgressiveTaxColumn[] }) {
  const maxJpy = Math.max(...columns.map((column) => column.legalShareAmountJpy));
  const levels = Math.max(...columns.map((column) => column.slices.length));
  const gap = labelGap(levels);
  const rateOnly = columns.length > PROGRESSIVE_TAX_MAX_COLUMNS;
  const ticks = axisTicks(maxJpy, gap);
  // 印刷では、下の表の行（段の数）が増えた分だけグラフを短くして1ページに収める。
  const style = { "--progressive-tax-levels": levels } as CSSProperties;
  return <ScrollRegion label="相続人ごとの超過累進税率のグラフ" className="table-scroll progressive-tax-scroll">
    <div className={`progressive-tax-chart ${columns.length >= PROGRESSIVE_TAX_MAX_COLUMNS ? "dense" : ""} ${rateOnly ? "rate-only" : ""}`} style={style} role="group" aria-label="相続人ごとの超過累進税率のグラフ">
      <div className="progressive-tax-axis" aria-hidden="true">
        <span style={{ bottom: 0 }}>0</span>
        {ticks.filter((tick) => tick.labelled).map((tick) => <span key={tick.upToJpy} style={{ bottom: `${tick.bottom}%` }}>{boundaryLabel(tick.upToJpy)}万円</span>)}
      </div>
      <div className="progressive-tax-columns">
        <div className="progressive-tax-grid" aria-hidden="true">{ticks.map((tick) => <i key={tick.upToJpy} style={{ bottom: `${tick.bottom}%` }} />)}</div>
        {columns.map((column, index) => <Column key={`${column.share}-${index}`} column={column} maxJpy={maxJpy} gap={gap} rateOnly={rateOnly} />)}
      </div>
    </div>
  </ScrollRegion>;
}

/**
 * グラフと同じ内訳を足し上げる表（万円）。小数の桁数は表の中でそろえ、縦に位が並ぶようにする。
 * 概算は各人の税額を1万円未満切捨てで出すので、段の合計との差があれば切捨ての行に出し、縦に足して合うようにする。
 */
function SumTable({ columns, totalTaxJpy }: { columns: ProgressiveTaxColumn[]; totalTaxJpy: number }) {
  const levels = Math.max(...columns.map((column) => column.slices.length));
  const everyone = (value: (column: ProgressiveTaxColumn) => number) => columns.reduce((sum, column) => sum + value(column) * column.members.length, 0);
  const taxAt = (column: ProgressiveTaxColumn, level: number) => column.slices[level]?.taxJpy ?? 0;
  const roundedOff = (column: ProgressiveTaxColumn) => column.slices.reduce((sum, slice) => sum + slice.taxJpy, 0) - column.taxJpy;
  const format = manYenFormatter(columns.flatMap((column) => [column.legalShareAmountJpy, ...column.slices.map((slice) => slice.taxJpy)]));
  // 各人と合計の列は同じ幅にして、税額の位置をそろえる。
  const amountWidth = { width: `${68 / (columns.length + 1)}%` };
  const minus = (jpy: number) => `${jpy > 0 ? "△" : ""}${format(Math.abs(jpy))}`;
  return <ScrollRegion label="税率の段ごとの税額" className="table-scroll tax-calc-share-scroll"><table className="tax-calc-share-table progressive-tax-table">
    <caption>単位：万円</caption>
    <thead><tr>
      <th scope="col">取得金額の段</th><th scope="col">税率</th>
      {columns.map((column, index) => <th scope="col" style={amountWidth} key={`${column.share}-${index}`}><HeirName column={column} /></th>)}
      <th scope="col" style={amountWidth}>合計</th>
    </tr></thead>
    <tbody>
      <tr>
        <th scope="row">法定相続分</th><td />
        {columns.map((column, index) => <td key={`${column.share}-${index}`}>{column.share}</td>)}
        <td />
      </tr>
      <tr>
        <th scope="row">取得金額</th><td />
        {columns.map((column, index) => <td key={`${column.share}-${index}`}>{format(column.legalShareAmountJpy)}</td>)}
        <td>{format(columns.reduce((sum, column) => sum + column.legalShareAmountJpy * column.members.length, 0))}</td>
      </tr>
      {Array.from({ length: levels }, (_, level) => <tr key={level}>
        <th scope="row"><i className={`progressive-tax-swatch progressive-tax-level-${level}`} aria-hidden="true" />{bracketRange(level)}</th>
        <td>{INHERITANCE_TAX_BRACKETS[level].ratePercent}%</td>
        {columns.map((column, index) => <td key={`${column.share}-${index}`}>{column.slices[level] ? format(taxAt(column, level)) : "—"}</td>)}
        <td>{format(everyone((column) => taxAt(column, level)))}</td>
      </tr>)}
      {columns.some((column) => roundedOff(column) !== 0) ? <tr>
        <th scope="row">1万円未満の切捨て</th><td />
        {columns.map((column, index) => <td key={`${column.share}-${index}`}>{minus(roundedOff(column))}</td>)}
        <td>{minus(everyone(roundedOff))}</td>
      </tr> : null}
    </tbody>
    <tfoot><tr>
      <th scope="row">税額の合計</th><td />
      {columns.map((column, index) => <td key={`${column.share}-${index}`}>{format(column.taxJpy)}</td>)}
      <td>{format(totalTaxJpy)}</td>
    </tr></tfoot>
  </table></ScrollRegion>;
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
        <SumTable columns={columns} totalTaxJpy={calculation.totalTaxBeforeDeductionsJpy} />
        <p className="progressive-tax-note">各人の税額は、法定相続分どおりに取得したものとして相続税の総額を求めるための金額です。実際に納める税額ではありません。</p>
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
