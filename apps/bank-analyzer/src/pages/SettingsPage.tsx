// 全体の設定（Django: settings_view・settings.html）。分析パラメータと、全案件共通の分類パターン。
//
// Django 版から直したもの:
// - 分析条件を保存すると、そのときの分類パターンまで一緒に書き戻していた（一度保存すると
//   コード側の既定パターンを直しても反映されなくなる）→ 保存はパラメータだけ
//   （server/services/settings.ts。画面もパラメータの欄しか送らない）
// - 入力に誤りがあると画面全体が作り直され、同時に直していた他の欄も元へ戻っていた
//   → 欄ごとのメッセージ（400 の errors）だけを出し、入力は残す
// - 「いつ効く設定なのか」が画面に無かった。閾値を変えても分類済みの取引が変わらない理由が
//   分からないため、どちらの種類かを節ごとに書く（多額取引・資金移動は表示のたびに判定、
//   贈与判定・ファジーは取込時の候補表示と自動分類のときに使う）
// - 既定値が画面のどこにも無く、触ったあとで元の値に戻せなかった → 欄ごとに既定値を出す
//
// 「質問文の下書き」は Django 版に無い節（お客様への確認事項。文と選び方は server/lib/questions.ts）

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Coins, MessageSquareText, Save, Search, Settings as SettingsIcon, Tags } from 'lucide-react';
import { Breadcrumb } from '../components/Layout';
import { useNotice } from '../components/Notice';
import { useApiData } from '../hooks/useApiData';
import { ApiError, api, errorMessage } from '../lib/api';
import { num } from '../lib/format';
import { PatternManager, type PatternChange } from './analysis/PatternManager';
import { STANDARD_CATEGORIES } from '../../server/lib/categories';
import { DEFAULT_QUESTION_TEMPLATES, QUESTION_PLACEHOLDERS, QUESTION_SHEET_TITLE, QUESTION_TEMPLATE_FIELDS, QUESTION_TEMPLATE_MAX, type QuestionTemplates } from '../../server/lib/questions';
import type { PatternItem } from './analysis/types';

type Settings = {
  largeAmountThreshold: number;
  transferDaysWindow: number;
  transferTolerance: number;
  transferDateMode: 'after_only' | 'both';
  giftThreshold: number;
  preDeathMonths: number;
  fuzzy: { enabled: boolean; threshold: number; useTokenSetRatio: boolean };
};
type Loaded = { settings: Settings; patterns: PatternItem[]; questionTemplates: QuestionTemplates };

// 欄の定義（範囲は server/services/settings.ts の RANGES と同じ。検証はサーバが行う）
const NUM_FIELDS = {
  largeAmountThreshold: { label: '多額取引の基準額（円）', help: 'この金額以上の取引を「多額取引」として検出します', min: 0, max: 1_000_000_000, def: 500_000 },
  transferDaysWindow: { label: '出金と入金の間隔（日）', help: 'この期間内にある出金と入金の組を資金移動として検出します', min: 0, max: 30, def: 3 },
  transferTolerance: { label: '許容する金額差（円）', help: '出金額と入金額の差がこの範囲内であれば資金移動と判定します', min: 0, max: undefined, def: 1000 },
  giftThreshold: { label: '贈与候補の基準額（円）', help: 'この金額以上の振込を「贈与・教育費」の候補として自動分類します', min: 0, max: 1_000_000_000, def: 1_000_000 },
  preDeathMonths: { label: '相続開始前の確認期間（か月）', help: '相続開始日の前日までの現金引出しと多額の出金を確認します（1〜36か月）', min: 1, max: 36, def: 3 },
  fuzzyThreshold: { label: 'あいまい一致のしきい値', help: '0〜100で指定します。高いほど、よく似た摘要だけが候補になります', min: 0, max: 100, def: 90 },
} as const;
type NumField = keyof typeof NUM_FIELDS;

const MODES = [
  { value: 'after_only', label: '出金日以降の入金のみ（推奨）' },
  { value: 'both', label: '出金日の前後を検索' },
] as const;

type Form = Record<NumField, string> & { transferDateMode: string; fuzzyEnabled: boolean };

