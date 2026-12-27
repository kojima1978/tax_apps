'use client';

import { useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { ASSET_TYPES, detailText, missingFields, type AssetField } from '@/src/lib/asset-types';
import { basicAssetFields, emptyAsset, hasAssetInput, MAX_ASSETS, MAX_ASSET_VALUE, mergeAssetEntries, pasteAssetEntries } from '@/src/lib/asset-entry';
import { replaceById } from '@/src/lib/edit';
import { yenText } from '@/src/lib/format';
import { newId } from '@/src/lib/new-id';
import type { Asset, AssetType } from '@/src/lib/schema';
import { useCase } from './case-context';
import { NumberField, TextField } from './fields';
import { Modal } from './Modal';

const rowNumberWidth = 74;
const amountWidth = 158;
const actionsWidth = 100;
const fieldWidth = (field: AssetField) => field.type === 'check' ? 80 : field.type === 'date' ? 145 : Math.max(105, Math.min(245, (field.chars ?? 12) * 10 + 35));

export function BulkAssetsModal({ types, title, onClose }: { types: readonly AssetType[]; title: string; onClose: () => void }) {
  const { body, edit, save } = useCase();
  const [type, setType] = useState<AssetType>(() => types.find((candidate) => body.assets.some((asset) => asset.type === candidate)) ?? types[0]);
  const [existingIds] = useState(() => new Set(body.assets.map((asset) => asset.id)));
  const [drafts, setDrafts] = useState<Asset[]>(() => {
    const registered = body.assets.filter((asset) => types.includes(asset.type));
    return registered.some((asset) => asset.type === type) ? registered : [...registered, emptyAsset(newId(), type)];
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = drafts.filter((asset) => asset.type === type);
  const fields = basicAssetFields(type);
  const tableWidth = rowNumberWidth + amountWidth + actionsWidth + fields.reduce((sum, field) => sum + fieldWidth(field), 0);
  const occupied = body.assets.length + drafts.filter((asset) => !body.assets.some((entry) => entry.id === asset.id) && hasAssetInput(asset)).length;
  const count = drafts.filter((asset) => existingIds.has(asset.id) || hasAssetInput(asset)).length;
  const set = (asset: Asset, patch: Partial<Asset>) => {
    setDrafts((current) => replaceById(current, asset.id, patch));
    setError('');
  };
  const selectType = (next: AssetType) => {
    setType(next);
    if (!drafts.some((asset) => asset.type === next)) setDrafts((current) => [...current, emptyAsset(newId(), next)]);
    setError('');
  };
  const add = (source?: Asset) => {
    if (occupied >= MAX_ASSETS || drafts.length - drafts.filter((asset) => existingIds.has(asset.id)).length >= MAX_ASSETS - existingIds.size) {
      setError('登録できる財産は300件までです。空の新規行を消してから追加してください。');
      return;
    }
    const next = source ? { ...source, details: { ...source.details }, id: newId() } : emptyAsset(newId(), type);
    setDrafts((current) => [...current, next]);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-bulk-id="${next.id}"] td[data-column] input, [data-bulk-id="${next.id}"] td[data-column] textarea`)?.focus());
    setError('');
  };
  const applyPaste = (event: ClipboardEvent<HTMLTableSectionElement>) => {
    const clipboard = event.clipboardData.getData('text/plain');
    const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>('td[data-column]');
    const row = cell?.parentElement;
    const isMultiCell = clipboard.includes('\t') || ((event.target as HTMLElement).tagName !== 'TEXTAREA' && /[\r\n]/.test(clipboard.trimEnd()));
    if (!cell || !row || !isMultiCell) return;
    event.preventDefault();
    const maxRows = MAX_ASSETS - body.assets.filter((asset) => asset.type !== type).length
      - drafts.filter((asset) => asset.type !== type && !existingIds.has(asset.id) && hasAssetInput(asset)).length;
    const result = pasteAssetEntries(rows, Number(row.dataset.row), Number(cell.dataset.column), clipboard, type, newId, maxRows);
    if (result.rows === undefined) setError(result.error);
    else {
      setDrafts((current) => [...current.filter((asset) => asset.type !== type), ...result.rows]);
      setError('');
    }
  };
  const moveFocus = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || (event.target as HTMLElement).tagName === 'TEXTAREA') return;
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('td[data-column] input, td[data-column] textarea'));
    const index = entries.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    entries[index + (event.shiftKey ? -1 : 1)]?.focus();
  };
  const submit = async () => {
    if (busy || occupied > MAX_ASSETS) return;
    setBusy(true);
    setError('');
    edit((current) => mergeAssetEntries(current, drafts));
    await save();
    onClose();
  };
  return (
    <Modal title={`${title}をまとめて入力`} width={1220} onClose={onClose} footer={<button type="button" className="btn btn-main" disabled={busy || count === 0 || occupied > MAX_ASSETS} onClick={() => void submit()}>{busy ? '保存中…' : 'まとめて保存'}</button>}>
      {types.length > 1 && <div className="bulk-type-switch" role="group" aria-label="財産の種類">
        {types.map((candidate) => <button type="button" key={candidate} className="btn" aria-pressed={type === candidate} disabled={busy} onClick={() => selectType(candidate)}>{ASSET_TYPES[candidate].label} <span className="hint">{drafts.filter((asset) => asset.type === candidate && (existingIds.has(asset.id) || hasAssetInput(asset))).length}件</span></button>)}
      </div>}
      <div className="bulk-assets-intro">
        <p>わかる項目から入力できます。Excelの表をコピーして貼り付けることもできます。</p>
        <strong>{rows.filter((asset) => existingIds.has(asset.id) || hasAssetInput(asset)).length}件 · {yenText(rows.reduce((sum, asset) => sum + (asset.value ?? 0), 0))}</strong>
      </div>
      <fieldset disabled={busy} className="min-w-0">
      <div className="bulk-assets-scroll" role="region" aria-label={`${ASSET_TYPES[type].label}の入力表`} tabIndex={0}>
        <table className="grid-table bulk-assets-table" style={{ minWidth: tableWidth }}>
          <colgroup><col style={{ width: rowNumberWidth }} />{fields.map((field) => <col key={field.key} style={{ width: fieldWidth(field) }} />)}<col style={{ width: amountWidth }} /><col style={{ width: actionsWidth }} /></colgroup>
          <thead><tr><th scope="col">No.</th>{fields.map((field) => <th key={field.key} scope="col">{field.label}</th>)}<th scope="col">評価額（円）</th><th scope="col">操作</th></tr></thead>
          <tbody onPaste={applyPaste} onKeyDown={moveFocus}>{rows.map((asset, index) => {
            const registered = existingIds.has(asset.id);
            const missing = missingFields(asset).length;
            return <tr key={asset.id} data-row={index} data-bulk-id={asset.id}>
              <td className="bulk-row-number"><strong>{index + 1}</strong><span className="hint">{registered ? '登録済' : hasAssetInput(asset) ? '新規' : '未入力'}</span>{hasAssetInput(asset) && missing > 0 && <span className="badge badge-warn">確認 {missing}</span>}</td>
              {fields.map((field, column) => <td key={field.key} data-column={column}>
                {field.type === 'check' ? <input type="checkbox" className="size-5 accent-teal-700" disabled={busy} aria-label={`${index + 1}行目 ${field.label}`} checked={asset.details[field.key] === true} onChange={(event) => set(asset, { details: { ...asset.details, [field.key]: event.target.checked } })} />
                  : field.type === 'date' ? <input type="date" className="input" disabled={busy} aria-label={`${index + 1}行目 ${field.label}`} value={detailText(asset, field.key)} onChange={(event) => set(asset, { details: { ...asset.details, [field.key]: event.target.value } })} />
                  : <TextField hideLabel label={`${index + 1}行目 ${field.label}`} value={typeof asset.details[field.key] === 'string' ? asset.details[field.key] as string : ''} chars={Math.min(field.chars ?? 12, 20)} rows={field.type === 'multiline' ? 2 : undefined} max={1000} placeholder={field.placeholder ?? field.choices?.[0]} onChange={(value) => set(asset, { details: { ...asset.details, [field.key]: value } })} />}
              </td>)}
              <td data-column={fields.length}><NumberField hideLabel label={`${index + 1}行目 評価額`} value={asset.value} unit="" max={MAX_ASSET_VALUE} onChange={(value) => set(asset, { value })} /></td>
              <td><div className="flex gap-1"><button type="button" className="btn btn-small" aria-label={`${index + 1}行目をコピー`} title="行をコピー" disabled={busy} onClick={() => add(asset)}><Copy size={16} aria-hidden /></button>{!registered && <button type="button" className="btn btn-small btn-danger" aria-label={`${index + 1}行目を消す`} disabled={busy} onClick={() => setDrafts((current) => current.filter((entry) => entry.id !== asset.id))}><Trash2 size={16} aria-hidden /></button>}</div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button type="button" className="btn" disabled={busy || occupied >= MAX_ASSETS} onClick={() => add()}><Plus size={17} aria-hidden />行を追加</button><span className="hint">登録済みの財産の削除や詳しい設定は、一覧から行えます。</span></div>
      {error && <p className="error mt-3" role="alert">{error}</p>}
    </Modal>
  );
}
