"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Plus, Pencil, Trash2, X, Undo2, Copy, GripVertical, Table2 } from "lucide-react";
import { giftAdjustmentsOf, giftAdjustmentsSchema, giftAssetSchema, giftTaxSchema, giftRegimes, type GiftAdjustments, type GiftAsset, type GiftTax } from "@/lib/gift-adjustments";
import type { FamilyMember } from "@/lib/family";
import { sectionLabels, type Snapshot } from "@/lib/portfolio-view";
import { yenNumber } from "@/lib/format";
import { DETAIL_PRINT_WIDTHS } from "@/lib/position-detail-pages";
import { CommaNumberInput } from "@/components/form-fields";
import { ScrollRegion } from "@/components/scroll-region";
import { useModalDialog } from "@/components/use-modal-dialog";
import { moveSelectedRows } from "@/lib/position-order";
import { AllRowsSelector, type MoveDirection, RowSelector, RowToolbar, useRowSelection } from "@/components/row-selection";
import { reorderBulkRows, useBulkRowReorder } from "@/components/use-bulk-row-reorder";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
type Save = (value: GiftAdjustments) => Promise<string | null>;
type Props = { snapshot: Snapshot; members: FamilyMember[]; onSave?: Save; detailPage?: boolean; printDetail?: boolean; navigation?: ReactNode };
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

