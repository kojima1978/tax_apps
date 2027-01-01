import { PersonName } from "@/components/person-name";
import { dateJaWithWareki } from "@/lib/format";
import { type Portfolio, type PrintSection, type Snapshot, fiscalYearLabelWithWareki } from "@/lib/portfolio-view";

/** 印刷に含められるセクション。目次の並びもこの順に従う。 */
/** 印刷の選択画面での見出し。並びは PRINT_SECTION_META の順のまま区切るだけなので、読む順＝印刷の順になる。 */
export const PRINT_SECTION_GROUPS = ["本人・相続税", "資産・負債"] as const;
export const PRINT_SECTION_META: ReadonlyArray<{ key: PrintSection; group: (typeof PRINT_SECTION_GROUPS)[number]; title: string; description: string }> = [
  { key: "profile-family", group: "本人・相続税", title: "本人・家族情報", description: "本人の基本情報と親族構成、法定相続分および年齢" },
  { key: "tax-calculation", group: "本人・相続税", title: "相続税の概算", description: "概算税額および計算根拠" },
  { key: "progressive-tax", group: "本人・相続税", title: "超過累進税率の計算", description: "各人の税額を税率の段ごとに足し上げたグラフと内訳" },
  { key: "secondary-inheritance", group: "本人・相続税", title: "二次相続の試算", description: "配偶者の取得割合ごとの一次・二次の相続税" },
  { key: "tax-quick-table", group: "本人・相続税", title: "相続税の早見表", description: "同じ相続人の構成で、課税価格の前後の相続税額と負担率" },
  { key: "balance", group: "資産・負債", title: "貸借対照表", description: "現在価値と相続時予測による資産・負債の構成" },
  { key: "position-list", group: "資産・負債", title: "財産目録・分割案", description: "全区分の名称・評価額／給付額・相続税額の一覧" },
  { key: "details", group: "資産・負債", title: "資産・負債詳細", description: "入力画面と同じ科目別の資産・負債明細" },
  { key: "property-plan", group: "資産・負債", title: "不動産の今後の方針", description: "物件の基本情報・評価額と今後の方針" },
  { key: "history", group: "資産・負債", title: "年度比較", description: "年度ごとの残高推移" },
];

/** 印刷時だけ出す表紙と目次（目次ページの下端に免責事項）。画面では `aria-hidden` で読み飛ばす。 */
export function PrintFrontMatter({
  household,
  snapshot,
  sections,
}: {
  household: Portfolio["household"];
  snapshot: Snapshot;
  sections: PrintSection[];
}) {
  const includedSections = PRINT_SECTION_META.filter(({ key }) => sections.includes(key));

  return (
    <div className="print-front-matter" aria-hidden="true">
      <section className="print-cover">
        <div className="print-cover-main">
          <h1>わたしの 資産・負債 まとめ帳</h1>
          <span className="print-cover-rule" />
          <dl>
            <div><dt>顧客名</dt><dd><PersonName name={household.name} /></dd></div>
            <div><dt>顧客コード</dt><dd>{household.clientCode}</dd></div>
            <div><dt>対象年度</dt><dd>{fiscalYearLabelWithWareki(snapshot)}</dd></div>
            <div><dt>B/S基準日</dt><dd>{dateJaWithWareki(snapshot.asOfDate)}</dd></div>
          </dl>
        </div>
        <p className="print-cover-confidential">取扱注意</p>
      </section>

      <section className="print-toc">
        <header>
          <h2>目次</h2>
        </header>
        <ol>
          {includedSections.map(({ key, title, description }, index) => (
            <li key={key}>
              <span className="print-toc-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="print-toc-copy"><strong>{title}</strong><small>{description}</small></span>
            </li>
          ))}
        </ol>
        {/* 免責は目次ページの下端に置く（CSS の margin-top: auto）。印刷対象の選び方に
            関わらず出す ── 資産の評価方法にも掛かる内容で、税額の表だけの注記ではないため。 */}
        <p className="print-disclaimer">
          <strong>【免責事項】</strong>
          本結果はご提供いただいた情報に基づく簡易的なシミュレーションであり、計算結果の正確性や確実性を保証するものではありません。資産の評価方法や控除の適用等により実際の税額は変動します。
        </p>
      </section>
    </div>
  );
}
