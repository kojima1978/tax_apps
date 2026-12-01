import { useRef, useState, type DragEvent } from 'react';
import type { IndustryYear } from '@/data/industryDataset';
import { AdminAlert } from './AdminAlert';
import { MonthRangeFields } from './MonthRangeFields';
import { ALL_MONTHS, monthRangeError, type MonthRange } from './monthRange';
import { parseYearArchive, type ParsedArchive } from './yearArchive';
import { applyIndustryTransfer, industryBackupUrl, listIndustryBackups, previewIndustryTransfer, type MasterField, type TransferMode, type TransferOptions, type TransferPreview, type TransferResult } from './api';

const MODES: { value: TransferMode; label: string; help: string }[] = [
  { value: 'add', label: '未登録の月だけ追加（おすすめ）', help: '登録済みの月は変更しません。途中まで登録されている月も対象外です。' },
  { value: 'months', label: '指定月を上書き', help: '選んだ月の株価と2年平均を更新します。JSONにない行はそのまま残ります。' },
  { value: 'master', label: '基礎情報を更新', help: '選んだ項目だけを更新します。月別株価は変更しません。' },
  { value: 'replace', label: '年分まるごと復元', help: 'この年分をJSONの内容に完全に置き換えます。JSONにない業種目・月別株価は削除します。' },
];
const GROUPS: { label: string; fields: MasterField[] }[] = [
  { label: 'B（配当）', fields: ['dividend'] }, { label: 'C（利益）', fields: ['profit'] }, { label: 'D（純資産）', fields: ['netAsset'] }, { label: '前年平均', fields: ['previousYearAveragePrice'] },
  { label: '業種目名', fields: ['name'] }, { label: '分類', fields: ['level','largeName','middleName','smallName'] }, { label: '内容説明', fields: ['description'] },
];
const DEFAULT_FIELDS: MasterField[] = ['dividend','profit','netAsset','previousYearAveragePrice'];
const KIND_LABELS = {added:'追加',changed:'変更',deleted:'削除',unchanged:'変更なし',skipped:'対象外'};

