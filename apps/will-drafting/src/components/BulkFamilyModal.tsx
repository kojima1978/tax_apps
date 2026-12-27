'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { familyType, familyTypeLabel, hasPersonInput, MAX_PERSONS, PARENT_OF, pastePeople, recipientOptions, relativeOptions, setNewPersonType } from '@/src/lib/family-entry';
import { newId } from '@/src/lib/new-id';
import { mergeRelatedEntries } from '@/src/lib/related-entry';
import { emptyPerson, findBrokenReference, type Person } from '@/src/lib/schema';
import { BulkRelatedModal } from './BulkRelatedModal';
import { useCase } from './case-context';
import { SelectField, TextField } from './fields';

type PersonColumn = { label: string; width: number; render: (row: Person, label: string, set: (patch: Partial<Person>) => void, all: Person[], registered: boolean) => ReactNode };

export function BulkFamilyModal({ relatives, onClose }: { relatives: boolean; onClose: () => void }) {
  const { body, edit, save } = useCase();
  const registered = body.persons.filter((person) => (person.kind === 'relative') === relatives);
  const ids = new Set(registered.map((person) => person.id));
  const maxRows = MAX_PERSONS - (body.persons.length - registered.length);
  const notarial = body.method === 'notarial';
  const [showParents, setShowParents] = useState(false);
  useEffect(() => {
    const table = document.querySelector<HTMLElement>('dialog[open] .bulk-assets-scroll');
    if (table) table.scrollLeft = showParents ? table.scrollWidth : 0;
  }, [showParents]);
  const create = () => emptyPerson(newId(), relatives ? 'relative' : 'other', relatives ? 'child' : null);
  const columns: PersonColumn[] = [
    { label: '区分', width: 94, render: (person, label, set, _, registered) => registered ? <span>{familyTypeLabel(person)}</span>
      : <SelectField hideLabel label={label} value={familyType(person)} options={relatives ? relativeOptions : recipientOptions} onChange={(value) => set(setNewPersonType(person, value))} /> },
    { label: '続柄', width: 90, render: (person, label, set) => <TextField hideLabel label={label} value={person.relationLabel} max={40} placeholder={relatives ? '長男' : '友人'} onChange={(relationLabel) => set({ relationLabel })} /> },
    { label: '氏名', width: 145, render: (person, label, set) => <TextField hideLabel name={person.kind !== 'corporation'} label={label} value={person.name} max={100} onChange={(name) => set({ name })} /> },
    { label: 'フリガナ', width: 125, render: (person, label, set) => <TextField hideLabel name={person.kind !== 'corporation'} label={label} value={person.kana} max={100} onChange={(kana) => set({ kana })} /> },
    { label: '生年月日', width: 137, render: (person, label, set) => person.kind === 'corporation' ? '—' : <input type="date" className="input" aria-label={label} max="9999-12-31" value={person.birthDate} onChange={(event) => set({ birthDate: event.target.value })} /> },
    { label: '住所', width: 205, render: (person, label, set) => <TextField hideLabel label={label} value={person.address} max={200} onChange={(address) => set({ address })} /> },
    ...(notarial ? [{ label: '職業', width: 95, render: (person: Person, label: string, set: (patch: Partial<Person>) => void) => person.kind === 'corporation' ? '—' : <TextField hideLabel label={label} value={person.occupation} max={60} onChange={(occupation) => set({ occupation })} /> }] : []),
    { label: '亡くなっている', width: 112, render: (person, label, set) => person.kind === 'corporation' ? '—' : <input type="checkbox" className="size-5 accent-teal-700" aria-label={label} checked={person.deceased} onChange={(event) => set({ deceased: event.target.checked, deathDate: event.target.checked ? person.deathDate : '' })} /> },
  ];
  if (relatives && showParents) columns.push({ label: '親にあたる人', width: 170, render: (person, label, set, all) => {
    const allowed = person.relation ? PARENT_OF[person.relation] : undefined;
    if (!allowed) return '—';
    const parents = all.filter((parent) => parent.id !== person.id && parent.relation && allowed.includes(parent.relation));
    return <SelectField hideLabel label={label} value={person.parentPersonId ?? ''} empty="選んでください" options={parents.map((parent) => ({ value: parent.id, label: `${parent.relationLabel} ${parent.name || '氏名未入力'}`.trim() }))} onChange={(id) => set({ parentPersonId: id || null })} />;
  } });
  return <BulkRelatedModal title={relatives ? '親族' : '親族以外の相手'} registered={registered} create={create} hasInput={hasPersonInput} unit="人" maxRows={maxRows} allowCopy={false} columns={columns}
    extra={relatives ? <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="hint">孫・甥姪などは「親子関係の設定」を開いて親を指定できます。</span><button type="button" className="btn btn-small" aria-expanded={showParents} onClick={() => setShowParents(!showParents)}>{showParents ? '親子関係の設定を閉じる' : '親子関係の設定'}</button></div> : undefined}
    paste={(rows, row, column, clipboard) => pastePeople(rows, row, column, clipboard, create, ids, relatives, notarial, maxRows, showParents)}
    validate={(rows) => {
      const active = rows.filter((person) => ids.has(person.id) || hasPersonInput(person));
      const missing = active.find((person) => person.parentPersonId && !active.some((parent) => parent.id === person.parentPersonId && parent.relation && person.relation && PARENT_OF[person.relation]?.includes(parent.relation)));
      if (missing && registered.find((person) => person.id === missing.id)?.parentPersonId !== missing.parentPersonId) return `${missing.name || '氏名未入力の方'}の親にあたる人を確認してください。`;
      return findBrokenReference({ ...body, persons: mergeRelatedEntries(body.persons, rows, hasPersonInput) });
    }}
    commit={async (rows) => { edit((current) => ({ ...current, persons: mergeRelatedEntries(current.persons, rows, hasPersonInput) })); await save(); }} onClose={onClose} />;
}
