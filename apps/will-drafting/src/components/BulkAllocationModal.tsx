'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { allocationRows, allocationRowProblem, applyAllocationRows, equalParts, newAllocationPart, partsProblem, rowChanged, type AllocationPartDraft, type AllocationRow } from '@/src/lib/allocation-entry';
import { activeShares, undecidedAssets } from '@/src/lib/allocation';
import { ASSET_CATEGORIES, ASSET_TYPES, assetCategoryOf, assetTitle } from '@/src/lib/asset-types';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import type { Person } from '@/src/lib/schema';
import { useCase } from './case-context';
import { Modal } from './Modal';

export type AllocationFilter = (typeof ASSET_CATEGORIES)[number]['id'] | 'open' | 'all';

function PartEditor({ parts, persons, label, change }: { parts: AllocationPartDraft[]; persons: Person[]; label: string; change: (parts: AllocationPartDraft[]) => void }) {
  return <div className="bulk-allocation-parts">
    {parts.map((part, index) => <div className="bulk-allocation-part" key={index}>
      <select className="input" aria-label={`${label} ${index + 1}人目の受取人`} value={part.personId} disabled={part.amount !== null} onChange={(event) => change(parts.map((entry, i) => i === index ? { ...entry, personId: event.target.value } : entry))}>
        <option value="">受取人を選ぶ</option>{persons.map((person) => <option key={person.id} value={person.id} disabled={parts.some((entry, i) => i !== index && entry.personId === person.id)}>{person.name || '氏名未入力'}{person.relationLabel ? `（${person.relationLabel}）` : ''}</option>)}
      </select>
      {part.amount !== null ? <span className="bulk-fixed-amount" title="金額は個別設定で変更できます">{yenText(part.amount)}</span> : <input type="text" className="input bulk-ratio-input" aria-label={`${label} ${index + 1}人目の割合`} placeholder="1/2" inputMode="text" value={part.ratio} onChange={(event) => change(parts.map((entry, i) => i === index ? { ...entry, ratio: event.target.value } : entry))} />}
      <button type="button" className="btn btn-small" disabled={part.amount !== null} aria-label={`${label} ${index + 1}人目を外す`} onClick={() => { const remaining = parts.filter((_, i) => i !== index); change(remaining.filter((entry) => entry.amount === null).length === 1 ? equalParts(remaining) : remaining); }}><X size={15} aria-hidden /></button>
    </div>)}
    <button type="button" className="btn btn-small" disabled={parts.length >= Math.min(30, persons.length)} onClick={() => change(equalParts([...parts, newAllocationPart()]))}><Plus size={15} aria-hidden />{parts.length ? '追加' : '受取人を選ぶ'}</button>
    {parts.length > 1 && <button type="button" className="btn btn-small" onClick={() => change(equalParts(parts))}>等分</button>}
  </div>;
}