export function YearImportSection({ years, onImported }: { years: readonly IndustryYear[]; onImported: () => Promise<void> }) {
  const [archive, setArchive] = useState<ParsedArchive | null>(null);
  const [fileData, setFileData] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState<TransferMode>('add');
  const [period, setPeriod] = useState<MonthRange>(ALL_MONTHS);
  const [fields, setFields] = useState<MasterField[]>(DEFAULT_FIELDS);
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmYear, setConfirmYear] = useState('');
  const [result, setResult] = useState<TransferResult | null>(null);
  const [shown, setShown] = useState(50);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const [backupYear, setBackupYear] = useState(String(years[0]?.gregorianYear ?? ''));
  const [backups, setBackups] = useState<string[] | null>(null);
  const generation = useRef(0);
  const invalidate = () => {generation.current++;setPreview(null);setConfirmed(false);setConfirmYear('');setError(null);setResult(null);setShown(50);};
  const existing = archive ? years.some(y=>y.era===archive.era && y.eraYear===archive.eraYear) : false;
  const options: TransferOptions = {mode, period: mode==='replace'||mode==='master' ? ALL_MONTHS : period, fields};
  const badSettings = (mode==='add'||mode==='months') ? monthRangeError(period) : mode==='master' && fields.length===0 ? '更新項目を選んでください。' : null;
  const load = async (file?: File) => {
    if(!file || busy) return;
    invalidate();const version=generation.current;
    setArchive(null);setFileData(null);setFileName(file.name);setMode('add');setPeriod(ALL_MONTHS);setFields(DEFAULT_FIELDS);
    try {
      const text=await file.text();
      if(version!==generation.current) return;
      const parsed=parseYearArchive(text);
      if(!parsed.ok) throw new Error(parsed.error);
      setArchive(parsed.archive);setFileData(JSON.parse(text));
    } catch(e) {if(version===generation.current)setError(e instanceof Error?e.message:String(e));}
  };
  const drop = (e: DragEvent<HTMLDivElement>) => {e.preventDefault();void load(e.dataTransfer.files[0]);};
  const check = async () => {
    if(!archive || badSettings) return;
    invalidate();setBusy(true);
    const version=generation.current;
    try {const response=await previewIndustryTransfer(fileData,options);if(version===generation.current)setPreview(response.preview);}
    catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  };
  const apply = async () => {
    if(!preview || !confirmed || (mode==='replace' && confirmYear!==preview.label)) return;
    setBusy(true);setError(null);
    try {
      const response=await applyIndustryTransfer(fileData,options,preview.revision,confirmYear);
      setResult(response);setPreview(null);setArchive(null);setFileData(null);setBackups(null);
      try {await onImported();} catch {setError('登録は完了しました。一覧の再読込に失敗したため画面を更新してください。');}
    } catch(e) {setError(e instanceof Error?e.message:String(e));setPreview(null);setConfirmed(false);}
    finally{setBusy(false);}
  };
  const changes=preview?.diffs.filter(d=>showUnchanged || d.kind!=='unchanged') ?? [];
  return <section className="admin-detail">
    <h3 className="admin-transfer-title">JSONを取り込む</h3>
    <div className="admin-transfer-step"><span className="admin-transfer-step-number">1</span><h4>ファイルを選ぶ</h4></div>
    <div className="admin-dropzone" onDragOver={e=>e.preventDefault()} onDrop={drop}>
      <label className="admin-label">業種目データのJSON
        <input type="file" className="admin-input" accept="application/json,.json" disabled={busy} onChange={e=>void load(e.target.files?.[0])} />
      </label>
      <p className="admin-transfer-help">ここへドラッグしても読み込めます。選んだだけでは登録されません。</p>
    </div>
    {archive && <>
      <p className="admin-transfer-file"><strong>{archive.label}</strong><span>{archive.categories.length}業種目・月別株価{archive.monthlyPriceCount}件</span><span>{fileName}</span></p>
      <div className="admin-transfer-step"><span className="admin-transfer-step-number">2</span><h4>取込方法を選ぶ</h4></div>
      <label className="admin-label">取込方法
        <select className="admin-select" value={mode} disabled={busy} onChange={e=>{invalidate();setMode(e.target.value as TransferMode);}}>
          {MODES.filter(m=>existing || m.value!=='master').map(m=><option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
      <p className="admin-transfer-help">{existing ? MODES.find(m=>m.value===mode)?.help : '未登録の年分です。基礎情報と対象月の株価を新規登録します。'}</p>
      {(mode==='add'||mode==='months') && <MonthRangeFields label="対象の月" value={period} disabled={busy} onChange={v=>{invalidate();setPeriod(v);}} />}
      {mode==='master' && <fieldset className="admin-month-range"><legend>更新する項目</legend><div className="admin-transfer-fields">
        {GROUPS.map(g=><label key={g.label}><input type="checkbox" disabled={busy} checked={g.fields.every(f=>fields.includes(f))} onChange={e=>{invalidate();setFields(e.target.checked?[...new Set([...fields,...g.fields])]:fields.filter(f=>!g.fields.includes(f)));}} />{g.label}</label>)}
      </div></fieldset>}
      {mode==='replace' && <AdminAlert kind="warn" scrollKey="replace-mode">復元前の年分を自動保存してから置き換えます。月指定の書き出しJSONは使用できません。以前の形式のJSONは、年分全体がそろっていることを確認してください。</AdminAlert>}
      {badSettings && <p role="alert" className="admin-transfer-help">{badSettings}</p>}
      <div><button type="button" className="app-tool-btn admin-btn-primary" disabled={busy||!!badSettings} onClick={()=>void check()}>{busy?'処理中…':'差分を確認する'}</button></div>
    </>}
    {preview && <section className="admin-transfer-review" aria-label="登録前の確認">
      <div className="admin-transfer-step"><span className="admin-transfer-step-number">3</span><h4>差分を確認して登録</h4></div>
      <p className="admin-transfer-help"><strong>{preview.label}</strong> · {MODES.find(m=>m.value===mode)?.label}{preview.months.length>0 && ` · 対象月：${preview.months.join('、')}`}</p>
      <div className="admin-transfer-counts">{Object.entries(preview.counts).map(([kind,count])=><span key={kind}><strong>{count}</strong>{KIND_LABELS[kind as keyof typeof KIND_LABELS]}</span>)}</div>
      <p className="admin-transfer-help">件数は項目単位です（株価・2年平均はそれぞれ1項目）。対象外は登録済み月など、今回更新しない項目です。</p>
      <details><summary>変更前後の値を見る</summary>
        <label className="admin-transfer-check"><input type="checkbox" checked={showUnchanged} onChange={e=>{setShowUnchanged(e.target.checked);setShown(50);}} />変更なしも表示</label>
        <div className="admin-scroll"><table className="admin-table"><thead><tr><th>処理</th><th>業種目</th><th>年月・項目</th><th>現在の値</th><th>JSONの値</th></tr></thead><tbody>
          {changes.slice(0,shown).map((d,i)=><tr key={i}><td>{KIND_LABELS[d.kind]}</td><td>{d.number} {d.name}</td><td>{d.month} {d.field}</td><td>{d.before??'—'}</td><td>{d.after??'—'}</td></tr>)}
        </tbody></table></div>
        {changes.length===0 && <p className="admin-transfer-help">変更はありません。</p>}
        {changes.length>shown && <button type="button" className="app-tool-btn" onClick={()=>setShown(v=>v+100)}>続きを表示（残り{changes.length-shown}項目）</button>}
      </details>
      {preview.counts.added+preview.counts.changed+preview.counts.deleted===0 ? <p role="status" className="admin-transfer-help">登録する変更はありません。上書き訂正する場合は取込方法を変更してください。</p> : <>
        {mode==='replace' && <label className="admin-label">復元する年分「{preview.label}」を入力
          <input className="admin-input" disabled={busy} value={confirmYear} onChange={e=>setConfirmYear(e.target.value)} />
        </label>}
        <label className="admin-transfer-check"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} />{mode==='replace'?'削除されるデータを含め、復元内容を確認しました':'対象と変更内容を確認しました'}</label>
        <div><button type="button" className={`app-tool-btn ${mode==='replace'?'admin-btn-danger':'admin-btn-primary'}`} disabled={busy||!confirmed||(mode==='replace'&&confirmYear!==preview.label)} onClick={()=>void apply()}>{busy?'登録中…':mode==='replace'?`${preview.label}をまるごと復元`:'この内容で登録する'}</button></div>
      </>}
    </section>}
    {error && <AdminAlert kind="error" scrollKey={error}>{error}</AdminAlert>}
    {result && <AdminAlert kind="ok" scrollKey={result.label}>{result.label}の登録が完了しました。追加 {result.counts.added}・変更 {result.counts.changed}・削除 {result.counts.deleted}項目。
      {result.backupId && <> <a href={industryBackupUrl(result.backupId)} download>更新前のJSONをダウンロード</a></>}
    </AdminAlert>}
    {years.length>0 && <details className="admin-transfer-backups"><summary>更新前のバックアップから戻す</summary>
      <p className="admin-transfer-help">更新前の年分JSONはサーバーにも自動保存されます。ダウンロードして「年分まるごと復元」で読み込むと戻せます。</p>
      <div className="admin-prompt-actions"><label className="admin-label">バックアップの年分<select className="admin-select" value={backupYear} onChange={e=>{setBackupYear(e.target.value);setBackups(null);}}>{years.map(y=><option key={y.gregorianYear} value={y.gregorianYear}>{y.label}</option>)}</select></label>
        <button type="button" className="app-tool-btn" disabled={busy} onClick={()=>{setBusy(true);void listIndustryBackups(Number(backupYear)).then(r=>setBackups(r.backups)).catch(e=>setError(String(e))).finally(()=>setBusy(false));}}>バックアップを表示</button></div>
      {backups?.length===0 && <p className="admin-transfer-help">この年分のバックアップはまだありません。</p>}
      {backups && <ul>{backups.map(id=><li key={id}><a href={industryBackupUrl(id)} download>{new Date(Number(id.split('-')[1])).toLocaleString('ja-JP')} の更新前JSON</a></li>)}</ul>}
    </details>}
  </section>;
}
