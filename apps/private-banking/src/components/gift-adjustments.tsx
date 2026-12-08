"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { Plus, Pencil, Trash2, X, Undo2 } from "lucide-react";
import { giftAdjustmentsOf, giftAdjustmentsSchema, giftRegimes, type GiftAdjustments, type GiftAsset, type GiftTax } from "@/lib/gift-adjustments";
import type { FamilyMember } from "@/lib/family";
import type { Snapshot } from "@/lib/portfolio-view";
import { yenNumber } from "@/lib/format";
import { CommaNumberInput } from "@/components/form-fields";
import { ScrollRegion } from "@/components/scroll-region";
import { useModalDialog } from "@/components/use-modal-dialog";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
type Save = (value: GiftAdjustments) => Promise<string | null>;
type Props = { snapshot: Snapshot; members: FamilyMember[]; onSave?: Save; detailPage?: boolean; navigation?: ReactNode };
const groupKey = (member: number, year: number, regime: string) => `${member}-${year}-${regime}`;
const yearOf = (asset: GiftAsset) => Number(asset.giftDate.slice(0, 4));
const period = (year: number, basis: number) => year === basis ? `当年（${year}年）` : year < basis ? `${basis - year}年前（${year}年）` : `${year}年`;
type Group = { key: string; member: number; year: number; regime: GiftAsset["regime"]; assets: GiftAsset[]; tax?: GiftTax };
function groupData(data: GiftAdjustments) {
  const groups = new Map<string, Group>();
  for (const asset of data.assets) {
    const year = yearOf(asset); const key = groupKey(asset.familyMemberId, year, asset.regime);
    if (!groups.has(key)) groups.set(key, { key, member: asset.familyMemberId, year, regime: asset.regime, assets: [] });
    groups.get(key)!.assets.push(asset);
  }
  for (const tax of data.taxes) groups.get(groupKey(tax.familyMemberId, tax.year, tax.regime))!.tax = tax;
  return [...groups.values()];
}
export function GiftAdjustmentsSection({ snapshot, members, onSave, detailPage, navigation }: Props) {
  const [editing, setEditing] = useState(false);
  const data = giftAdjustmentsOf(snapshot.giftAdjustments); const groups = groupData(data);
  const names = new Map(members.map((member) => [member.id, member.name]));
  if (!onSave && !data.assets.length && !data.taxes.length) return null;
  return <>
    {detailPage ? <section className="page-heading"><div><h1>資産・負債詳細</h1><p>生前贈与・贈与税を受贈者・贈与年ごとの合計で登録します。</p></div><div className="page-heading-actions"><button className="button primary" onClick={() => setEditing(true)}><Pencil />入力・編集</button></div></section> : null}
    {navigation}
    <section className="panel gift-adjustments-section" aria-label="生前贈与・贈与税">
      <header className="gift-section-heading"><div><h2>生前贈与・贈与税</h2><p>相続税の加算・控除用。貸借対照表の資産・分割対象には含めません。</p></div>{onSave && !detailPage ? <button type="button" className="button secondary gift-edit-action" onClick={() => setEditing(true)}><Pencil />生前贈与・贈与税を登録・編集</button> : null}</header>
      {groups.length ? <ScrollRegion className="gift-table-scroll" label="生前贈与・贈与税の明細"><table className="gift-record-table"><thead><tr><th>受贈者</th><th>贈与時期</th><th>課税方式</th><th className="number">贈与額合計（円）</th><th className="number">加算対象額（円）</th><th className="number">控除対象贈与税額（円）</th></tr></thead><tbody>
        {groups.map((group) => <tr key={group.key}><th scope="row">{names.get(group.member) ?? "受贈者を確認"}</th><td>{period(group.year, snapshot.fiscalYear)}</td><td>{giftRegimes[group.regime]}</td><td className="number">{yenNumber.format(group.assets.reduce((sum, row) => sum + row.giftValueJpy, 0))}</td><td className="number">{yenNumber.format(group.assets.reduce((sum, row) => sum + row.additionJpy, 0))}</td><td className="number">{group.tax ? yenNumber.format(group.tax.taxCreditJpy) : "—"}</td></tr>)}
        </tbody><tfoot><tr><th scope="row" colSpan={3}>小計</th><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.giftValueJpy, 0))}</td><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.additionJpy, 0))}</td><td className="number">{yenNumber.format(data.taxes.reduce((sum, row) => sum + row.taxCreditJpy, 0))}</td></tr></tfoot>
      </table></ScrollRegion> : <p>贈与は未登録です。</p>}
      <p className="position-list-note">人・贈与年・課税方式ごとの合計額です。加算対象額・控除対象贈与税額は確認済みの金額を手入力し、対象期間や金額の自動判定は行いません。保存後は相続税を再計算してください。</p>
    </section>
    {editing && onSave ? <GiftEditor snapshot={snapshot} members={members} data={data} onSave={onSave} onClose={() => setEditing(false)} /> : null}
  </>;
}

