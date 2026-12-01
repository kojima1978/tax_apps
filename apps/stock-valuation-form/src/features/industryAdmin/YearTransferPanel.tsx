import { useState } from 'react';
import type { IndustryYear } from '@/data/industryDataset';
import { AdminAlert } from './AdminAlert';
import { fetchIndustryYearArchive } from './api';
import { MonthRangeFields } from './MonthRangeFields';
import { ALL_MONTHS, inMonthRange, monthRangeError, type MonthRange } from './monthRange';
import { archiveFileName, downloadJson } from './yearArchive';
import { YearImportSection } from './YearImportSection';

export function YearTransferPanel({ years, onImported }: { years: readonly IndustryYear[]; onImported: () => Promise<void> }) {
  const [tab, setTab] = useState<'import' | 'export'>('import');
  return <div className="admin-transfer">
    <div className="admin-transfer-switch" role="group" aria-label="JSONの操作">
      <button type="button" aria-pressed={tab === 'import'} onClick={() => setTab('import')}>JSONを取り込む</button>
      <button type="button" aria-pressed={tab === 'export'} onClick={() => setTab('export')}>JSONを書き出す</button>
    </div>
    {tab === 'import' ? <YearImportSection years={years} onImported={onImported} /> : <ExportSection years={years} />}
  </div>;
}

function ExportSection({ years }: { years: readonly IndustryYear[] }) {
  const [yearText, setYearText] = useState(() => String(years[0]?.gregorianYear ?? ''));
  const [period, setPeriod] = useState<MonthRange>(ALL_MONTHS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const download = async () => {
    if (monthRangeError(period) || !yearText) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const archive = await fetchIndustryYearArchive(Number(yearText));
      const categories = archive.categories.map(c => ({ ...c, monthlyPrices: c.monthlyPrices.filter(p => inMonthRange(p, period)) }));
      const months = [...new Set(categories.flatMap(c => c.monthlyPrices.map(p => `${p.year}-${String(p.month).padStart(2, '0')}`)))].sort();
      if (period.mode === 'range' && months.length === 0) throw new Error('指定期間の月別株価がありません。');
      const scope = period.mode === 'all' ? 'full' : 'partial';
      const name = scope === 'full' ? archiveFileName(archive.label) : archiveFileName(`${archive.label}_${period.from}_${period.to}_月指定`);
      downloadJson(name, { ...archive, categories, transferScope: { kind: scope, months } });
      setNotice(`${archive.label}を書き出しました（${scope === 'full' ? '年分まるごと' : '月指定'}・月別株価 ${months.length}か月）。`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return <section className="admin-detail">
    <h3 className="admin-transfer-title">JSONを書き出す</h3>
    <p className="admin-transfer-help">控え・復元用は「公表済みの全月」、月別データの受け渡しは「期間を指定」を選びます。</p>
    <label className="admin-label">書き出す年分
      <select className="admin-select" value={yearText} disabled={busy} onChange={e => {setYearText(e.target.value);setNotice(null);}}>
        {years.map(y => <option key={y.gregorianYear} value={y.gregorianYear}>{y.label}</option>)}
      </select>
    </label>
    <MonthRangeFields label="書き出す月の範囲" value={period} disabled={busy} onChange={value => {setPeriod(value);setNotice(null);}} />
    <p className="admin-transfer-help">基礎情報はどちらにも含まれます。月指定のJSONは、年分まるごとの復元には使用できません。</p>
    {error && <AdminAlert kind="error" scrollKey={error}>{error}</AdminAlert>}
    {notice && <p role="status" className="admin-transfer-help">{notice}</p>}
    <div><button type="button" className="app-tool-btn admin-btn-primary" disabled={busy || !!monthRangeError(period) || !yearText} onClick={() => void download()}>{busy ? '書き出し中…' : 'JSONで書き出す'}</button></div>
  </section>;
}
