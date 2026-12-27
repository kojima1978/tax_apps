'use client';

import { replaceById, updateDisposition } from '@/src/lib/edit';
import { newId } from '@/src/lib/new-id';
import type { Disposition, Obligation, Person } from '@/src/lib/schema';
import { useCase } from './case-context';
import { NumberField, SelectField, TextField } from './fields';

/** 渡す条件（代償金・負担）。「③ 分け方」と相談シートが同じものを使う */
export function ObligationEditor({ item, persons, labels = { compensation: '＋代償金', burden: '＋負担' }, stacked = false }: { item: Disposition; persons: Person[]; labels?: Record<Obligation['kind'], string>; /** 1行に1つずつ並べる */ stacked?: boolean }) {
  const { body, edit, remove } = useCase();
  const change = (next: (current: Obligation[]) => Obligation[]) => (current: typeof body) =>
    updateDisposition(current, item.id, { obligations: next(current.dispositions.find((other) => other.id === item.id)?.obligations ?? []) });
  const set = (id: string, patch: Partial<Obligation>) => edit(change((current) => replaceById(current, id, patch)));
  const nameOf = (id: string) => body.persons.find((person) => person.id === id)?.name || '氏名未入力';
  const payers = item.shares.map((share) => ({ value: share.personId, label: nameOf(share.personId) }));
  const addOne = (kind: Obligation['kind']) => edit(change((current) => [...current, { id: newId(), kind, payerId: item.shares[0]?.personId ?? null, payeeId: null, amount: null, months: null, content: '' }]));
  return (
    <>
      {item.obligations.map((entry) => (
        <div key={entry.id} className="mb-2 flex flex-wrap items-end gap-3 rounded border bg-white p-2">
          <span className="pb-2 font-medium">{entry.kind === 'compensation' ? '代償金' : '負担'}</span>
          <SelectField label={entry.kind === 'compensation' ? '払う人' : 'お願いする人'} value={entry.payerId ?? ''} empty="選んでください" options={payers} onChange={(id) => set(entry.id, { payerId: id || null, payeeId: id === entry.payeeId ? null : entry.payeeId })} />
          {entry.kind === 'compensation' ? <>
            <SelectField label="受け取る人" value={entry.payeeId ?? ''} empty="選んでください" options={persons.filter((person) => person.id !== entry.payerId).map((person) => ({ value: person.id, label: person.name || '氏名未入力' }))} onChange={(id) => set(entry.id, { payeeId: id || null })} />
            <NumberField label="金額" value={entry.amount} onChange={(amount) => set(entry.id, { amount })} />
            <NumberField label="期限（相続開始から）" digits={3} unit="か月以内" min={1} max={600} value={entry.months} onChange={(months) => set(entry.id, { months })} />
          </> : <TextField label="してもらうこと" value={entry.content} onChange={(content) => set(entry.id, { content })} chars={32} max={500} rows={2} />}
          <button type="button" className="btn btn-danger" onClick={() => remove(entry.kind === 'compensation' ? '代償金' : '負担', change((current) => current.filter((other) => other.id !== entry.id)))}>消す</button>
        </div>
      ))}
      <div className={stacked ? 'grid gap-1.5' : 'flex flex-wrap gap-2'}>
        {(['compensation', 'burden'] as const).map((kind) => <button key={kind} type="button" className={stacked ? 'btn !justify-start !border-dashed !font-normal' : 'btn btn-small'} onClick={() => addOne(kind)}>{labels[kind]}</button>)}
      </div>
    </>
  );
}
