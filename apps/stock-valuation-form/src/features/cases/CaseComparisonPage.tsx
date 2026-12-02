import { useEffect, useMemo, useState } from 'react';
import { useIndustryDataset } from '@/data/IndustryDataProvider';
import { normalizeFormData } from '@/hooks/useFormData';
import { BASIS_LABELS, calcValuationBasis, type ValuationBasis, type ValuationBasisKey } from '@/lib/valuationReport';
import { fetchCase, type CaseDetail, type CaseSummary } from './api';
import { comparisonCandidates, comparisonYear } from './caseComparison';
import { formatSavedAt } from './caseLabels';

const PERIODS = ['当期', '前期', '前々期'] as const;
const money = new Intl.NumberFormat('ja-JP');
const percentage = new Intl.NumberFormat('ja-JP', { style: 'percent' });
type ComparisonRow = {
  label: string;
  value: (basis: ValuationBasis) => number | string | null;
  primary?: boolean;
};

const ROWS: ComparisonRow[] = [
  { label: '原則的評価方式（円／株）', value: basis => basis.gensoku, primary: true },
  { label: '配当還元方式（円／株）', value: basis => basis.haitoKangen, primary: true },
  { label: '類似業種比準価額（円／株）', value: basis => basis.comparablePrice },
  { label: '純資産価額（円／株）', value: basis => basis.netAssetPrice },
  { label: '会社規模', value: basis => basis.sizeLabel.replace(/（L=[^）]+）$/, '') },
  { label: 'Lの割合', value: basis => basis.lRate === null ? null : percentage.format(basis.lRate) },
];
const CLASSIFICATION_ROW: ComparisonRow = { label: '評価会社の判定', value: basis => basis.classificationName };

function caseOption(item: CaseSummary) {
  return `${item.taxPeriod}（更新 ${formatSavedAt(item.updatedAt)}・案件 #${item.id}）`;
}

