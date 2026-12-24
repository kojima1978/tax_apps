'use client';

import { addsUpToOne, totalOf } from '@/src/lib/allocation';
import { toggleShare } from '@/src/lib/edit';
import { formatFraction } from '@/src/lib/fraction';
import type { Person, Portion } from '@/src/lib/schema';
import { FractionField } from './fields';

/** 人を選んで割合を入れる欄。割合の合計が1でなければ知らせる */
export function PortionEditor({ label, persons, value, onChange }: { label: string; persons: Person[]; value: Portion[]; onChange: (value: Portion[]) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {persons.map((person) => {
          const portion = value.find((entry) => entry.personId === person.id);
          return (
            <span key={person.id} className={`inline-flex min-h-9 items-center gap-2 rounded-md border px-2 ${portion ? 'border-teal-600 bg-teal-50' : ''}`}>
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className="size-4 accent-teal-700" checked={portion !== undefined} onChange={() => onChange(toggleShare(value, person.id, (personId) => ({ personId, n: 1, d: 1 })))} />{person.name || '氏名未入力'}</label>
              {portion && <FractionField label={`${label} ${person.name}`} n={portion.n} d={portion.d} onChange={(next) => onChange(value.map((entry) => entry.personId === person.id ? { ...entry, ...next } : entry))} />}
            </span>
          );
        })}
      </div>
      <SumWarning portions={value} />
    </div>
  );
}

export function SumWarning({ portions }: { portions: Pick<Portion, 'n' | 'd'>[] }) {
  return portions.length > 0 && !addsUpToOne(portions) ? <p className="mt-1 text-sm text-amber-800">割合の合計が {formatFraction(totalOf(portions))} です。1にしてください。</p> : null;
}
