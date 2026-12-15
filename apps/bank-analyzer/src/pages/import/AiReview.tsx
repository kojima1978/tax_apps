import { useEffect, useState } from 'react';
import { useApiData } from '../../hooks/useApiData';
import { api, errorMessage, saveBlob } from '../../lib/api';
import { reviewRules } from './ruleReview';
import { examplesCsv, historyCsv, improvementPrompt, statuses, type Change, type Example, type ReviewData, type Status } from './aiExamples';

const path = '/settings/ai-review';
const download = (csv: string, name: string) => saveBlob(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), name + '.csv');

export function AiReview({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const { data, error, loading, reload } = useApiData(path, () => api.get<ReviewData>(path));
  const [status, setStatus] = useState<Status>('new');
  const [selected, setSelected] = useState<string[]>([]);
  const [examples, setExamples] = useState<Example[]>([]);
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => onDirty(examples.length > 0 || !!answer), [examples, answer, onDirty]);

  if (error) return <p role="alert">{error} <button className="btn btn-secondary" onClick={reload}>再読み込み</button></p>;
  if (!data || loading) return <p>読み込み中…</p>;
  const { groups, current } = data;
  const pending = groups.filter(g => g.status === 'new');
  const total = (rows: Example[]) => rows.reduce((n, g) => n + g.count, 0);
  const visible = groups.filter(g => g.status === status && [g.description, g.original, g.category].some(s => s.includes(query.trim())));
  const chosen = groups.filter(g => selected.includes(g.key));
  const review = reviewRules(current.rules, answer);
  const prompt = improvementPrompt(data, examples);
  const incomplete = examples.some(g => !g.description.trim());
  const reset = () => { setExamples([]); setAnswer(''); setSelected([]); setQuery(''); };
  const update = async (action: Status | 'save') => {
    setBusy(true);
    try {
      await api.post(path, { action, keys: selected, version: current.version, rules: action === 'save' ? review.rules : undefined });
      setMessage(action === 'save' ? '保存しました。次回の分類用プロンプトに反映されます。' : '候補を「' + statuses[action] + '」に移しました。');
      reset();
      reload();
    } catch (err) { setMessage(errorMessage(err)); }
    finally { setBusy(false); }
  };
  const history = async (scope: string) => {
    setBusy(true);
    try {
      const { changes } = await api.get<{ changes: Change[] }>(path + '/history?scope=' + scope);
      if (changes.length) download(historyCsv(changes), scope === 'ai' ? 'AI取込の分類変更履歴' : '未分類からの変更履歴');
      setMessage(changes.length ? changes.length + '件の変更履歴を出力しました。' : '該当する変更履歴はありません。');
    } catch (err) { setMessage(errorMessage(err)); }
    finally { setBusy(false); }
  };
  return <section className="card space-y-4 p-4 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-lg font-semibold">AI分類の改善</h2><span>全案件共通 Ver.{current.version}</span>
    </div>
    {message && <p role="status" className="rounded bg-blue-50 p-3 text-blue-950">{message}</p>}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
    {!examples.length ? <>
      <p>AI取込み後の修正を集計します。外部で分類したCSVは、口座確認で「AIが分類したCSVです」を選んでください。</p>
      <div className="grid grid-cols-3 gap-2">
        {([['未分類の解消', total(pending.filter(g => g.original === '未分類'))],
          ['誤分類の修正', total(pending.filter(g => g.original !== '未分類'))], ['未解決', data.unresolved]] as const).map(([label, count]) =>
          <div key={label} className="rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-600">{label}</span>
            <strong className="block text-xl">{count.toLocaleString()}件</strong></div>)}
      </div>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium text-blue-800">変更履歴をCSV出力</summary>
        <p className="my-2">全案件の修正を1件ずつ出力します。摘要・変更日時・変更前後の分類・取消日時を含むため、取扱いにご注意ください。</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" onClick={() => void history('unclassified')}>未分類からの変更（全取引）</button>
          <button className="btn btn-secondary" onClick={() => void history('ai')}>AI取込みの変更（全分類）</button>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(statuses) as Status[]).map(s =>
          <button className={status === s ? 'btn btn-primary' : 'btn btn-secondary'} key={s} aria-pressed={status === s}
            onClick={() => { setStatus(s); reset(); setMessage(''); }}>{statuses[s]} {groups.filter(g => g.status === s).length}種類</button>)}
        <input className="input sm:ml-auto sm:max-w-52" aria-label="摘要・分類で検索" placeholder="摘要・分類で検索" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {!visible.length ? <p className="py-6 text-center text-slate-600">該当する候補はありません。</p> :
        <div className="max-h-96 overflow-auto rounded-lg border">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-slate-100"><tr>{['摘要', '入出金', 'AIの元分類', '修正後', '件数'].map(h =>
              <th className="whitespace-nowrap p-2" key={h}>{h}</th>)}</tr></thead>
            <tbody>{visible.map(g => <tr key={g.key} className={'border-t ' + (selected.includes(g.key) ? 'bg-blue-50' : '')}>
              <td className="p-2"><label className="flex min-w-36 items-center gap-2 break-all">
                {status !== 'applied' && <input type="checkbox" checked={selected.includes(g.key)}
                  onChange={e => setSelected(e.target.checked ? [...selected, g.key] : selected.filter(k => k !== g.key))} />}
                {g.description || '（摘要なし）'}</label>
                {g.conflict && <span className="text-xs text-amber-800">同じ摘要で複数の分類あり</span>}</td>
              <td className="p-2">{g.direction}</td><td className="p-2">{g.original}</td>
              <td className="p-2 font-semibold">{g.category}</td><td className="p-2">{g.count}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      {status !== 'applied' && <div className="flex flex-wrap items-center gap-2">
        <span>{chosen.length}種類を選択</span>
        {(['new','hold','ignored'] as const).filter(s => s !== status).map(s =>
          <button key={s} className="btn btn-secondary" disabled={!chosen.length} onClick={() => void update(s)}>{statuses[s]}に移す</button>)}
        <button className="btn btn-primary sm:ml-auto" disabled={!chosen.length} onClick={() => { setExamples(chosen); setMessage(''); }}>出力内容を確認</button>
      </div>}
    </> : <>
      <h3 className="font-semibold">1. 修正例を確認（{examples.length}種類）</h3>
      <p>摘要から個人名や口座番号を取り除いてください。ここでの編集は出力だけに使います。</p>
      {examples.map((g, i) => <label key={g.key} className="flex flex-wrap items-center gap-2">
        <input className="input sm:max-w-sm" aria-label={i + 1 + '件目の出力用摘要'} value={g.description}
          onChange={e => setExamples(examples.map(x => x === g ? { ...x, description: e.target.value } : x))} />
        {g.direction}　{g.original} → {g.category}（{g.count}件）
      </label>)}
      <details><summary className="cursor-pointer text-blue-800">AIに渡す全文を確認</summary>
        <textarea readOnly className="input mt-2" rows={10} value={prompt} aria-label="改善用プロンプト" onFocus={e => e.target.select()} /></details>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-secondary" onClick={() => {
          if (answer && !window.confirm('入力した回答を破棄して選択に戻りますか？')) return;
          setAnswer(''); setExamples([]); setMessage('');
        }}>選択に戻る</button>
        <button className="btn btn-secondary" disabled={incomplete} onClick={() => download(examplesCsv(examples), '分類の修正例')}>修正例をCSV出力</button>
        <button className="btn btn-primary" disabled={incomplete} onClick={async () => {
          try { await navigator.clipboard.writeText(prompt); setMessage('コピーしました。AIに貼り付け、回答を下の欄に入力してください。'); }
          catch { setMessage('「AIに渡す全文を確認」を開いて手動でコピーしてください。'); }
        }}>改善用プロンプトをコピー</button>
      </div>
      <h3 className="border-t pt-4 font-semibold">2. AIの回答を貼り付けて変更点を確認</h3>
      <textarea className="input" rows={6} value={answer} onChange={e => setAnswer(e.target.value)} aria-label="AIの回答" placeholder="# 改善後のルール全文" />
      {review.error && <p role="alert" className="text-red-800">{review.error}</p>}
      {answer && !review.error && <div className="space-y-2 break-words">
        {review.changes && <p className="whitespace-pre-wrap">{review.changes}</p>}
        {!review.canSave && <p>現在のルールと同じです。</p>}
        {review.added.length > 0 && <div className="rounded bg-emerald-50 p-3 text-emerald-900">追加{review.added.map(s => <p key={s}>＋ {s}</p>)}</div>}
        {review.removed.length > 0 && <div className="rounded bg-red-50 p-3 text-red-900">削除{review.removed.map(s => <p key={s}>− {s}</p>)}</div>}
        <details><summary>保存する全文</summary><p className="whitespace-pre-wrap">{review.rules}</p></details>
      </div>}
      <p>全案件の次回の分類用プロンプトに反映し、選択した{examples.length}種類を反映済みにします。取引は変更しません。</p>
      {message && <p className="text-blue-900">{message}</p>}
      <button className="btn btn-primary" disabled={!review.canSave || incomplete} onClick={() => void update('save')}>次回用に保存</button>
    </>}
    </fieldset>
  </section>;
}