type Draft = { id: string; member: number; year: number; regime: GiftAsset["regime"]; taxId: string; credit: string; taxNote: string; assets: GiftAsset[]; assetId: string; value: string; addition: string; removed?: boolean };
const numberOf = (value: string) => value.trim() === "" ? NaN : Number(value.replace(/,/g, ""));
const newGroup = (year: number): Draft => ({ id: crypto.randomUUID(), member: 0, year, regime: "CALENDAR", taxId: crypto.randomUUID(), credit: "", taxNote: "", assets: [], assetId: crypto.randomUUID(), value: "", addition: "" });
function annualAssets(group: Draft): GiftAsset[] {
  const value = numberOf(group.value); const addition = numberOf(group.addition);
  const context = { familyMemberId: group.member, regime: group.regime };
  const date = (asset?: GiftAsset) => asset && yearOf(asset) === group.year ? asset.giftDate : `${group.year}-01-01`;
  if (group.assets.length && group.assets.reduce((sum, asset) => sum + asset.giftValueJpy, 0) === value && group.assets.reduce((sum, asset) => sum + asset.additionJpy, 0) === addition) return group.assets.map((asset) => ({ ...asset, ...context, giftDate: date(asset) }));
  return [{ id: group.assetId, name: group.assets[0]?.name ?? `${group.year}年 贈与合計`, ...context, giftDate: date(group.assets[0]), giftValueJpy: value, additionJpy: addition, note: group.assets[0]?.note ?? "" }];
}
function GiftEditor({ snapshot, members, data, onSave, onClose }: { snapshot: Snapshot; members: FamilyMember[]; data: GiftAdjustments; onSave: Save; onClose: () => void }) {
  const [initial] = useState<Draft[]>(() => groupData(data).map((group) => ({ id: group.key, member: group.member, year: group.year, regime: group.regime, taxId: group.tax?.id ?? crypto.randomUUID(), credit: group.tax ? String(group.tax.taxCreditJpy) : "", taxNote: group.tax?.note ?? "", assets: group.assets, assetId: group.assets[0].id, value: String(group.assets.reduce((sum, row) => sum + row.giftValueJpy, 0)), addition: String(group.assets.reduce((sum, row) => sum + row.additionJpy, 0)) })));
  const [groups, setGroups] = useState(initial);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy, isDirty: () => JSON.stringify(groups) !== JSON.stringify(initial), initialFocus: ".gift-add-group" });
  const change = (id: string, patch: Partial<Draft>) => setGroups((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  function money(label: string, value: string, update: (value: string) => void, required = true) { return <CommaNumberInput ariaLabel={label} name={label} defaultValue="" value={value} onValueChange={update} placeholder={required ? "" : "未登録"} maxFractionDigits={0} required={required} disabled={busy} />; }
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const active = groups.filter((group) => !group.removed);
    const keys = active.map((group) => groupKey(group.member, group.year, group.regime));
    if (new Set(keys).size !== keys.length) { setError("同じ受贈者・贈与年・課税方式の合計額は1行にまとめてください。"); return; }
    const parsed = giftAdjustmentsSchema.safeParse({assets: active.flatMap(annualAssets), taxes: active.filter((group) => group.credit.trim() !== "").map((group) => ({ id: group.taxId, familyMemberId: group.member, year: group.year, regime: group.regime, taxCreditJpy: numberOf(group.credit), note: group.taxNote }))});
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "入力内容を確認してください。"); return; }
    setBusy(true); try { const message = await onSave(parsed.data); if (message) setError(message); else onClose(); } catch { setError("保存できませんでした。入力内容を残したまま再度お試しください。"); } finally { setBusy(false); }
  }
  return <div className="modal-layer" onKeyDown={onKeyDown}><div className="modal gift-editor-modal" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="gift-editor-title" aria-busy={busy}>
    <header><div><h2 id="gift-editor-title">生前贈与・贈与税の入力</h2><p>{snapshot.fiscalYear}年度・人と贈与年ごとの合計</p></div><button type="button" className="icon-button" aria-label="閉じる" disabled={busy} onClick={requestClose}><X /></button></header>
    <form onSubmit={save}><div className="gift-editor-body"><p>1人・1年・課税方式ごとの合計額を1行に入力します。日付・財産別・メモの入力は不要です。加算・控除対象額は確認済みの金額を入力してください。</p>
      {!members.length ? <p role="alert">先に「親族関係」で受贈者を登録してください。</p> : null}
      <ScrollRegion className="gift-entry-scroll" label="生前贈与・贈与税の入力表"><table className="gift-entry-table"><colgroup><col style={{width:'18%'}} /><col style={{width:'19%'}} /><col style={{width:'14%'}} /><col style={{width:'15%'}} /><col style={{width:'15%'}} /><col style={{width:'15%'}} /><col style={{width:'4%'}} /></colgroup><thead><tr><th>受贈者</th><th>贈与時期</th><th>課税方式</th><th>贈与額合計（円）</th><th>加算対象額（円）</th><th>控除対象贈与税額（円）</th><th>操作</th></tr></thead><tbody>
      {groups.map((group, index) => {
        const older = group.regime === "SETTLEMENT" && group.year < snapshot.fiscalYear - 7;
        const years = [...new Set([...(older ? [] : [group.year]), ...Array.from({ length: 8 }, (_, offset) => snapshot.fiscalYear - offset).filter((year) => year >= 1900)])].sort((a, b) => b - a);
        return <tr key={group.id}>{group.removed ? <td colSpan={7} className="gift-removed-row">{index+1}行目を削除します。<button type="button" className="button secondary" disabled={busy} onClick={() => change(group.id,{removed:false})}><Undo2 />元に戻す</button></td> : <>
          <td><select aria-label="受贈者" value={group.member || ""} required disabled={busy} onChange={(event) => change(group.id, { member: Number(event.target.value) })}><option value="">選択してください</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></td>
          <td><select aria-label="贈与時期" value={older ? "older" : group.year} disabled={busy} onChange={(event) => change(group.id, { year: event.target.value === "older" ? snapshot.fiscalYear - 8 : Number(event.target.value) })}>{years.map((year) => <option key={year} value={year}>{period(year, snapshot.fiscalYear)}</option>)}{group.regime === "SETTLEMENT" && snapshot.fiscalYear - 8 >= 1900 ? <option value="older">7年前より前（精算課税）</option> : null}</select>{older ? <input aria-label="贈与年（西暦）" type="number" min={1900} max={snapshot.fiscalYear-8} required disabled={busy} value={group.year} onChange={(event) => change(group.id,{year:Number(event.target.value)})} /> : null}</td>
          <td><select aria-label="課税方式" value={group.regime} disabled={busy} onChange={(event) => {const regime=event.target.value as GiftAsset['regime'];change(group.id,{regime,...(regime==='CALENDAR'?{year:Math.max(group.year,snapshot.fiscalYear-7)}:{})});}}>{Object.entries(giftRegimes).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></td>
          <td>{money("贈与額合計（円）",group.value,(value)=>change(group.id,{value}))}</td><td>{money("加算対象額（円）",group.addition,(addition)=>change(group.id,{addition}))}</td><td>{money("控除対象贈与税額（円）",group.credit,(credit)=>change(group.id,{credit}),false)}</td>
          <td><button type="button" className="icon-button danger" aria-label={`${index+1}行目を削除`} disabled={busy} onClick={()=>change(group.id,{removed:true})}><Trash2 /></button></td>
        </>}</tr>;
      })}
      </tbody></table></ScrollRegion>
      <button type="button" className="button secondary gift-add-group" disabled={busy||!members.length} onClick={()=>setGroups(rows=>[...rows,newGroup(snapshot.fiscalYear)])}><Plus />入力行を追加</button>
      <p className="gift-tax-hint">贈与税額はこの人・年・方式の合計を1回だけ入力します。空欄は未登録、該当なしは0円です。</p>
      {error ? <p role="alert" className="gift-editor-error">{error}</p> : null}
    </div><footer><span>入力 {groups.filter(g=>!g.removed).length}行{groups.some(g=>g.removed)?`・削除予定 ${groups.filter(g=>g.removed).length}行`:''}</span>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" disabled={busy} onClick={requestClose}>キャンセル</button><button type="submit" className="button primary" disabled={busy}>{busy?'保存中…':'保存して閉じる'}</button></>}</footer></form>
  </div></div>;
}