const toForm = (s: Settings): Form => ({
  largeAmountThreshold: String(s.largeAmountThreshold),
  transferDaysWindow: String(s.transferDaysWindow),
  transferTolerance: String(s.transferTolerance),
  giftThreshold: String(s.giftThreshold),
  preDeathMonths: String(s.preDeathMonths),
  fuzzyThreshold: String(s.fuzzy.threshold),
  transferDateMode: s.transferDateMode,
  fuzzyEnabled: s.fuzzy.enabled,
});

function NumberField({ name, value, error, onChange }: { name: NumField; value: string; error: string | undefined; onChange: (v: string) => void }) {
  const { label, help, min, max, def } = NUM_FIELDS[name];
  const id = `set-${name}`;
  const yen = label.endsWith('（円）');
  const [editing, setEditing] = useState(false);
  const display = yen && !editing && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? num(Number(value)) : value;
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type={yen ? 'text' : 'number'}
        inputMode="numeric"
        onBlur={() => setEditing(false)}
        className={`input scroll-mt-24 ${error ? 'border-red-400' : ''}`}
        value={display}
        min={min}
        max={max}
        step={1}
        onChange={(e) => {
          setEditing(true);
          onChange(yen ? e.target.value.normalize('NFKC').replace(/,/g, '') : e.target.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className="mt-1 text-xs text-slate-500">
        {help}。既定値 {num(def)}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

// 節の見出し。いつ効く設定なのかを添える
function Section({ icon: Icon, title, note, children }: { icon: typeof Coins; title: string; note: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 px-4 py-4 sm:px-6">
      <h3 className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
        <Icon size={16} className="text-slate-500" aria-hidden="true" />
        {title}
        <small className="font-normal text-slate-500">{note}</small>
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function AnalysisParamsForm({ settings, onSaved, onDirty }: { settings: Settings; onSaved: (s: Settings) => void; onDirty: (dirty: boolean) => void }) {
  const notice = useNotice();
  const base = useMemo(() => toForm(settings), [settings]);
  const [form, setForm] = useState<Form>(base);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  // 保存が通ると新しい値が「開いたときの形」になる（入力欄もそこへ合わせる）
  const [lastBase, setLastBase] = useState(base);
  if (lastBase !== base) {
    setLastBase(base);
    setForm(base);
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
  };
  const field = (name: NumField) => (
    <NumberField key={name} name={name} value={form[name]} error={errors[name]} onChange={(v) => set({ [name]: v } as Partial<Form>)} />
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty || busy) return;
    setBusy(true);
    try {
      // 値は打ったままの文字列で送る（画面で数値に直すと、空欄が 0 円として通ってしまう）
      const res = await api.put<{ settings: Settings; message: string }>('/settings/analysis', { ...form });
      setErrors({});
      notice.success(res.message);
      onSaved(res.settings);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.errors);
        requestAnimationFrame(() => document.getElementById(`set-${Object.keys(err.errors)[0]}`)?.focus());
      }
      notice.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} noValidate>
      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">分析条件</legend>
        <Section icon={Coins} title="多額取引・相続開始前の出金" note="次に分析画面を開くと反映されます">
          <div className="grid gap-4 sm:grid-cols-2">
            {field('largeAmountThreshold')}
            {field('preDeathMonths')}
          </div>
        </Section>
        <Section icon={ArrowLeftRight} title="資金移動の検出" note="別の口座の出金と入金を照合します">
          <div className="grid gap-4 md:grid-cols-3">
            {field('transferDaysWindow')}
            {field('transferTolerance')}
            <div className="min-w-0">
              <label className="label" htmlFor="set-transferDateMode">
                入金日の範囲
              </label>
              <select
                id="set-transferDateMode"
                className={`input ${errors.transferDateMode ? 'border-red-400' : ''}`}
                value={form.transferDateMode}
                onChange={(e) => set({ transferDateMode: e.target.value })}
                aria-describedby="set-transferDateMode-help"
              >
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <p id="set-transferDateMode-help" className="mt-1 text-xs text-slate-500">
                出金当日を含め、指定した日数の範囲で探します。
              </p>
              {errors.transferDateMode && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {errors.transferDateMode}
                </p>
              )}
            </div>
          </div>
        </Section>
        <Section icon={Search} title="自動分類と候補の表示" note="保存済みの分類は変わりません">
          <div className="grid gap-4 sm:grid-cols-2">
            {field('giftThreshold')}
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5" checked={form.fuzzyEnabled} onChange={(e) => set({ fuzzyEnabled: e.target.checked })} />
                <span>
                  あいまい一致を使う
                  <span className="mt-1 block text-xs text-slate-500">摘要がキーワードと完全に一致しなくても、似ていれば分類の候補にします</span>
                </span>
              </label>
              {(form.fuzzyEnabled || errors.fuzzyThreshold) && field('fuzzyThreshold')}
            </div>
          </div>
        </Section>
      </fieldset>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
        {dirty && <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
          onClick={() => { setForm(base); setErrors({}); }}>変更を取り消す</button>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={!dirty || busy}>
          <Save size={16} />
          {busy ? '保存中…' : '分析条件を保存'}
        </button>
      </div>
    </form>
  );
}

function QuestionTemplatesForm({ templates, onSaved, onDirty }: { templates: QuestionTemplates; onSaved: (t: QuestionTemplates) => void; onDirty?: (dirty: boolean) => void; }) {
  const notice = useNotice();
  const [form, setForm] = useState<QuestionTemplates>(templates);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const [lastBase, setLastBase] = useState(templates);
  if (lastBase !== templates) {
    setLastBase(templates);
    setForm(templates);
  }
  const dirty = QUESTION_TEMPLATE_FIELDS.some(({ key }) => form[key] !== templates[key]);

  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dirty || busy) return;
    setBusy(true);
    try {
      const res = await api.put<{ questionTemplates: QuestionTemplates; message: string }>('/settings/question-templates', { ...form });
      setErrors({});
      notice.success(res.message);
      onSaved(res.questionTemplates);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.errors);
        requestAnimationFrame(() => document.getElementById(`qt-${Object.keys(err.errors)[0]}`)?.focus());
      }
      notice.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} noValidate>
      <h2 className="flex flex-wrap items-center gap-x-2 px-4 py-3 font-semibold sm:px-6">
        <MessageSquareText size={16} className="text-slate-500" aria-hidden="true" />
        質問文の下書き
        <small className="font-normal text-slate-500">
          「{QUESTION_SHEET_TITLE}」に使う文面です。保存済みの質問メモは変わりません。
        </small>
      </h2>
      <div className="space-y-4 border-t border-slate-200 px-4 py-4 sm:px-6">
        <details className="rounded-md bg-slate-50 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-blue-800">取引の情報を質問文に入れる方法</summary>
          <p className="mt-2 text-slate-600">次の記号を文中に入れると、下書きの作成時に取引の内容に置き換わります。</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {QUESTION_PLACEHOLDERS.map((token) => <code key={token} className="rounded border border-slate-200 bg-white px-2 py-1">{token}</code>)}
          </div>
        </details>
        <div className="grid gap-4 lg:grid-cols-2">
          {QUESTION_TEMPLATE_FIELDS.map(({ key, label, help }) => {
            const isDefault = form[key].trim() === DEFAULT_QUESTION_TEMPLATES[key];
            return (
              <div key={key}>
                <div className="flex items-end justify-between gap-2">
                  <label className="label" htmlFor={`qt-${key}`}>
                    {label}
                  </label>
                  {!isDefault && (
                    <button
                      type="button"
                      className="mb-1 shrink-0 text-xs text-blue-700 underline" disabled={busy}
                      onClick={() => setForm((f) => ({ ...f, [key]: DEFAULT_QUESTION_TEMPLATES[key] }))}
                      title={`既定: ${DEFAULT_QUESTION_TEMPLATES[key]}`}
                    >
                      既定の文に戻す
                    </button>
                  )}
                </div>
                <textarea
                  id={`qt-${key}`}
                  className={`input min-h-16 w-full text-sm ${errors[key] ? 'border-red-400' : ''}`}
                  disabled={busy}
                  value={form[key]}
                  maxLength={QUESTION_TEMPLATE_MAX}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  aria-describedby={`qt-${key}-help`}
                  aria-invalid={errors[key] ? true : undefined}
                />
                <p id={`qt-${key}-help`} className="mt-1 text-xs text-slate-500">
                  {help}
                </p>
                {errors[key] && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {errors[key]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 rounded-b-lg border-t border-slate-200 bg-white px-3 py-3 sm:px-6">
        {dirty && <button type="button" disabled={busy} className="btn btn-secondary btn-sm"
          onClick={() => { setForm(templates); setErrors({}); }}>変更を取り消す</button>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={!dirty || busy}>
          <Save size={16} />
          {busy ? '保存中…' : '質問文の下書きを保存'}
        </button>
      </div>
    </form>
  );
}


export function SettingsPage() {
  const { data, error, loading, setData } = useApiData('settings', () => api.get<Loaded>('/settings'));
  const [params, setParams] = useSearchParams();
  const [analysisDirty, setAnalysisDirty] = useState(false);
  const [patternsDirty, setPatternsDirty] = useState(false);
  const [questionsDirty, setQuestionsDirty] = useState(false);
  const notice = useNotice();
  const sections = [
    ['analysis', '分析条件', SettingsIcon, analysisDirty],
    ['patterns', '分類パターン', Tags, patternsDirty],
    ['questions', '質問文', MessageSquareText, questionsDirty],
  ] as const;
  const active = sections.find(([key]) => key === params.get('section'))?.[0] ?? 'analysis';
  useEffect(() => {
    if (!analysisDirty && !questionsDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [analysisDirty, questionsDirty]);

  const savePatterns = async (changes: PatternChange[]) => {
    const res = await api.post<{ savedCount: number }>('/settings/patterns/bulk', { changes });
    return { savedCount: res.savedCount, totalCount: changes.length, errors: null };
  };

  // 他の欄で入力中の値を消さないよう、パターンだけを更新する。
  const refreshPatterns = async () => {
    try {
      const { patterns } = await api.get<Loaded>('/settings');
      setData((d) => d && { ...d, patterns });
    } catch (err) {
      notice.error(errorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-5 sm:px-4">
      <Breadcrumb items={[{ label: '案件一覧', to: '/' }, { label: '設定' }]} />
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">設定</h1>
        <span className="rounded bg-slate-200 px-2 py-1 text-xs text-slate-700">全案件共通</span>
      </div>
      {error && <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {loading && !data && <p className="py-8 text-center text-slate-500">読み込み中…</p>}
      {data && (
        <>
          <div className="grid grid-cols-[1fr_1.3fr_1fr] gap-1 sm:flex sm:gap-2" role="group" aria-label="設定の種類">
            {sections.map(([key, label, Icon, dirty]) => (
              <button key={key} type="button" aria-label={label} aria-pressed={key === active} aria-controls={`panel-${key}`}
                className={`btn max-sm:flex-col max-sm:gap-0.5 max-sm:px-1 max-sm:text-xs ${key === active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setParams({ section: key }, { replace: true })}>
                <Icon size={16} className="hidden sm:block" aria-hidden="true" />
                {label}
                {dirty && <span className="rounded bg-amber-100 px-1 text-xs text-amber-900">未保存</span>}
              </button>
            ))}
          </div>
          <div id="panel-analysis" hidden={active !== 'analysis'}>
            <AnalysisParamsForm settings={data.settings} onDirty={setAnalysisDirty}
              onSaved={(settings) => setData((d) => d && { ...d, settings })} />
          </div>
          <div id="panel-patterns" hidden={active !== 'patterns'} className="card space-y-3 p-3 sm:p-5">
            <h2 className="font-semibold">自動分類のキーワード</h2>
            <p className="text-sm text-slate-600">特定の案件だけに使うキーワードは、案件の「分類候補」で登録できます。</p>
            <PatternManager globalPatterns={data.patterns} categories={[...STANDARD_CATEGORIES]} save={savePatterns}
              onDirty={setPatternsDirty} onSaved={refreshPatterns} />
          </div>
          <div id="panel-questions" hidden={active !== 'questions'}>
            <QuestionTemplatesForm templates={data.questionTemplates} onDirty={setQuestionsDirty}
              onSaved={(questionTemplates) => setData((d) => d && { ...d, questionTemplates })} />
          </div>
        </>
      )}
    </div>
  );
}