export function BulkAllocationModal({ filter: initialFilter, persons, onClose }: { filter: AllocationFilter; persons: Person[]; onClose: () => void }) {
  const { body, edit, save } = useCase();
  const [rows, setRows] = useState(() => allocationRows(body));
  const [filter, setFilter] = useState<AllocationFilter>(initialFilter);
  const [pending] = useState(() => new Set(undecidedAssets(body).map((asset) => asset.id)));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [common, setCommon] = useState<AllocationPartDraft[]>([newAllocationPart()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);
  const [commonOpen, setCommonOpen] = useState(false);
  const peopleIds = new Set(persons.map((person) => person.id));
  const shown = rows.filter((row) => filter === 'all' || row.assets.some((asset) => filter === 'open' ? pending.has(asset.id) : assetCategoryOf(asset.type).id === filter));
  const changed = rows.filter(rowChanged);
  const label = (row: AllocationRow) => assetTitle(row.assets[0]);
  const setParts = (id: string, parts: AllocationPartDraft[]) => { setRows((current) => current.map((row) => row.id === id ? { ...row, parts } : row)); setError(''); };
  const selectRow = (id: string, checked: boolean) => setSelected((current) => { const next = new Set(current); if (checked) next.add(id); else next.delete(id); return next; });
  const allSelected = shown.length > 0 && shown.every((row) => selected.has(row.id));
  const selectVisible = (checked: boolean) => setSelected((current) => { const next = new Set(current); shown.forEach((row) => checked ? next.add(row.id) : next.delete(row.id)); return next; });
  const applyCommon = () => {
    const problem = partsProblem(common, peopleIds);
    if (problem || common.length === 0) { setError(problem ?? '共通の受取人を指定してください。'); return; }
    const replacements = rows.map((row) => selected.has(row.id) ? { ...row, parts: common.map((part) => ({ ...part })) } : row);
    const blocked = replacements.find((row) => selected.has(row.id) && allocationRowProblem(row, peopleIds));
    if (blocked) { setError(`${label(blocked)}：${allocationRowProblem(blocked, peopleIds)}`); return; }
    setRows(replacements); setCommonOpen(false); setError('');
  };
  const submit = async () => {
    const invalid = changed.find((row) => allocationRowProblem(row, peopleIds));
    if (invalid) { setError(`${label(invalid)}：${allocationRowProblem(invalid, peopleIds)}`); return; }
    setBusy(true);
    if (!applied) {
      edit((current) => applyAllocationRows(current, rows, newId));
      setApplied(true);
    }
    if (await save()) onClose();
    else { setBusy(false); setError("保存できませんでした。画面の保存状態を確認してください。"); }
  };
  return <Modal title="財産の分け方をまとめて入力" width={1280} onClose={onClose} footer={<button type="button" className="btn btn-main" disabled={busy || changed.length === 0} onClick={() => void submit()}>{busy ? '保存中…' : 'まとめて保存'}</button>}>
    <div className="bulk-type-switch" role="group" aria-label="財産の科目">
      {[{ id: 'all' as const, label: 'すべて' }, ...ASSET_CATEGORIES, { id: 'open' as const, label: '未決定' }].map((category) => <button type="button" key={category.id} className="btn" aria-pressed={filter === category.id} disabled={busy || applied} onClick={() => setFilter(category.id)}>{category.label}</button>)}
    </div>
    <div className="bulk-assets-intro"><p>受取人と割合を入力します。割合は1/2・50%の形式で入力できます。</p><strong>{shown.length}件 · 変更 {changed.length}件</strong></div>
    <fieldset disabled={busy || applied} className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-2"><span className="hint">選択 {selected.size}件</span><button type="button" className="btn" disabled={selected.size === 0} aria-expanded={commonOpen} onClick={() => setCommonOpen(!commonOpen)}>選んだ財産に同じ分け方を設定</button>{selected.size > 0 && <button type="button" className="btn btn-small" onClick={() => { setSelected(new Set()); setCommonOpen(false); }}>選択解除</button>}</div>
      {commonOpen && <div className="mb-3 rounded-md border bg-slate-50 p-3"><p className="hint mb-2">選んだ{selected.size}件に適用する受取人・割合</p><PartEditor parts={common} persons={persons} label="共通設定" change={setCommon} /><button type="button" className="btn btn-main mt-2" onClick={applyCommon}>選んだ財産に反映</button></div>}
      <div className="bulk-assets-scroll" role="region" aria-label="財産の分け方の入力表" tabIndex={0}>
        <table className="grid-table bulk-assets-table bulk-allocation-table"><colgroup><col style={{ width: 70 }} /><col style={{ width: 260 }} /><col style={{ width: 130 }} /><col /><col style={{ width: 112 }} /></colgroup>
          <thead><tr><th scope="col"><label className="flex items-center gap-1"><input type="checkbox" className="size-4 accent-teal-700" aria-label="表示中の財産をすべて選択" checked={allSelected} onChange={(event) => selectVisible(event.target.checked)} />選択</label></th><th>財産</th><th>評価額</th><th>受取人・割合</th><th>設定</th></tr></thead>
          <tbody>{shown.map((row) => {
            const problem = allocationRowProblem(row, peopleIds), modified = rowChanged(row);
            return <tr key={row.id} className={selected.has(row.id) ? 'bulk-allocation-selected' : undefined}>
              <td><input type="checkbox" className="size-5 accent-teal-700" aria-label={`${label(row)}を選択`} checked={selected.has(row.id)} onChange={(event) => selectRow(row.id, event.target.checked)} /></td>
              <td><span className="hint">{row.assets.length > 1 ? `同じ定め ${row.assets.length}件` : ASSET_TYPES[row.assets[0].type].label}</span><strong className="block">{row.assets.map(assetTitle).join('、')}</strong></td>
              <td className="num">{row.assets.some((asset) => asset.value === null) ? '未評価あり' : yenText(row.assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0))}</td>
              <td><PartEditor parts={row.parts} persons={persons} label={label(row)} change={(parts) => setParts(row.id, parts)} />{problem && <p className="text-sm text-amber-800 mt-1">{problem}</p>}</td>
              <td><span className="badge">{modified ? '変更あり' : activeShares(row.original).length > 0 ? '設定済' : '未決定'}</span>{row.original?.mode === 'liquidate' && <span className="hint block">売って分ける</span>}{row.parts.some((part) => part.amount !== null) && <span className="hint block">金額指定あり</span>}{row.original && (row.original.obligations.length > 0 || row.original.shares.some((share) => share.fallback.kind !== 'none')) && <span className="hint block">詳細設定あり</span>}</td>
            </tr>;
          })}</tbody>
        </table>
        {shown.length === 0 && <p className="asset-empty">この科目の財産はありません。</p>}
      </div>
    </fieldset>
    <p className="hint mt-3">金額指定・予備の受取人・代償金などは個別の詳細設定から変更できます。表は横にスクロールできます。</p>
    {error && <p className="error mt-3" role="alert">{error}</p>}
  </Modal>;
}