function GiftPrintTable({ data, members, standalone = false }: { data: GiftAdjustments; members: FamilyMember[]; standalone?: boolean }) {
  const memberOrder = new Map(members.map((member, index) => [member.id, index]));
  const names = new Map(members.map((member) => [member.id, member.name]));
  const groups = groupData(data).sort((a, b) => b.year - a.year || (memberOrder.get(a.member) ?? 999) - (memberOrder.get(b.member) ?? 999) || a.regime.localeCompare(b.regime));
  return <section className="gift-print-table position-detail-print-section" aria-hidden={standalone ? undefined : true}>
    <header><h3>生前贈与・贈与税</h3><span>{groups.length}件</span></header>
    <table className="position-detail-print-table">
      <caption className="sr-only">生前贈与・贈与税の明細</caption>
      <colgroup>{[DETAIL_PRINT_WIDTHS.number,undefined,undefined,undefined,undefined,DETAIL_PRINT_WIDTHS.amount,DETAIL_PRINT_WIDTHS.basis].map((width,index)=><col key={index} style={{width}} />)}</colgroup>
      <thead><tr><th scope="col" className="number">No.</th><th scope="col">贈与年</th><th scope="col">受贈者</th><th scope="col">課税方式</th><th scope="col" className="number">贈与額合計（円）</th><th scope="col" className="number">加算対象額（円）</th><th scope="col" className="number">控除対象贈与税額（登録額・円）</th></tr></thead>
      <tbody>{groups.map((group,index) => <tr key={group.key}><td className="number">{index+1}</td><td>{group.year}年</td><td>{names.get(group.member) ?? "受贈者を確認"}</td><td>{giftRegimes[group.regime]}</td><td className="number">{yenNumber.format(group.assets.reduce((sum,row)=>sum+row.giftValueJpy,0))}</td><td className="number">{yenNumber.format(group.assets.reduce((sum,row)=>sum+row.additionJpy,0))}</td><td className="number">{group.tax ? yenNumber.format(group.tax.taxCreditJpy) : "—"}</td></tr>)}</tbody>
      <tfoot className="position-detail-subtotal"><tr><th scope="row">小計</th><td /><td /><td /><td className="number">{yenNumber.format(data.assets.reduce((sum,row)=>sum+row.giftValueJpy,0))}</td><td className="number">{yenNumber.format(data.assets.reduce((sum,row)=>sum+row.additionJpy,0))}</td><td className="number">{yenNumber.format(data.taxes.reduce((sum,row)=>sum+row.taxCreditJpy,0))}</td></tr></tfoot>
    </table>
  </section>;
}
export function GiftAdjustmentsSection({ snapshot, members, onSave, detailPage, printDetail, navigation }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const data = giftAdjustmentsOf(snapshot.giftAdjustments); const groups = groupData(data);
  const names = new Map(members.map((member) => [member.id, member.name]));
  const selection = useRowSelection(groups.map((group) => group.key), moveRows);
  const groupLabel = (group: Group) => `${names.get(group.member) ?? "受贈者を確認"} ${period(group.year, snapshot.fiscalYear)}`;
  async function saveRows(rows: Group[]) {
    if (!onSave || saving) return;
    setSaving(true); setError("");
    try {
      const message = await onSave({assets: rows.flatMap(row => row.assets), taxes: rows.flatMap(row => row.tax ? [row.tax] : [])});
      if (message) { setError(message); selection.forgetMove(); } else setDeleting(null);
    } catch { setError("保存できませんでした。もう一度お試しください。"); selection.forgetMove(); }
    finally { setSaving(false); }
  }
  function movedRows(keys: string[], direction: MoveDirection) {
    return moveSelectedRows(groups, (group) => keys.includes(group.key), direction);
  }
  function moveRows(keys: string[], direction: MoveDirection) {
    const rows = movedRows(keys, direction);
    if (saving || !rows) return false;
    void saveRows(rows);
    return true;
  }
  const editable = Boolean(onSave && detailPage);
  const selectedGroup = groups[selection.index];
  if (!onSave && !data.assets.length && !data.taxes.length) return null;
  if (printDetail) return <GiftPrintTable data={data} members={members} standalone />;
  return <>
    {detailPage ? <section className="page-heading"><div><h1>{sectionLabels.positions}</h1><p>生前贈与・贈与税を受贈者・贈与年ごとの合計で登録します。</p></div><div className="page-heading-actions"><button className="button primary" disabled={saving} onClick={() => setEditing("new")}><Plus />生前贈与・贈与税を追加</button><button className="button secondary" disabled={saving} onClick={() => setEditing("all")}><Table2 />まとめて入力</button></div></section> : null}
    {navigation}
    <section className="panel gift-adjustments-section" aria-label="生前贈与・贈与税">
      <header className="gift-section-heading"><div><h2>生前贈与・贈与税</h2><p>相続税の加算・控除用。「税金あり」の貸借対照表に加算対象額を反映します。分割対象には含めません。</p></div>{onSave && !detailPage ? <button type="button" className="button secondary gift-edit-action" onClick={() => setEditing("all")}><Pencil />生前贈与・贈与税を登録・編集</button> : null}</header>
      {editable && groups.length ? <RowToolbar selection={selection} label={selectedGroup ? groupLabel(selectedGroup) : ""} canMove={(direction) => movedRows(selection.keys, direction) !== null} moveDisabled={saving || deleting !== null} busy={saving || deleting !== null} onEdit={() => setEditing(selection.keys[0])} onDelete={() => setDeleting(selection.keys)} /> : null}
      {groups.length ? <><ScrollRegion className="gift-table-scroll gift-screen-table" label="生前贈与・贈与税の明細"><table className={`gift-record-table${editable ? " is-editable" : ""}`}><thead><tr>{editable ? <th className="gift-number-column"><AllRowsSelector selection={selection} /></th> : null}<th>受贈者</th><th>贈与時期</th><th>課税方式</th><th className="number">贈与額合計（円）</th><th className="number">加算対象額（円）</th><th className="number">控除対象贈与税額（円）</th>{editable ? <th className="gift-edit-column">修正</th> : null}</tr></thead><tbody {...selection.bodyProps}>
        {groups.map((group, index) => <tr key={group.key} {...(editable ? selection.rowProps(group.key) : {})}>{editable ? <td><RowSelector selection={selection} rowKey={group.key} number={index + 1} label={groupLabel(group)} /></td> : null}<th scope="row">{names.get(group.member) ?? "受贈者を確認"}</th><td>{period(group.year, snapshot.fiscalYear)}</td><td>{giftRegimes[group.regime]}</td><td className="number">{yenNumber.format(group.assets.reduce((sum, row) => sum + row.giftValueJpy, 0))}</td><td className="number">{yenNumber.format(group.assets.reduce((sum, row) => sum + row.additionJpy, 0))}</td><td className="number">{group.tax ? yenNumber.format(group.tax.taxCreditJpy) : "—"}</td>{editable ? <td><div className="category-row-actions"><button className="icon-button" aria-label={`${index+1}行目を修正`} disabled={saving} onClick={() => setEditing(group.key)}><Pencil /></button></div></td> : null}</tr>)}
        </tbody><tfoot><tr><th scope="row" colSpan={editable ? 4 : 3}>小計</th><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.giftValueJpy, 0))}</td><td className="number">{yenNumber.format(data.assets.reduce((sum, row) => sum + row.additionJpy, 0))}</td><td className="number">{yenNumber.format(data.taxes.reduce((sum, row) => sum + row.taxCreditJpy, 0))}</td>{editable ? <td /> : null}</tr></tfoot>
      </table></ScrollRegion><GiftPrintTable data={data} members={members} /></> : <p>贈与は未登録です。</p>}
      {deleting ? <div role="alert" className="gift-delete-confirm"><p>{deleting.length > 1 ? `選んだ${deleting.length}件` : `「${groups.filter((group) => group.key === deleting[0]).map(groupLabel).join()}」`}の贈与額と贈与税額を削除しますか？</p><button className="button secondary" disabled={saving} onClick={() => setDeleting(null)}>キャンセル</button><button className="button danger-button" disabled={saving} onClick={() => void saveRows(groups.filter(row => !deleting.includes(row.key)))}>削除する</button></div> : null}
      {error ? <p role="alert">{error}</p> : null}
    </section>
    {editing && onSave ? <GiftEditor mode={editing} snapshot={snapshot} members={members} data={data} onSave={onSave} onClose={() => setEditing(null)} /> : null}
  </>;
}

