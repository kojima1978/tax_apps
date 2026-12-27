'use client';

import { useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { MAX_ASSET_VALUE } from '@/src/lib/asset-entry';
import { replaceById } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import { emptyDebt, emptyGift, hasDebtInput, hasGiftInput, INCLUDE_GIFT_OPTIONS, MAX_RELATED_ENTRIES, mergeRelatedEntries, pasteDebtEntries, pasteGiftEntries } from '@/src/lib/related-entry';
import { isGiftInBase } from '@/src/lib/reserve';
import type { Debt, Gift } from '@/src/lib/schema';
import { useCase } from './case-context';
import { NumberField, SelectField, TextField } from './fields';
import { Modal } from './Modal';

type Column<T> = { label: string; width: number; render: (row: T, label: string, set: (patch: Partial<T>) => void, all: T[], registered: boolean) => ReactNode };
type Props<T> = {
  title: string; registered: T[]; create: () => T; hasInput: (row: T) => boolean; amount?: (row: T) => number | null; unit?: string; maxRows?: number; allowCopy?: boolean;
  columns: Column<T>[]; paste: (rows: T[], row: number, column: number, text: string) => { rows?: T[]; error?: string };
  validate?: (rows: T[]) => string | null; commit: (rows: T[]) => Promise<void>; onClose: () => void; extra?: ReactNode;
};

export function BulkRelatedModal<T extends { id: string }>({ title, registered, create, hasInput, amount, unit = '件', maxRows = MAX_RELATED_ENTRIES, allowCopy = true, columns, paste, validate, commit, onClose, extra }: Props<T>) {
  const [ids] = useState(() => new Set(registered.map((row) => row.id)));
  const [rows, setRows] = useState<T[]>(() => registered.length || maxRows === 0 ? registered : [create()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = rows.filter((row) => ids.has(row.id) || hasInput(row)).length;
  const actionWidth = allowCopy ? 100 : 64;
  const set = (id: string, patch: Partial<T>) => { setRows((current) => replaceById(current, id, patch)); setError(''); };
  const add = (source?: T) => {
    if (rows.length >= maxRows) return;
    const next = source ? { ...source, id: newId() } : create();
    setRows((current) => [...current, next]);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-related-id="${next.id}"] td[data-column] input, [data-related-id="${next.id}"] td[data-column] select`)?.focus());
    setError('');
  };
  const applyPaste = (event: ClipboardEvent<HTMLTableSectionElement>) => {
    const text = event.clipboardData.getData('text/plain');
    const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>('td[data-column]');
    if (!cell || !(text.includes('\t') || /[\r\n]/.test(text.trimEnd()))) return;
    event.preventDefault();
    const result = paste(rows, Number(cell.parentElement?.dataset.row), Number(cell.dataset.column), text);
    if (result.rows && result.rows.length > maxRows) { setError('登録できる件数の上限を超えています。'); return; }
    if (result.rows) { setRows(result.rows); setError(''); }
    else setError(result.error ?? '貼り付けた内容を確認してください。');
  };
  const moveFocus = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || (event.target as HTMLElement).tagName === 'SELECT') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('td[data-column] input, td[data-column] select'));
    const index = controls.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    controls[index + (event.shiftKey ? -1 : 1)]?.focus();
  };
  const save = async () => {
    if (busy) return;
    const problem = validate?.(rows);
    if (problem) { setError(problem); return; }
    setBusy(true); await commit(rows); onClose();
  };
  return <Modal title={`${title}をまとめて入力`} width={1220} onClose={onClose} footer={<button type="button" className="btn btn-main" disabled={busy || count === 0} onClick={() => void save()}>{busy ? '保存中…' : 'まとめて保存'}</button>}>
    <div className="bulk-assets-intro"><p>わかる項目から入力できます。Excelの表も貼り付けられます。</p><strong>{count}{unit}{amount ? ` · ${yenText(rows.reduce((sum, row) => sum + (amount(row) ?? 0), 0))}` : ''}</strong></div>
    {extra}
    <fieldset disabled={busy} className="min-w-0">
      <div className="bulk-assets-scroll" role="region" aria-label={`${title}の入力表`} tabIndex={0}>
        <table className="grid-table bulk-assets-table" style={{ minWidth: 74 + actionWidth + columns.reduce((sum, column) => sum + column.width, 0) }}>
          <colgroup><col style={{ width: 74 }} />{columns.map((column) => <col key={column.label} style={{ width: column.width }} />)}<col style={{ width: actionWidth }} /></colgroup>
          <thead><tr><th scope="col">No.</th>{columns.map((column) => <th key={column.label} scope="col">{column.label}</th>)}<th scope="col">操作</th></tr></thead>
          <tbody onPaste={applyPaste} onKeyDown={moveFocus}>{rows.map((row, index) => <tr key={row.id} data-row={index} data-related-id={row.id}>
            <td className="bulk-row-number"><strong>{index + 1}</strong><span className="hint">{ids.has(row.id) ? '登録済' : hasInput(row) ? '新規' : '未入力'}</span></td>
            {columns.map((column, i) => <td key={column.label} data-column={i}>{column.render(row, `${index + 1}行目 ${column.label}`, (patch) => set(row.id, patch), rows, ids.has(row.id))}</td>)}
            <td><div className="flex gap-1">{allowCopy && <button type="button" className="btn btn-small" aria-label={`${index + 1}行目をコピー`} title="行をコピー" disabled={rows.length >= maxRows} onClick={() => add(row)}><Copy size={16} aria-hidden /></button>}{!ids.has(row.id) && <button type="button" className="btn btn-small btn-danger" aria-label={`${index + 1}行目を消す`} onClick={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}><Trash2 size={16} aria-hidden /></button>}</div></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button type="button" className="btn" disabled={rows.length >= maxRows} onClick={() => add()}><Plus size={17} aria-hidden />行を追加</button><span className="hint">登録済みの明細の削除は、一覧から行えます。</span></div>
    </fieldset>
    {error && <p className="error mt-3" role="alert">{error}</p>}
  </Modal>;
}

export function BulkDebtsModal({ onClose }: { onClose: () => void }) {
  const { body, edit, save } = useCase();
  const create = () => emptyDebt(newId());
  const columns: Column<Debt>[] = [
    { label: '名称', width: 235, render: (row, label, set) => <TextField hideLabel label={label} value={row.name} max={100} placeholder="住宅ローン" onChange={(name) => set({ name })} /> },
    { label: '債権者', width: 235, render: (row, label, set) => <TextField hideLabel label={label} value={row.creditor} max={100} onChange={(creditor) => set({ creditor })} /> },
    { label: '残高（円）', width: 158, render: (row, label, set) => <NumberField hideLabel label={label} value={row.balance} unit="" max={MAX_ASSET_VALUE} onChange={(balance) => set({ balance })} /> },
  ];
  return <BulkRelatedModal title="債務" registered={body.debts} create={create} hasInput={hasDebtInput} amount={(row) => row.balance} columns={columns}
    paste={(rows, row, column, text) => pasteDebtEntries(rows, row, column, text, create)}
    commit={async (rows) => { edit((current) => ({ ...current, debts: mergeRelatedEntries(current.debts, rows, hasDebtInput) })); await save(); }} onClose={onClose} />;
}

export function BulkGiftsModal({ onClose }: { onClose: () => void }) {
  const { body, heirs, today, edit, save } = useCase();
  const [settings, setSettings] = useState(false);
  const create = () => emptyGift(newId());
  const options = body.persons.map((person) => ({ value: person.id, label: person.name || '氏名未入力' }));
  const heirIds = new Set(heirs.heirs.map((heir) => heir.personId));
  const columns: Column<Gift>[] = [
    { label: '渡した相手', width: 170, render: (row, label, set) => <SelectField hideLabel label={label} value={row.personId ?? ''} empty="選んでください" options={options} onChange={(personId) => set({ personId: personId || null })} /> },
    { label: '時期', width: 145, render: (row, label, set) => <input type="date" className="input" aria-label={label} max="9999-12-31" value={row.date} onChange={(event) => set({ date: event.target.value })} /> },
    { label: '内容', width: 220, render: (row, label, set) => <TextField hideLabel label={label} value={row.description} max={200} placeholder="住宅の資金" onChange={(description) => set({ description })} /> },
    { label: '金額（円）', width: 158, render: (row, label, set) => <NumberField hideLabel label={label} value={row.amount} unit="" max={MAX_ASSET_VALUE} onChange={(amount) => set({ amount })} /> },
    { label: '特別受益', width: 125, render: (row, label, set) => <div className="flex items-center gap-2"><input type="checkbox" aria-label={label} className="size-5 accent-teal-700" checked={row.specialBenefit} onChange={(event) => set({ specialBenefit: event.target.checked })} /><span className="hint">{isGiftInBase(row, row.personId !== null && heirIds.has(row.personId), today) ? '計算に入る' : '計算に入らない'}</span></div> },
  ];
  if (settings) columns.push({ label: '遺留分の計算', width: 145, render: (row, label, set) => <SelectField hideLabel label={label} value={row.includeInBase} options={[...INCLUDE_GIFT_OPTIONS]} onChange={(includeInBase) => set({ includeInBase })} /> });
  return <BulkRelatedModal title="贈与" registered={body.gifts} create={create} hasInput={hasGiftInput} amount={(row) => row.amount} columns={columns}
    extra={<div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className="hint">特別受益は結婚・養子縁組・生計の資本としての贈与の場合に選びます。</span><button type="button" className="btn btn-small" aria-expanded={settings} onClick={() => setSettings(!settings)}>{settings ? '計算設定を閉じる' : '詳しい計算設定'}</button></div>}
    paste={(rows, row, column, text) => pasteGiftEntries(rows, row, column, text, create, body.persons, settings)}
    commit={async (rows) => { edit((current) => ({ ...current, gifts: mergeRelatedEntries(current.gifts, rows, hasGiftInput) })); await save(); }} onClose={onClose} />;
}
