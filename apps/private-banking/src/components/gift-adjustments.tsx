"use client";

import { useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2, X } from "lucide-react";
import { giftAdjustmentsOf, giftAdjustmentsSchema, giftRegimes, type GiftAdjustments, type GiftAsset, type GiftTax } from "@/lib/gift-adjustments";
import type { FamilyMember } from "@/lib/family";
import type { Snapshot } from "@/lib/portfolio-view";
import { yenNumber } from "@/lib/format";
import { CommaNumberInput } from "@/components/form-fields";
import { ScrollRegion } from "@/components/scroll-region";
import { useModalDialog } from "@/components/use-modal-dialog";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";

type Save = (value: GiftAdjustments) => Promise<string | null>;
type Props = { snapshot: Snapshot; members: FamilyMember[]; onSave?: Save };
export function GiftAdjustmentsSection({ snapshot, members, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const data = giftAdjustmentsOf(snapshot.giftAdjustments);
  const names = new Map(members.map((member) => [member.id, member.name]));
  if (!onSave && !data.assets.length && !data.taxes.length) return null;
  return <section className="panel gift-adjustments-section" aria-label="生前贈与・贈与税">
    <header className="gift-section-heading"><div><h2>生前贈与・贈与税</h2><p>相続税の加算・控除用。貸借対照表の資産・分割対象には含めません。</p></div>{onSave ? <button type="button" className="button secondary gift-edit-action" onClick={() => setEditing(true)}><Pencil />生前贈与・贈与税を登録・編集</button> : null}</header>
    {data.assets.length ? <><h3>贈与財産の明細</h3><ScrollRegion className="gift-table-scroll" label="贈与財産の明細"><table className="gift-record-table"><thead><tr><th>贈与財産</th><th>贈与日</th><th>受贈者</th><th>課税方式</th><th className="number">贈与額（円）</th><th className="number">加算対象額（円）</th><th>メモ</th></tr></thead><tbody>{data.assets.map((row) => <tr key={row.id}><th scope="row">{row.name}</th><td data-label="贈与日">{row.giftDate}</td><td data-label="受贈者">{names.get(row.familyMemberId) ?? "受贈者を確認"}</td><td data-label="課税方式">{giftRegimes[row.regime]}</td><td data-label="贈与額（円）" className="number">{yenNumber.format(row.giftValueJpy)}</td><td data-label="加算対象額（円）" className="number">{yenNumber.format(row.additionJpy)}</td><td data-label="メモ">{row.note}</td></tr>)}</tbody><tfoot><tr><th scope="row" colSpan={4}>小計</th><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.giftValueJpy, 0))}</td><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.additionJpy, 0))}</td><td /></tr></tfoot></table></ScrollRegion></> : <p>贈与財産は未登録です。</p>}
    {data.taxes.length ? <><h3>受贈者・贈与年ごとの贈与税額</h3><ScrollRegion className="gift-table-scroll" label="受贈者・贈与年ごとの贈与税額"><table className="gift-record-table"><thead><tr><th>受贈者</th><th>贈与年</th><th>課税方式</th><th className="number">控除対象贈与税額（円）</th><th>メモ</th></tr></thead><tbody>{data.taxes.map((row) => <tr key={row.id}><th scope="row">{names.get(row.familyMemberId) ?? "受贈者を確認"}</th><td data-label="贈与年">{row.year}年</td><td data-label="課税方式">{giftRegimes[row.regime]}</td><td data-label="控除対象贈与税額（円）" className="number">{yenNumber.format(row.taxCreditJpy)}</td><td data-label="メモ">{row.note}</td></tr>)}</tbody></table></ScrollRegion></> : null}
    {(data.assets.length > 0 || data.taxes.length > 0) ? <p className="position-list-note">加算対象額・控除対象贈与税額は確認済みの金額を手入力しています。対象期間や加算・控除対象額の自動判定は行いません。贈与税の実際の控除額・精算課税の還付額は「相続税の概算」で確認できます。</p> : null}
    {editing && onSave ? <GiftEditor snapshot={snapshot} members={members} onSave={onSave} onClose={() => setEditing(false)} /> : null}
  </section>;
}

