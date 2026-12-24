'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { toWareki } from '@/src/lib/dates';
import { normalizePersonNameSpacing } from '@/src/shared/person-name/personName';

/** 入力欄の共通部品。幅は全角の文字数で決める。 */

const widthOf = (chars: number) => ({ width: `calc(${chars}em + 18px)` });
const Label = ({ id, label, required }: { id: string; label: string; required?: boolean }) =>
  <label htmlFor={id} className="label">{label}{required && <span className="ml-1 text-red-700">必須</span>}</label>;

interface Base { label: string; required?: boolean; hideLabel?: boolean }
interface TextProps extends Base { value: string; onChange: (value: string) => void; chars?: number; max?: number; placeholder?: string; name?: boolean; rows?: number; list?: string[] }

/** name を付けると、欄を離れたときに姓と名の間の空白を揃える（入力中は触らない） */
export function TextField({ label, required, hideLabel, value, onChange, chars = 12, max = 200, placeholder, name, rows, list }: TextProps) {
  const id = useId();
  const common = {
    id, value, placeholder, maxLength: max, className: 'input', style: widthOf(chars), 'aria-label': hideLabel ? label : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className="min-w-0 max-w-full">
      {!hideLabel && <Label id={id} label={label} required={required} />}
      {rows ? <textarea {...common} rows={rows} /> : <input {...common} type="text" autoComplete="off" list={list && `${id}-list`} onBlur={name ? () => {
        const tidy = normalizePersonNameSpacing(value);
        if (tidy !== value) onChange(tidy);
      } : undefined} />}
      {list && <datalist id={`${id}-list`}>{list.map((entry) => <option key={entry} value={entry} />)}</datalist>}
    </div>
  );
}

export function DateField({ label, value, onChange }: Base & { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div>
      <Label id={id} label={label} />
      <div className="flex items-center gap-2">
        <input id={id} type="date" max="9999-12-31" className="input w-[140px]" value={value} onChange={(event) => onChange(event.target.value)} />
        <span className="hint w-[8.5em] whitespace-nowrap">{toWareki(value)}</span>
      </div>
    </div>
  );
}

interface NumberProps extends Base { value: number | null; onChange: (value: number | null) => void; className?: string; digits?: number; unit?: string; min?: number; max?: number }
const digitsOf = (text: string) => text.normalize('NFKC').replace(/\D/g, '');

/** 金額・整数。入力中もカンマで区切る。日本語入力の変換中は、確定するまで触らない */
export function NumberField({ label, hideLabel, value, onChange, className = '', digits = 12, unit = '円', min = 0, max = 999_999_999_999_999 }: NumberProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string, caret: number) => {
    setDraft(null);
    const text = digitsOf(raw);
    const next = text === '' ? null : Math.min(max, Number(text));
    onChange(next !== null && next < min ? null : next);
    // カンマが増減しても、カーソルより右の桁数を保つ
    const right = digitsOf(raw.slice(caret)).length;
    requestAnimationFrame(() => {
      const element = input.current;
      if (!element || document.activeElement !== element) return;
      let position = element.value.length;
      for (let left = right; left > 0 && position > 0; position -= 1) if (/\d/.test(element.value[position - 1])) left -= 1;
      element.setSelectionRange(position, position);
    });
  };
  return (
    <div>
      {!hideLabel && <Label id={id} label={label} />}
      <div className="flex items-center gap-1">
        <input
          ref={input} id={id} type="text" inputMode="numeric" autoComplete="off" className={`input text-right tabular-nums ${className}`} aria-label={hideLabel ? label : undefined}
          style={{ width: `calc(${digits + Math.floor((digits - 1) / 3) + 1}ch + 18px)` }} value={draft ?? value?.toLocaleString('ja-JP') ?? ''}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={(event) => { composing.current = false; commit(event.currentTarget.value, event.currentTarget.selectionStart ?? 0); }}
          onChange={(event) => composing.current ? setDraft(event.target.value) : commit(event.target.value, event.target.selectionStart ?? 0)}
        />
        {unit && <span className="text-slate-600">{unit}</span>}
      </div>
    </div>
  );
}

interface FractionProps { label: string; n: number; d: number; onChange: (value: { n: number; d: number }) => void }
export function FractionField({ label, n, d, onChange }: FractionProps) {
  return (
    <span className="inline-flex items-center gap-1">
      <PartInput label={`${label} 分子`} value={n} min={0} onChange={(value) => onChange({ n: value, d })} />
      <span>/</span>
      <PartInput label={`${label} 分母`} value={d} min={1} onChange={(value) => onChange({ n, d: value })} />
    </span>
  );
}

/** 消して打ち直せるよう、空の間は手元で持ち、欄を離れたら元の数に戻す */
function PartInput({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text" inputMode="numeric" aria-label={label} className="input !h-8 w-[52px] !px-1 text-center tabular-nums" value={draft ?? String(value)}
      onFocus={(event) => event.target.select()} onBlur={() => setDraft(null)}
      onChange={(event) => {
        const text = digitsOf(event.target.value).slice(0, 5);
        setDraft(text);
        if (text !== '' && Number(text) >= min) onChange(Number(text));
      }}
    />
  );
}

export interface Option { value: string; label: string }
export const optionsOf = (labels: Record<string, string>): Option[] => Object.entries(labels).map(([value, label]) => ({ value, label }));

interface SelectProps<T extends string> extends Base { value: T; onChange: (value: T) => void; options: Option[]; empty?: string; className?: string }
export function SelectField<T extends string>({ label, hideLabel, value, onChange, options, empty, className = '' }: SelectProps<T>) {
  const id = useId();
  return (
    <div>
      {!hideLabel && <Label id={id} label={label} />}
      <select id={id} aria-label={hideLabel ? label : undefined} className={`input ${className}`} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
}

export function CheckField({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2">
      <input type="checkbox" className="size-4 accent-teal-700" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Section({ id, title, action, children }: { id?: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="card mb-4">
      <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-2"><h2 className="border-l-4 border-teal-700 pl-2 text-[17px] font-bold leading-6">{title}</h2>{action}</div>
      {children}
    </section>
  );
}
