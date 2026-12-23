"use client";

import { AlertTriangle, LoaderCircle, TrendingDown, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { API_BASE } from "@/lib/api";
import { compactYen, formatCommaNumberInput } from "@/lib/format";
import { sectionLabels, type Portfolio, type Snapshot } from "@/lib/portfolio-view";
import { combinedTaxSpread, secondaryInheritanceState, SPOUSE_SHARE_PERCENTS, type SecondaryInheritanceResult } from "@/lib/secondary-inheritance";
import { ScrollRegion } from "@/components/scroll-region";

const JPY_PER_MAN_YEN = 10_000;
const calculatedAtFormat = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" });

const secondaryCalculatedAtLabel = (result: SecondaryInheritanceResult) => calculatedAtFormat.format(new Date(result.calculatedAt));

/** 配偶者の取得割合ごとの一次・二次の相続税。画面と印刷で同じ表を使う。 */
export function SecondaryScenarioTable({ result }: { result: SecondaryInheritanceResult }) {
  const scenarios = [...result.scenarios].sort((a, b) => b.spouseSharePercent - a.spouseSharePercent);
  return <table className="secondary-sim-table">
    <caption className="sr-only">配偶者取得割合ごとの一次・二次相続税の概算</caption>
    <thead><tr>
      <th scope="col">配偶者の取得割合</th>
      <th scope="col" className="number">配偶者取得額</th>
      <th scope="col" className="number">一次の相続税</th>
      <th scope="col" className="number">二次の遺産額</th>
      <th scope="col" className="number">二次の相続税</th>
      <th scope="col" className="number">合計<span>（一次＋二次）</span></th>
    </tr></thead>
    <tbody>{scenarios.map((scenario) => {
      const recommended = scenario.spouseSharePercent === result.recommendedPercent;
      return <tr key={scenario.spouseSharePercent} className={recommended ? "secondary-sim-best" : undefined}>
        <th scope="row">{scenario.spouseSharePercent}%{recommended ? <span className="secondary-sim-badge">最小</span> : null}</th>
        <td className="number">{compactYen(scenario.spouseAcquiredJpy)}</td>
        <td className="number">{compactYen(scenario.primaryTaxJpy)}</td>
        <td className="number">{compactYen(scenario.secondaryEstateJpy)}</td>
        <td className="number">{compactYen(scenario.secondaryTaxJpy)}</td>
        <td className="number emphasis">{compactYen(scenario.combinedTaxJpy)}</td>
      </tr>;
    })}</tbody>
  </table>;
}

/** 表の下の読み方。画面と印刷で同じ文。 */
export function SecondaryScenarioNote({ result }: { result: SecondaryInheritanceResult }) {
  const best = result.scenarios.find((scenario) => scenario.spouseSharePercent === result.recommendedPercent)!;
  return <p className="secondary-sim-note" role="note">
    配偶者の取得割合を{result.recommendedPercent}%にすると、この試算では合計税額が最小（{compactYen(best.combinedTaxJpy)}）になります。
    最大との差は{compactYen(combinedTaxSpread(result.scenarios))}です。実際は二次相続までの財産の増減・使用、遺産分割、配偶者居住権などで変動するため、あくまで検討の目安としてご利用ください。
  </p>;
}

/**
 * 「二次相続の試算」の画面。一次相続で配偶者が取得する割合を振って、
 * 一次＋二次の相続税合計が最小になる配分の目安を概算で示す。
 * 配偶者の固有財産と結果は表示中の年度へ保存され、印刷の「二次相続の試算」にも載る。
 * 年度が替わったら作り直す（呼び出し側で key に年度の ID を渡す）。
 */
export function SecondaryInheritanceSimulator({ householdId, snapshot, planning, familyMembers, familyHref, onSaved }: {
  householdId: number;
  snapshot: Snapshot;
  planning: Portfolio["planning"];
  familyMembers: Portfolio["familyMembers"];
  /** 試算できない家族構成のときに案内する「親族関係」の画面。 */
  familyHref: string;
  onSaved: () => Promise<void>;
}) {
  const saved = snapshot.secondaryInheritanceSimulation ?? null;
  const [spouseOwnAssetsMan, setSpouseOwnAssetsMan] = useState(() => saved ? formatCommaNumberInput(String(Math.round(saved.spouseOwnAssetsJpy / JPY_PER_MAN_YEN)), 0) : "");
  const [status, setStatus] = useState<"idle" | "loading">("idle");
  const [error, setError] = useState("");
  const result = saved?.result ?? null;
  const state = secondaryInheritanceState({ planning, familyMembers }, snapshot);
  const spouseOwnAssetsJpy = (Number(spouseOwnAssetsMan.replace(/,/g, "")) || 0) * JPY_PER_MAN_YEN;
  // 入力欄を書き換えたが、まだ試算していない（表は前回の固有財産で計算したもの）。
  const inputChanged = Boolean(result) && saved?.spouseOwnAssetsJpy !== spouseOwnAssetsJpy;
  const sharePatternsChanged = result !== null && SPOUSE_SHARE_PERCENTS.some(
    (percent) => !result.scenarios.some((scenario) => scenario.spouseSharePercent === percent),
  );

  async function simulate() {
    if (status === "loading") return;
    setStatus("loading");
    setError("");
    try {
      const response = await fetch(`${API_BASE}/inheritance-tax-secondary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ householdId, snapshotId: snapshot.id, spouseOwnAssetsJpy }),
      });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(data?.error || "二次相続を試算できませんでした。");
      // 保存で年度の更新日時が進むので、読み直さないと次の保存（明細の編集など）が競合扱いになる。
      await onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "二次相続を試算できませんでした。");
    } finally {
      setStatus("idle");
    }
  }

  const heading = <section className="page-heading"><div>
    <h1 id="secondary-sim-title">{sectionLabels["secondary-inheritance"]}</h1>
    <p>一次相続で配偶者が取得する割合ごとに、一次と二次の相続税の合計を比べます。</p>
  </div></section>;

  if (state === "unavailable") return <>{heading}<div className="tax-empty-state">
    <UsersRound className="tax-empty-icon" />
    <p>配偶者と子がいる場合に試算できます。</p>
    <p>親族関係に配偶者と子を登録すると、この画面で試算できるようになります。</p>
    <Link className="button primary" href={familyHref}>親族関係を開く</Link>
  </div></>;

  return <>{heading}<section className="secondary-sim" aria-labelledby="secondary-sim-title">
    {/* 「配偶者の固有財産［欄］万円［試算する］」を1行に高さをそろえて並べ、説明はその下に置く。 */}
    <form className="secondary-sim-form" onSubmit={(event) => { event.preventDefault(); void simulate(); }}>
      <div className="secondary-sim-controls">
        <label htmlFor="secondary-sim-spouse-assets">配偶者の固有財産</label>
        <input
          id="secondary-sim-spouse-assets"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={11}
          value={spouseOwnAssetsMan}
          onChange={(event) => setSpouseOwnAssetsMan(formatCommaNumberInput(event.target.value, 0))}
          placeholder="例：5,000"
          aria-describedby="secondary-sim-spouse-assets-unit secondary-sim-spouse-assets-hint"
        />
        <span id="secondary-sim-spouse-assets-unit" className="secondary-sim-unit">万円</span>
        <button type="submit" className="button primary" disabled={status === "loading"}>
          {status === "loading" ? <LoaderCircle className="spin" /> : <TrendingDown />}{status === "loading" ? "試算中" : result ? "試算し直す" : "試算する"}
        </button>
      </div>
      <small id="secondary-sim-spouse-assets-hint">配偶者自身がすでに保有する財産（今回のB/Sとは別）。二次相続の遺産にこの額を加えて試算します。</small>
    </form>

    {error ? <p className="secondary-sim-error" role="alert">{error}</p> : null}

    {result ? <div className="secondary-sim-result">
      <p className="secondary-sim-meta">
        {secondaryCalculatedAtLabel(result)}に試算／配偶者の固有財産 {compactYen(saved!.spouseOwnAssetsJpy)}・一次の遺産額 {compactYen(result.primaryEstateValueJpy)}・二次の相続人 {result.heirCount}人
      </p>
      {state === "changed" || inputChanged ? <p className="secondary-sim-stale" role="alert">
        <AlertTriangle />
        <span>{state === "changed"
          ? "試算後にB/S・家族情報・贈与記録が変更されています。「試算し直す」で最新の内容に更新してください。"
          : "入力した固有財産はまだ試算に反映されていません。「試算し直す」を押すと保存されます。"}</span>
      </p> : null}
      {sharePatternsChanged ? <p className="secondary-sim-stale" role="note">
        <AlertTriangle />
        <span>「試算し直す」を押すと、0％から50％までを10％刻みで試算できます。</span>
      </p> : null}
      <ScrollRegion className="table-scroll" label="配偶者の取得割合ごとの相続税の概算">
        <SecondaryScenarioTable result={result} />
      </ScrollRegion>
      <SecondaryScenarioNote result={result} />
    </div> : null}
  </section></>;
}
