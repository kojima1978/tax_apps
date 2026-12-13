import { useState } from 'react';
import { Check, Sparkles, Undo2 } from 'lucide-react';
import { useNotice } from '../../components/Notice';
import { api, errorMessage } from '../../lib/api';
import { num } from '../../lib/format';
import type { PatternLearningCandidate } from '../../../server/lib/import/summary';

type Props = {
  caseId: string;
  candidates: readonly PatternLearningCandidate[];
  dismissed: readonly PatternLearningCandidate[];
  onSaved: (key: string) => void;
  onDismiss: (keys: readonly string[]) => void;
  onRestore: (key: string) => void;
};
type Scope = 'case' | 'global';

const INITIAL_VISIBLE = 12;

export function PatternLearningCandidates({ caseId, candidates, dismissed, onSaved, onDismiss, onRestore }: Props) {
  const notice = useNotice();
  const [keywords, setKeywords] = useState<Record<string, string>>({});
  const [scopes, setScopes] = useState<Record<string, Scope>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);

  const chosen = candidates.filter(item => selected.has(item.key));
  const globalCount = chosen.filter(item => scopes[item.key] === 'global').length;
  const keyword = (item: PatternLearningCandidate) => keywords[item.key] ?? item.description;
  const busy = busyKey !== null;
  if (candidates.length === 0 && dismissed.length === 0) return null;

  const dismiss = (keys: readonly string[]) => {
    onDismiss(keys);
    setSelected((current) => new Set([...current].filter((key) => !keys.includes(key))));
  };

  const add = async (items: readonly PatternLearningCandidate[]) => {
    if (items.some((item) => !keyword(item).trim())) return notice.error('登録するキーワードを入力してください。');
    if (busy || !items.length) return;
    let savedCount = 0;
    try {
      for (const item of items) {
        setBusyKey(item.key);
        const result = await api.post<{ message: string }>(`/cases/${caseId}/patterns/add`, {
          category: item.category,
          keyword: keyword(item).trim(),
          scope: scopes[item.key] ?? 'case',
        });
        setSelected((current) => new Set([...current].filter((key) => key !== item.key)));
        onSaved(item.key);
        savedCount++;
        if (items.length === 1) notice.success(result.message);
      }
      if (items.length > 1) notice.success(`${num(savedCount)}件のパターンを登録しました。`);
    } catch (error) {
      notice.error(`${num(savedCount)}件を登録しました。残りの登録を確認してください。${errorMessage(error)}`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className="card p-3 sm:p-4 [overflow-wrap:anywhere]" aria-label="分類パターンの学習候補">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={18} className="text-blue-700" aria-hidden />
        <h3 className="font-semibold">分類パターンの学習候補</h3>
        {candidates.length > 0 && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-sm text-blue-900">残り{num(candidates.length)}件</span>}
      </div>
      {candidates.length === 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-emerald-800">
          <Check size={16} aria-hidden />すべての候補を確認しました。
        </p>
      ) : (
        <div className="mt-2 space-y-3 text-sm">
          <p className="text-slate-600">次回から使う分類ルールだけを登録してください。今回の取引は変わりません。</p>
          {chosen.length > 0 && (
            <div className="sticky top-24 z-10 lg:top-16 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2">
              <span className="mr-auto font-medium">{num(chosen.length)}件選択中
                {globalCount > 0 && <span className="ml-2 text-amber-900">全案件に適用 {num(globalCount)}件</span>}
              </span>
              <button type="button" className="btn btn-secondary btn-sm min-h-10" disabled={busy} onClick={() => setSelected(new Set())}>選択解除</button>
              <button type="button" className="btn btn-secondary btn-sm min-h-10" disabled={busy} onClick={() => dismiss([...selected])}>まとめて見送る</button>
              <button type="button" className="btn btn-primary btn-sm min-h-10" disabled={busy || chosen.some(item => !keyword(item).trim())} onClick={() => add(chosen)}>
                {busy ? '登録中…' : `選択した${num(chosen.length)}件を登録`}
              </button>
            </div>
          )}
          {candidates.slice(0, showAll ? undefined : INITIAL_VISIBLE).map(candidate => {
            const { key, description, category, count, autoCategory } = candidate;
            const global = scopes[key] === 'global';
            const invalid = !keyword(candidate).trim();
            return (
              <fieldset key={key} disabled={busy} className={`min-w-0 rounded-lg border p-3 ${selected.has(key) ? 'border-blue-400 bg-blue-50/50' : 'border-slate-200'}`}>
                <label className="flex min-h-9 cursor-pointer flex-wrap items-center gap-2">
                  <input type="checkbox" className="size-4" aria-label={`「${description}」を「${category}」に分類する候補を選択`} checked={selected.has(key)} onChange={event => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(key);
                    else next.delete(key);
                    setSelected(next);
                  }} />
                  <strong className="rounded bg-blue-100 px-2 py-1 text-blue-950">{category}</strong>
                  <span className="text-xs text-slate-600">アプリの予測　{autoCategory || '予測なし'}</span>
                  <span className="ml-auto text-xs text-slate-600">{num(count)}行</span>
                </label>
                <div className="mt-1 grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem] lg:grid-cols-[minmax(0,1fr)_10rem_auto] lg:items-end">
                  <label className="min-w-0 text-xs text-slate-600">摘要キーワード
                    <input className="input mt-1 min-h-10" aria-invalid={invalid} value={keyword(candidate)}
                      onChange={event => setKeywords({ ...keywords, [key]: event.target.value })} />
                  </label>
                  <label className="min-w-0 text-xs text-slate-600">適用範囲
                    <select className={`input mt-1 min-h-10 ${global ? 'border-amber-500 bg-amber-50' : ''}`} value={scopes[key] ?? 'case'}
                      onChange={event => setScopes({ ...scopes, [key]: event.target.value as Scope })}>
                      <option value="case">この案件だけ</option>
                      <option value="global">全案件</option>
                    </select>
                  </label>
                  <div className="flex gap-2 sm:max-lg:col-span-2 sm:justify-end">
                    <button type="button" className="btn btn-secondary min-h-10 max-sm:flex-1" onClick={() => dismiss([key])}>見送る</button>
                    <button type="button" className="btn btn-primary min-h-10 max-sm:flex-1" disabled={invalid} onClick={() => add([candidate])}>
                      {busyKey === key ? '登録中…' : global ? '全案件に登録' : 'この案件に登録'}
                    </button>
                  </div>
                </div>
                {invalid && <p role="alert" className="mt-1 text-xs text-red-800">摘要キーワードを入力してください。</p>}
                {keyword(candidate) !== description && <p className="mt-1 text-xs text-slate-600">元の摘要　{description}</p>}
              </fieldset>
            );
          })}
          {!showAll && candidates.length > INITIAL_VISIBLE && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAll(true)}>
              残り{num(candidates.length - INITIAL_VISIBLE)}件を表示
            </button>
          )}
        </div>
      )}
      {dismissed.length > 0 && (
        <details className="mt-3 border-t border-slate-200 pt-3 text-sm">
          <summary className="cursor-pointer font-medium">見送った候補 {num(dismissed.length)}件</summary>
          <p className="mt-1 text-slate-600">このタブで候補に戻して、もう一度選べます。</p>
          <ul className="mt-2 space-y-2">
            {dismissed.map((candidate) => (
              <li key={candidate.key} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2">
                <span>{candidate.description} → {candidate.category}</span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { setShowAll(true); onRestore(candidate.key); }}><Undo2 size={14} aria-hidden />候補に戻す</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
