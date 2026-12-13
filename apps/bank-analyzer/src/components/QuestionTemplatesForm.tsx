import { useEffect, useState, type FormEvent } from 'react';
import { MessageSquareText, Save } from 'lucide-react';
import { useNotice } from './Notice';
import { ApiError, api, errorMessage } from '../lib/api';
import { DEFAULT_QUESTION_TEMPLATES, QUESTION_PLACEHOLDERS, QUESTION_SHEET_TITLE, QUESTION_TEMPLATE_FIELDS, QUESTION_TEMPLATE_MAX, type QuestionTemplates } from '../../server/lib/questions';

export function QuestionTemplatesForm({ templates, onSaved, onDirty, endpoint = '/settings/question-templates', base = DEFAULT_QUESTION_TEMPLATES }: { templates: QuestionTemplates; onSaved: (t: QuestionTemplates) => void; onDirty?: (dirty: boolean) => void; endpoint?: string; base?: QuestionTemplates }) {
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
      const res = await api.put<{ questionTemplates: QuestionTemplates; message: string }>(endpoint, { ...form });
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
            const isDefault = form[key].trim() === base[key];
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
                      onClick={() => setForm((f) => ({ ...f, [key]: base[key] }))}
                      title={`既定: ${base[key]}`}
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