type Draft = { id: string; member: number; year: number; regime: GiftAsset["regime"]; taxId: string; credit: string; taxNote: string; assets: GiftAsset[]; assetId: string; value: string; addition: string; removed?: boolean };
const isActiveDraft = (draft: Draft) => !draft.removed;
const numberOf = (value: string) => value.trim() === "" ? NaN : Number(value.replace(/,/g, ""));
const newGroup = (year: number): Draft => ({ id: crypto.randomUUID(), member: 0, year, regime: "CALENDAR", taxId: crypto.randomUUID(), credit: "", taxNote: "", assets: [], assetId: crypto.randomUUID(), value: "", addition: "" });
function annualAssets(group: Draft): GiftAsset[] {
  const value = numberOf(group.value); const addition = numberOf(group.addition);
  const context = { familyMemberId: group.member, regime: group.regime };
  const date = (asset?: GiftAsset) => asset && yearOf(asset) === group.year ? asset.giftDate : `${group.year}-01-01`;
  if (group.assets.length && group.assets.reduce((sum, asset) => sum + asset.giftValueJpy, 0) === value && group.assets.reduce((sum, asset) => sum + asset.additionJpy, 0) === addition) return group.assets.map((asset) => ({ ...asset, ...context, giftDate: date(asset) }));
  return [{ id: group.assetId, name: group.assets[0]?.name ?? `${group.year}年 贈与合計`, ...context, giftDate: date(group.assets[0]), giftValueJpy: value, additionJpy: addition, note: group.assets[0]?.note ?? "" }];
}
function GiftEditor({ mode, snapshot, members, data, onSave, onClose }: { mode: string; snapshot: Snapshot; members: FamilyMember[]; data: GiftAdjustments; onSave: Save; onClose: () => void }) {
  const [initial] = useState<Draft[]>(() => groupData(data).map((group) => ({ id: group.key, member: group.member, year: group.year, regime: group.regime, taxId: group.tax?.id ?? crypto.randomUUID(), credit: group.tax ? String(group.tax.taxCreditJpy) : "", taxNote: group.tax?.note ?? "", assets: group.assets, assetId: group.assets[0].id, value: String(group.assets.reduce((sum, row) => sum + row.giftValueJpy, 0)), addition: String(group.assets.reduce((sum, row) => sum + row.additionJpy, 0)) })));
  const [added] = useState(() => newGroup(snapshot.fiscalYear));
  const [groups, setGroups] = useState(() => mode === "new" ? [...initial, added] : initial);
  const selectedId = mode === "new" ? added.id : mode;
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [movedId, setMovedId] = useState<string | null>(null);
  const rowReorder = useBulkRowReorder(groups.filter(isActiveDraft).map((group) => group.id), busy, (id, target) => {
    const change = reorderBulkRows(groups, isActiveDraft, id, target);
    if (!change) return;
    setGroups(change.next);
    setMovedId(id);
    setNotice(`${change.from}行目を${change.to}行目に移動しました`);
  });
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy, isDirty: () => JSON.stringify(groups) !== JSON.stringify(initial), initialFocus: mode === "all" ? ".gift-add-group" : "select" });
  useEffect(() => {
    if (!movedId) return;
    const personCell = dialogRef.current?.querySelector(".is-moved-row .gift-entry-person");
    const nextControl = personCell?.querySelector<HTMLElement>(".bulk-row-move button:enabled") ?? personCell?.querySelector("select");
    nextControl?.focus({ preventScroll: true });
  }, [dialogRef, movedId, notice]);
  const change = (id: string, patch: Partial<Draft>) => setGroups((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  function markForDeletion(group: Draft) {
    if (!window.confirm("この行を削除しますか？ 保存すると削除が確定します。")) return;
    if (group.id === movedId) {
      setMovedId(null);
      setNotice("");
    }
    change(group.id, { removed: true });
  }
  function copy(group: Draft, index: number) {
    const duplicate = { ...newGroup(group.year), member: group.member, regime: group.regime, value: group.value, addition: group.addition, credit: group.credit };
    setGroups((rows) => [...rows.slice(0, index + 1), duplicate, ...rows.slice(index + 1)]);
    setMovedId(null);
    setNotice("行をコピーしました。同じ受贈者・贈与年・課税方式の行は合算して保存します。");
  }
  function money(label: string, value: string, update: (value: string) => void, required = true) { return <CommaNumberInput ariaLabel={label} name={label} defaultValue="" value={value} onValueChange={update} placeholder={required ? "" : "未登録"} maxFractionDigits={0} required={required} disabled={busy} />; }
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const active = groups.filter((group) => !group.removed);
    // 合算で負数や不正値が隠れないよう、各行の金額を先に検証する。
    for (const group of active) {
      const assets = annualAssets(group).map((asset) => giftAssetSchema.safeParse(asset));
      const invalid = assets.find((result) => !result.success);
      if (invalid && !invalid.success) { setError(invalid.error.issues[0]?.message ?? "入力内容を確認してください。"); return; }
      if (group.credit.trim() !== "") {
        const tax = giftTaxSchema.safeParse({ id: group.taxId, familyMemberId: group.member, year: group.year, regime: group.regime, taxCreditJpy: numberOf(group.credit), note: group.taxNote });
        if (!tax.success) { setError(tax.error.issues[0]?.message ?? "贈与税額を確認してください。"); return; }
      }
    }
    const byYear = new Map<string, Draft[]>();
    for (const group of active) {
      const key = groupKey(group.member, group.year, group.regime);
      byYear.set(key, [...(byYear.get(key) ?? []), group]);
    }
    const merged = [...byYear.values()].map((rows): Draft => {
      if (rows.length === 1) return rows[0];
      const base = rows.find((row) => row.assets.length > 0) ?? rows[0];
      const credits = rows.filter((row) => row.credit.trim() !== "");
      return { ...base, assets: rows.flatMap((row) => row.assets), value: String(rows.reduce((sum, row) => sum + numberOf(row.value), 0)), addition: String(rows.reduce((sum, row) => sum + numberOf(row.addition), 0)), credit: credits.length ? String(credits.reduce((sum, row) => sum + numberOf(row.credit), 0)) : "" };
    });
    const parsed = giftAdjustmentsSchema.safeParse({assets: merged.flatMap(annualAssets), taxes: merged.filter((group) => group.credit.trim() !== "").map((group) => ({ id: group.taxId, familyMemberId: group.member, year: group.year, regime: group.regime, taxCreditJpy: numberOf(group.credit), note: group.taxNote }))});
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "入力内容を確認してください。"); return; }
    setBusy(true); try { const message = await onSave(parsed.data); if (message) setError(message); else onClose(); } catch { setError("保存できませんでした。入力内容を残したまま再度お試しください。"); } finally { setBusy(false); }
  }
  return <div className="modal-layer" onKeyDown={onKeyDown}><div className="modal gift-editor-modal" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="gift-editor-title" aria-busy={busy}>
    <header><div><h2 id="gift-editor-title">{mode === "all" ? "生前贈与・贈与税をまとめて入力" : "生前贈与・贈与税の入力"}</h2><p>{snapshot.fiscalYear}年度・人と贈与年ごとの合計</p></div><button type="button" className="icon-button" aria-label="閉じる" disabled={busy} onClick={requestClose}><X /></button></header>
    <form onSubmit={save}><div className="gift-editor-body" data-bulk-reorder-scroll><p>1人・1年・課税方式ごとの合計額を1行に入力します。日付・財産別・メモの入力は不要です。加算・控除対象額は確認済みの金額を入力してください。</p>
      {mode === "all" ? <span className="sr-only" id="gift-reorder-instructions">持ち手をドラッグします。キーボードではスペースでつかみ、上下キーで移動先を選び、スペースで置きます。</span> : null}
      {!members.length ? <p role="alert">先に「親族関係」で受贈者を登録してください。</p> : null}
      <ScrollRegion className="gift-entry-scroll" label="生前贈与・贈与税の入力表"><table className="gift-entry-table"><colgroup>
        <col style={{ width: mode === "all" ? 234 : 176 }} /><col style={{ width: 180 }} /><col style={{ width: 140 }} />
        <col style={{ width: 136 }} /><col style={{ width: 136 }} /><col style={{ width: 172 }} />
        {mode === "all" ? <col className="gift-entry-operation" /> : null}
      </colgroup><thead><tr><th>受贈者</th><th>贈与時期</th><th>課税方式</th><th>贈与額合計（円）</th><th>加算対象額（円）</th><th>控除対象贈与税額（円）</th>{mode === "all" ? <th>操作</th> : null}</tr></thead><tbody>
      {groups.map((group, index) => {
        if (mode !== "all" && group.id !== selectedId) return null;
        const older = group.regime === "SETTLEMENT" && group.year < snapshot.fiscalYear - 7;
        const years = [...new Set([...(older ? [] : [group.year]), ...Array.from({ length: 8 }, (_, offset) => snapshot.fiscalYear - offset).filter((year) => year >= 1900)])].sort((a, b) => b - a);
        return <tr key={group.id} data-bulk-sort-id={group.removed ? undefined : group.id} className={`${group.id === movedId ? "is-moved-row" : ""}${rowReorder.rowClasses(group.id, true, true)}`}>{group.removed ? <td colSpan={7} className="gift-removed-row">{index+1}行目を削除します。<button type="button" className="button secondary" disabled={busy} onClick={() => change(group.id,{removed:false})}><Undo2 />元に戻す</button></td> : <>
          <td><div className="gift-entry-person">
            {mode === "all" ? <div className="bulk-row-move">
              <span>{index + 1}</span>
              <button type="button" {...rowReorder.handleProps(group.id)} aria-label={`${index + 1}行目の並び替え`} title="ドラッグで並び替え" aria-describedby="gift-reorder-instructions"><GripVertical /></button>
            </div> : null}
            <select aria-label="受贈者" value={group.member || ""} required disabled={busy} onChange={(event) => change(group.id, { member: Number(event.target.value) })}><option value="">選択してください</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>
          </div></td>
          <td><select aria-label="贈与時期" value={older ? "older" : group.year} disabled={busy} onChange={(event) => change(group.id, { year: event.target.value === "older" ? snapshot.fiscalYear - 8 : Number(event.target.value) })}>{years.map((year) => <option key={year} value={year}>{period(year, snapshot.fiscalYear)}</option>)}{group.regime === "SETTLEMENT" && snapshot.fiscalYear - 8 >= 1900 ? <option value="older">7年前より前（精算課税）</option> : null}</select>{older ? <input aria-label="贈与年（西暦）" type="number" min={1900} max={snapshot.fiscalYear-8} required disabled={busy} value={group.year} onChange={(event) => change(group.id,{year:Number(event.target.value)})} /> : null}</td>
          <td><select aria-label="課税方式" value={group.regime} disabled={busy} onChange={(event) => {const regime=event.target.value as GiftAsset['regime'];change(group.id,{regime,...(regime==='CALENDAR'?{year:Math.max(group.year,snapshot.fiscalYear-7)}:{})});}}>{Object.entries(giftRegimes).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></td>
          <td>{money("贈与額合計（円）",group.value,(value)=>change(group.id,{value}))}</td><td>{money("加算対象額（円）",group.addition,(addition)=>change(group.id,{addition}))}</td><td>{money("控除対象贈与税額（円）",group.credit,(credit)=>change(group.id,{credit}),false)}</td>
          {mode === "all" ? <td><div className="gift-entry-actions">
            <button type="button" className="icon-button" aria-label={`${index+1}行目をコピー`} disabled={busy} onClick={()=>copy(group,index)}><Copy /></button>
            <button type="button" className="icon-button danger" aria-label={`${index+1}行目を削除`} disabled={busy} onClick={() => markForDeletion(group)}><Trash2 /></button>
          </div></td> : null}
        </>}</tr>;
      })}
      </tbody></table></ScrollRegion>
      {mode === "all" ? <button type="button" className="button secondary gift-add-group" disabled={busy||!members.length} onClick={()=>setGroups(rows=>[...rows,newGroup(snapshot.fiscalYear)])}><Plus />入力行を追加</button> : null}
      {notice ? <p className="gift-tax-hint" role="status">{notice}</p> : null}
      <p className="gift-tax-hint">同じ受贈者・贈与年・課税方式の行は、贈与額・加算対象額・控除対象贈与税額をそれぞれ合算して1行に保存します。税額の空欄は未登録、該当なしは0円です。</p>
      {error ? <p role="alert" className="gift-editor-error">{error}</p> : null}
    </div><footer><span>入力 {groups.filter(g=>!g.removed && (mode === "all" || g.id === selectedId)).length}行{groups.some(g=>g.removed)?`・削除予定 ${groups.filter(g=>g.removed).length}行`:''}</span>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" disabled={busy} onClick={requestClose}>キャンセル</button><button type="submit" className="button primary" disabled={busy}>{busy ? "保存中…" : mode === "all" ? "確定して閉じる" : "保存して閉じる"}</button></>}</footer></form>
  </div></div>;
}
