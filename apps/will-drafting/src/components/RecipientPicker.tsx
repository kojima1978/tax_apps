'use client';

import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { Disposition, Person, Share } from '@/src/lib/schema';

export function RecipientPicker({ persons, item, title, onToggle, disabled, valueLabel, initialOpen = false }: {
  persons: Person[];
  item: Disposition | undefined;
  title: string;
  onToggle: (id: string) => void;
  disabled?: boolean;
  initialOpen?: boolean;
  valueLabel: (item: Disposition, share: Share) => string;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [query, setQuery] = useState('');
  const compact = persons.length > 6;
  const selected = persons.filter((person) => item?.shares.some((share) => share.personId === person.id));
  const remaining = persons.filter((person) => !selected.includes(person));
  const button = (person: Person) => {
    const share = item?.shares.find((entry) => entry.personId === person.id);
    return <button key={person.id} type="button" disabled={disabled} aria-pressed={share !== undefined} aria-label={`${title}を${person.name || '氏名未入力'}に渡す`} className="recipient-button" onClick={() => { onToggle(person.id); if (compact) { setOpen(false); setQuery(''); } }}>
      <span className="recipient-check">{share && <Check size={15} aria-hidden />}</span>
      <span className="min-w-0 flex-1"><span className="recipient-name">{person.name || '氏名未入力'}</span>{person.relationLabel && <span className="hint block">{person.relationLabel}</span>}</span>
      {item && share && <strong className="text-green-800">{valueLabel(item, share)}</strong>}
    </button>;
  };
  return <div role="group" aria-label={`${title}を渡す相手`}>
    <div className="recipient-grid">{(compact ? selected : persons).map(button)}</div>
    {compact && remaining.length > 0 && <>
      <button type="button" disabled={disabled} className="btn mt-2" aria-expanded={open} onClick={() => { setOpen(!open); setQuery(''); }}>
        {open ? '相手の選択を閉じる' : selected.length ? 'ほかの人を選ぶ' : '渡す相手を選ぶ'}{!open && `（${remaining.length}人）`}<ChevronDown size={16} aria-hidden />
      </button>
      {open && <div className="mt-2 rounded-md border bg-slate-50 p-3">
        <input className="mb-2 w-full rounded border bg-white p-2" aria-label="氏名・続柄で検索" placeholder="氏名・続柄で検索" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="recipient-grid">{remaining.filter((person) => `${person.name} ${person.relationLabel}`.includes(query.trim())).map(button)}</div>
        {!remaining.some((person) => `${person.name} ${person.relationLabel}`.includes(query.trim())) && <p className="hint">該当する人がいません。</p>}
      </div>}
    </>}
  </div>;
}