export function CaseComparisonPage({ companyName, items, onBack }: {
  companyName: string;
  items: readonly CaseSummary[];
  onBack: () => void;
}) {
  const industry = useIndustryDataset();
  const dated = items.filter(item => item.archivedAt === null && comparisonYear(item) !== null);
  const [currentId, setCurrentId] = useState<number | undefined>(() => dated[0]?.id);
  const [choices, setChoices] = useState<Partial<Record<number, number>>>({});
  const [basis, setBasis] = useState<ValuationBasisKey>('inheritance');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; cases: Map<number, CaseDetail>; failed: Set<number> } | null>(null);
  const current = dated.find(item => item.id === currentId) ?? dated[0];
  const year = current ? comparisonYear(current)! : null;
  const columns = PERIODS.map((period, index) => {
    const targetYear = year === null ? null : year - index;
    const candidates = targetYear === null ? [] : comparisonCandidates(dated, targetYear);
    const chosen = index === 0 ? current : candidates.find(item => item.id === choices[index])
      ?? (candidates.length === 1 ? candidates[0] : undefined);
    return { period, targetYear, candidates, chosen };
  });
  const ids = columns.map(column => column.chosen?.id ?? 0).join(',');
  const requestKey = `${ids}:${retry}`;

  useEffect(() => {
    let cancelled = false;
    const selectedIds = ids.split(',').map(Number).filter(Boolean);
    if (selectedIds.length === 0) return;
    void Promise.allSettled(selectedIds.map(id => fetchCase(id))).then(responses => {
      if (cancelled) return;
      const cases = new Map<number, CaseDetail>();
      const failed = new Set<number>();
      responses.forEach((response, index) => {
        const id = selectedIds[index]!;
        if (response.status === 'fulfilled' && response.value.archivedAt === null) cases.set(id, response.value);
        else failed.add(id);
      });
      setResult({ key: requestKey, cases, failed });
    });
    return () => { cancelled = true; };
  }, [ids, requestKey]);

  const loaded = result?.key === requestKey ? result : null;
  const values = useMemo(() => {
    const calculated = new Map<number, ValuationBasis>();
    loaded?.cases.forEach((item, id) => {
      const data = normalizeFormData(item.data, industry);
      calculated.set(id, calcValuationBasis((table, field) => data[table]?.[field] ?? '', basis));
    });
    return calculated;
  }, [loaded, industry, basis]);
  const loading = Boolean(current && !loaded);
  const failed = Boolean(loaded?.failed.size);
  const columnValues = columns.map(({ chosen }) => chosen && values.get(chosen.id));
  const showClassification = columnValues.some(value => value && value.classification !== 0);

  function renderRow(row: ComparisonRow) {
    return (
      <tr key={row.label} className={row.primary ? 'case-comparison-primary' : undefined}>
        <th scope="row">{row.label}</th>
        {columnValues.map((valuation, index) => {
          const value = valuation ? row.value(valuation) : null;
          return <td key={PERIODS[index]}>{typeof value === 'number' ? money.format(value) : value ?? '—'}</td>;
        })}
      </tr>
    );
  }

  return (
    <div className="app-root cases-root case-comparison">
      <div className="cases-shell">
        <div className="case-actions no-print">
          <button type="button" className="app-tool-btn" onClick={onBack}>← 年分の一覧</button>
          <button type="button" className="app-tool-btn admin-btn-primary" disabled={loading || failed || values.size === 0} onClick={() => window.print()}>比較表を印刷</button>
        </div>
        <section className="cases-panel case-comparison-sheet">
          <h1>株式評価の3期比較</h1>
          <p className="case-comparison-company">{companyName || '（会社名未入力）'}</p>
          <div className="case-actions no-print">
            <label className="cases-filter">比較の基準にする当期
              <select value={current?.id ?? ''} onChange={event => { setCurrentId(Number(event.target.value)); setChoices({}); }}>
                {dated.map(item => <option key={item.id} value={item.id}>{caseOption(item)}</option>)}
              </select>
            </label>
            <label className="cases-filter">評価ベース
              <select value={basis} onChange={event => setBasis(event.target.value as ValuationBasisKey)}>
                {Object.entries(BASIS_LABELS).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
              </select>
            </label>
          </div>
          <p className="case-view-description case-comparison-basis">{BASIS_LABELS[basis].label}</p>
          <p className="case-view-description">保存済みの明細書を現在の登録データで再計算した、株式1株当たりの比較です。課税時期の西暦年で比較します。— は未登録または算定できない項目です。</p>
          {!current && <p className="case-empty">課税時期を入力した案件がありません。</p>}
          {loading && <p className="case-view-description no-print" role="status">評価結果を読み込んでいます…</p>}
          {failed && (
            <div className="case-error no-print" role="alert">
              一部の案件を読み込めませんでした。ゴミ箱に移動した案件は一覧から確認してください。
              <button type="button" className="app-tool-btn" onClick={() => setRetry(value => value + 1)}>再読み込み</button>
            </div>
          )}
          {current && <div className="case-comparison-scroll">
            <table className="case-comparison-table">
              <thead><tr>
                <th scope="col">評価項目</th>
                {columns.map(({ period, targetYear, candidates, chosen }, index) => (
                  <th key={period} scope="col" className={index === 0 ? 'case-comparison-current' : undefined}>
                    {period}<span>{chosen?.taxPeriod || `${targetYear}年`}</span>
                    {index > 0 && candidates.length > 1 && (
                      <select className="no-print" aria-label={`${period}の案件`} value={chosen?.id ?? ''} onChange={event => setChoices(previous => ({ ...previous, [index]: Number(event.target.value) }))}>
                        <option value="">案件を選択</option>
                        {candidates.map(item => <option key={item.id} value={item.id}>{caseOption(item)}</option>)}
                      </select>
                    )}
                    {!chosen && <small>{candidates.length > 1 ? '案件未選択' : '年分未登録'}</small>}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {ROWS.map(renderRow)}
                {showClassification && renderRow(CLASSIFICATION_ROW)}
              </tbody>
            </table>
          </div>}
        </section>
      </div>
    </div>
  );
}