type AssetDraft = Omit<GiftAsset, "giftValueJpy" | "additionJpy"> & { giftValueJpy: string; additionJpy: string };
type TaxDraft = Omit<GiftTax, "taxCreditJpy"> & { taxCreditJpy: string };
const numberOf = (value: string) => value.trim() === "" ? NaN : Number(value.replace(/,/g, ""));
function GiftEditor({ snapshot, members, onSave, onClose }: Props & { onSave: Save; onClose: () => void }) {
  const [initial] = useState(() => {
    const data = giftAdjustmentsOf(snapshot.giftAdjustments);
    return { assets: data.assets.map((row) => ({ ...row, giftValueJpy: String(row.giftValueJpy), additionJpy: String(row.additionJpy) })), taxes: data.taxes.map((row) => ({ ...row, taxCreditJpy: String(row.taxCreditJpy) })) };
  });
  const [assets, setAssets] = useState<AssetDraft[]>(initial.assets);
  const [taxes, setTaxes] = useState<TaxDraft[]>(initial.taxes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy, isDirty: () => JSON.stringify({ assets, taxes }) !== JSON.stringify(initial), initialFocus: ".gift-add-asset" });
  const asset = (id: string, patch: Partial<AssetDraft>) => setAssets((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  const tax = (id: string, patch: Partial<TaxDraft>) => setTaxes((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  function recipient(label: string, value: number, change: (id: number) => void) {
    return <label>{label}<select value={value || ""} required onChange={(event) => change(Number(event.target.value))}><option value="">選択してください</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>;
  }
  function method(label: string, value: GiftAsset["regime"], change: (regime: GiftAsset["regime"]) => void) {
    return <label>{label}<select value={value} onChange={(event) => change(event.target.value as GiftAsset["regime"])}>{Object.entries(giftRegimes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
  }
  function money(label: string, value: string, change: (value: string) => void) {
    return <label>{label}<CommaNumberInput name={label} defaultValue="" value={value} onValueChange={change} placeholder="" maxFractionDigits={0} required /></label>;
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const parsed = giftAdjustmentsSchema.safeParse({ assets: assets.map((row) => ({ ...row, giftValueJpy: numberOf(row.giftValueJpy), additionJpy: numberOf(row.additionJpy) })), taxes: taxes.map((row) => ({ ...row, taxCreditJpy: numberOf(row.taxCreditJpy) })) });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "入力内容を確認してください。"); return; }
    setBusy(true);
    try { const message = await onSave(parsed.data); if (message) setError(message); else onClose(); }
    catch { setError("保存できませんでした。入力内容を残したまま再度お試しください。"); }
    finally { setBusy(false); }
  }
  return <div className="modal-layer" onKeyDown={onKeyDown}><div className="modal gift-editor-modal" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="gift-editor-title">
    <header><div><h2 id="gift-editor-title">生前贈与・贈与税を登録・編集</h2><p>{snapshot.fiscalYear}年度・相続税の加算／控除用</p></div><button type="button" className="icon-button" aria-label="閉じる" disabled={busy} onClick={requestClose}><X /></button></header>
    <form onSubmit={save}><div className="gift-editor-body"><p>確認済みの加算対象額・控除対象贈与税額を円単位で入力します。贈与財産は現在のB/S・分割対象へ加算されません。保存後は相続税の再計算が必要です。</p>
      {!members.length ? <p role="alert">先に「親族関係」で受贈者を登録してください。</p> : null}
      <h3>1. 贈与財産の明細</h3>
      {assets.map((row, index) => <fieldset className="gift-editor-record" key={row.id} disabled={busy}><legend>贈与財産 {index + 1}</legend><div className="form-grid gift-editor-grid"><label>贈与財産名<input aria-label={`贈与財産${index + 1} 財産名`} value={row.name} maxLength={100} required onChange={(event) => asset(row.id, { name: event.target.value })} /></label><label>贈与日<input type="date" value={row.giftDate} required onChange={(event) => asset(row.id, { giftDate: event.target.value })} /></label>{recipient("受贈者", row.familyMemberId, (familyMemberId) => asset(row.id, { familyMemberId }))}{method("課税方式", row.regime, (regime) => asset(row.id, { regime }))}{money("贈与額（円）", row.giftValueJpy, (giftValueJpy) => asset(row.id, { giftValueJpy }))}{money("相続税への加算対象額（円）", row.additionJpy, (additionJpy) => asset(row.id, { additionJpy }))}<label className="full">メモ<input value={row.note} maxLength={500} onChange={(event) => asset(row.id, { note: event.target.value })} /></label></div><button type="button" className="button ghost danger" aria-label={`贈与財産${index + 1}を削除`} onClick={() => setAssets((rows) => rows.filter((item) => item.id !== row.id))}><Trash2 />この贈与財産を削除</button></fieldset>)}
      <button type="button" className="button secondary gift-add-asset" disabled={busy || !members.length} onClick={() => setAssets((rows) => [...rows, { id: crypto.randomUUID(), name: "", giftDate: snapshot.asOfDate.slice(0, 10), familyMemberId: 0, regime: "CALENDAR", giftValueJpy: "", additionJpy: "", note: "" }])}><Plus />贈与財産を追加</button>
      <h3>2. 受贈者・贈与年ごとの贈与税額</h3><p>同じ受贈者・贈与年・課税方式の税額は1件にまとめます。同じ税額を複数の贈与財産に重ねて登録しません。</p>
      {taxes.map((row, index) => <fieldset className="gift-editor-record" key={row.id} disabled={busy}><legend>贈与税額 {index + 1}</legend><div className="form-grid gift-editor-grid">{recipient("受贈者", row.familyMemberId, (familyMemberId) => tax(row.id, { familyMemberId }))}<label>贈与年<input type="number" min={1900} max={2200} required value={row.year} onChange={(event) => tax(row.id, { year: Number(event.target.value) })} /></label>{method("課税方式", row.regime, (regime) => tax(row.id, { regime }))}{money("控除対象贈与税額（円）", row.taxCreditJpy, (taxCreditJpy) => tax(row.id, { taxCreditJpy }))}<label className="full">メモ<input value={row.note} maxLength={500} onChange={(event) => tax(row.id, { note: event.target.value })} /></label></div><button type="button" className="button ghost danger" aria-label={`贈与税額${index + 1}を削除`} onClick={() => setTaxes((rows) => rows.filter((item) => item.id !== row.id))}><Trash2 />この贈与税額を削除</button></fieldset>)}
      <button type="button" className="button secondary" disabled={busy || !assets.length} onClick={() => setTaxes((rows) => [...rows, { id: crypto.randomUUID(), familyMemberId: assets[0]?.familyMemberId ?? 0, year: Number(assets[0]?.giftDate.slice(0, 4)) || snapshot.fiscalYear, regime: assets[0]?.regime ?? "CALENDAR", taxCreditJpy: "", note: "" }])}><Plus />贈与税額を追加</button>
      {error ? <p role="alert" className="gift-editor-error">{error}</p> : null}
    </div><footer>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" disabled={busy} onClick={requestClose}>キャンセル</button><button type="submit" className="button primary" disabled={busy}>{busy ? "保存中…" : "生前贈与・贈与税を保存"}</button></>}</footer></form>
  </div></div>;
}
