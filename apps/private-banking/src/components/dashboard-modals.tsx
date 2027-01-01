"use client";

import { AlertTriangle, ChevronRight, CircleCheck, LoaderCircle, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { FormEvent, useState } from "react";
import Link from "next/link";
import { DateInput } from "@/components/date-input";
import { CommaNumberInput } from "@/components/form-fields";
import { PRINT_SECTION_GROUPS, PRINT_SECTION_META } from "@/components/print-front-matter";
import { compactYen } from "@/lib/format";
import { currencyOptions, positionCurrencies } from "@/lib/fx-rates";
import { type Portfolio, type PrintSection, type Section, type Snapshot, fiscalYearLabel, printSectionForSection, trendValues } from "@/lib/portfolio-view";
import { defaultAsOfDate } from "@/lib/snapshot-date";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
import { useModalDialog } from "@/components/use-modal-dialog";

/** ダッシュボード全体で使うモーダル群（顧客・年度・印刷・相続税）。 */

export function PrintGuideModal({ section, unavailable, onClose, onPrint }: { section: Section; unavailable: Partial<Record<PrintSection, string>>; onClose: () => void; onPrint: (sections: PrintSection[]) => void }) {
  const { dialogRef, onKeyDown } = useModalDialog<HTMLDivElement>({ onEscape: onClose, initialFocus: 'input[type="checkbox"]' });
  // 並びは目次と同じ（PRINT_SECTION_META）。選べない理由は呼び出し側から受け取る。
  const options = PRINT_SECTION_META.map(({ key, group, title }) => ({ value: key, group, label: title, disabledNote: unavailable[key] }));
  // 開いている画面に対応する様式を既定にする。それが選べないときだけ貸借対照表にする。
  const natural = printSectionForSection(section);
  const defaultSection: PrintSection = natural && !unavailable[natural] ? natural : "balance";
  const [selected, setSelected] = useState<Set<PrintSection>>(() => new Set([defaultSection]));
  const selectable = options.filter((option) => !option.disabledNote).map((option) => option.value);
  const selectedAvailable = selectable.filter((value) => selected.has(value));
  const allSelected = selectedAvailable.length === selectable.length;

  function toggleSection(section: PrintSection) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section); else next.add(section);
      return next;
    });
  }

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal print-guide-modal" role="dialog" aria-modal="true" aria-labelledby="print-guide-title" aria-describedby="print-guide-description">
    <header><div><h2 id="print-guide-title">印刷・PDF出力</h2></div><button type="button" className="icon-button" aria-label="閉じる" onClick={onClose}><X /></button></header>
    <div className="print-guide-body">
      <div className="print-guide-heading">
        <p id="print-guide-description">印刷する資料を選択してください。</p>
        <button type="button" className="text-button compact" onClick={() => setSelected(allSelected ? new Set() : new Set(selectable))}>{allSelected ? "すべて外す" : "すべて選ぶ"}</button>
      </div>
      <div className="print-section-groups">
        {PRINT_SECTION_GROUPS.map((group) => <fieldset key={group} className="print-section-options">
          <legend>{group}</legend>
          {options.filter((option) => option.group === group).map((option) => <label key={option.value} aria-disabled={Boolean(option.disabledNote)}>
            <input type="checkbox" checked={!option.disabledNote && selected.has(option.value)} disabled={Boolean(option.disabledNote)} onChange={() => toggleSection(option.value)} />
            <span>{option.label}{option.disabledNote ? <small>{option.disabledNote}</small> : null}</span>
          </label>)}
        </fieldset>)}
      </div>
      {/* 表紙と目次は選んだ様式だけを載せて必ず付く。PDF はブラウザの印刷画面から作る。 */}
      <p className="print-guide-note">表紙と目次が付きます。PDFにするときは、次の画面の「送信先」で「PDFに保存」を選んでください。</p>
    </div>
    {/* 資料が多くても押せるよう、ボタンは送り（スクロール）の外に置く。 */}
    <footer><p className="print-guide-count" role="status">{selectedAvailable.length}件を選択中</p><button type="button" className="button secondary" onClick={onClose}>キャンセル</button><button type="button" className="button primary" disabled={selectedAvailable.length === 0} onClick={() => onPrint(selectedAvailable)}><Printer />選択して印刷</button></footer>
  </div></div>;
}

export function YearCreationModal({ snapshots, initialSourceId, onClose, onSubmit, onEditExisting, saving }: {
  snapshots: Snapshot[];
  initialSourceId: number;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onEditExisting: (snapshotId: number) => void;
  saving: boolean;
}) {
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy: saving, initialFocus: 'input[name="creationMode"]' });
  const orderedSnapshots = [...snapshots].sort((a, b) => b.fiscalYear - a.fiscalYear || b.id - a.id);
  const initialSource = snapshots.find((snapshot) => snapshot.id === initialSourceId) ?? orderedSnapshots[0];
  const [creationMode, setCreationMode] = useState<"COPY" | "BLANK">("COPY");
  const [sourceId, setSourceId] = useState(initialSource.id);
  const [fiscalYear, setFiscalYear] = useState(String(initialSource.fiscalYear + 1));
  const [asOfDate, setAsOfDate] = useState(defaultAsOfDate(initialSource.fiscalYear + 1));
  const source = snapshots.find((snapshot) => snapshot.id === sourceId) ?? initialSource;
  const targetYear = Number(fiscalYear);
  const validTargetYear = Number.isInteger(targetYear) && targetYear >= 1900 && targetYear <= 2200;
  const existingSnapshot = validTargetYear ? snapshots.find((snapshot) => snapshot.fiscalYear === targetYear) : undefined;
  const latestYear = Math.max(...snapshots.map((snapshot) => snapshot.fiscalYear));

  function changeSource(nextSourceId: number) {
    const nextSource = snapshots.find((snapshot) => snapshot.id === nextSourceId);
    if (!nextSource) return;
    setSourceId(nextSource.id);
    const nextFiscalYear = nextSource.fiscalYear + 1;
    setFiscalYear(String(nextFiscalYear));
    setAsOfDate(defaultAsOfDate(nextFiscalYear));
  }

  function changeFiscalYear(value: string) {
    setFiscalYear(value);
    const year = Number(value);
    if (Number.isInteger(year) && year >= 1900 && year <= 2200) setAsOfDate(defaultAsOfDate(year));
  }

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal year-creation-modal" role="dialog" aria-modal="true" aria-labelledby="year-creation-title" aria-busy={saving}>
    <header><div><h2 id="year-creation-title">年度を追加</h2></div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header>
    <form onSubmit={onSubmit}>
      <p className="form-intro">作成方法と年度を選択してください。同じ年度は1件だけ登録できます。</p>
      <fieldset className="year-creation-method"><legend>作成方法</legend><div className="year-method-options">
        <label><input type="radio" name="creationMode" value="COPY" checked={creationMode === "COPY"} onChange={() => setCreationMode("COPY")} disabled={saving} /><span><strong>前年度からコピー</strong><small>明細と税金を引き継ぐ</small></span></label>
        <label><input type="radio" name="creationMode" value="BLANK" checked={creationMode === "BLANK"} onChange={() => setCreationMode("BLANK")} disabled={saving} /><span><strong>空の年度を作成</strong><small>明細・税金を0から入力</small></span></label>
      </div></fieldset>
      <div className={`form-grid year-creation-grid ${creationMode === "BLANK" ? "blank-mode" : ""}`}>
        {creationMode === "COPY" ? <label>コピー元年度<select name="sourceSnapshotId" value={sourceId} onChange={(event) => changeSource(Number(event.target.value))} disabled={saving}>{orderedSnapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{fiscalYearLabel(snapshot)}{snapshot.isCurrent ? "（現在）" : ""}</option>)}</select></label> : <input type="hidden" name="sourceSnapshotId" value={sourceId} />}
        <label>作成年度<input name="fiscalYear" type="number" min="1900" max="2200" step="1" value={fiscalYear} onChange={(event) => changeFiscalYear(event.target.value)} required disabled={saving} /></label>
        <div className="date-field">
          <label htmlFor="year-as-of-date">B/S基準日</label>
          <DateInput id="year-as-of-date" name="asOfDate" label="B/S基準日" min={validTargetYear ? `${targetYear}-01-01` : undefined} max={validTargetYear ? `${targetYear}-12-31` : undefined} value={asOfDate} onChange={setAsOfDate} describedBy="year-as-of-date-help" required disabled={saving} />
          <small id="year-as-of-date-help" className="field-help">初期値は年度の1月1日です。</small>
        </div>
      </div>
      {validTargetYear && creationMode === "COPY" ? <div className="year-copy-preview" aria-label={`${source.fiscalYear}年度から${targetYear}年度へコピー`}><span>{source.fiscalYear}年度</span><ChevronRight /><strong>{targetYear}年度</strong></div> : null}
      {validTargetYear && creationMode === "BLANK" ? <div className="year-blank-preview" aria-label={`${targetYear}年度を空の状態で作成`}><strong>{targetYear}年度</strong><span>資産・負債・偶発債務 0件／税金 0円</span></div> : null}
      {existingSnapshot ? <div className="year-conflict" role="alert"><AlertTriangle /><div><strong>{targetYear}年度は登録済みです</strong><p>1事業年度1件のため、新規作成や上書きは行いません。登録済み年度を修正してください。</p></div></div> : validTargetYear ? <div className="year-create-note"><CircleCheck /><span>{targetYear > latestYear ? "作成後は、この年度が現在年度になります。" : "過年度として追加します。現在年度は変わりません。"}</span></div> : null}
      <footer>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" onClick={requestClose} disabled={saving}>キャンセル</button>{existingSnapshot ? <button type="button" className="button primary" onClick={() => onEditExisting(existingSnapshot.id)}><Pencil />{targetYear}年度を修正</button> : <button type="submit" className="button primary" disabled={saving || !validTargetYear}>{saving ? <LoaderCircle className="spin" /> : <Plus />}{creationMode === "COPY" ? "コピーして作成" : "空の年度を作成"}</button>}</>}</footer>
    </form>
  </div></div>;
}

export function DeleteSnapshotModal({ snapshot, snapshotCount, onClose, onSubmit, saving }: {
  snapshot: Snapshot;
  snapshotCount: number;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  saving: boolean;
}) {
  const { dialogRef, onKeyDown } = useModalDialog<HTMLDivElement>({ onEscape: () => { if (!saving) onClose(); }, initialFocus: snapshotCount > 1 ? 'input[name="confirmationFiscalYear"]' : 'button' });
  const [confirmation, setConfirmation] = useState("");
  const canDelete = snapshotCount > 1;
  const confirmationMatches = confirmation === String(snapshot.fiscalYear);
  const values = trendValues(snapshot);
  const assetCount = snapshot.positions.filter((position) => position.side === "ASSET").length;
  const liabilityCount = snapshot.positions.filter((position) => position.side === "LIABILITY").length;

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal delete-modal snapshot-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="snapshot-delete-title" aria-describedby="snapshot-delete-description" aria-busy={saving}>
    <header><div><h2 id="snapshot-delete-title">{canDelete ? `${snapshot.fiscalYear}年度を削除しますか？` : "この年度は削除できません"}</h2></div><button className="icon-button" aria-label="閉じる" onClick={onClose} disabled={saving}><X /></button></header>
    <form onSubmit={onSubmit}>
      <div className="snapshot-delete-warning"><AlertTriangle /><div><strong>{canDelete ? "年度内のデータがすべて削除されます" : "少なくとも1年度の登録が必要です"}</strong><p id="snapshot-delete-description">{canDelete ? "資産・負債明細と年度別の税金を一括削除します。この操作は取り消せません。" : "先に別の年度を作成してから、もう一度削除してください。"}</p></div></div>
      <dl className="snapshot-delete-summary"><div><dt>対象年度</dt><dd>{fiscalYearLabel(snapshot)}{snapshot.isCurrent ? "（現在）" : ""}</dd></div><div><dt>登録明細</dt><dd>資産 {assetCount}件・負債等 {liabilityCount}件</dd></div><div><dt>資産合計</dt><dd>{compactYen(values.assets)}</dd></div><div><dt>負債合計</dt><dd>{compactYen(values.liabilities)}</dd></div></dl>
      {canDelete ? <label className="snapshot-delete-confirm">確認のため「{snapshot.fiscalYear}」と入力してください<input name="confirmationFiscalYear" inputMode="numeric" autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value.replace(/[^0-9]/g, ""))} aria-describedby="snapshot-delete-confirm-help" disabled={saving} /><small id="snapshot-delete-confirm-help">入力した年度が一致するまで削除ボタンは有効になりません。</small></label> : null}
      <footer><button type="button" className="button secondary" onClick={onClose} disabled={saving}>{canDelete ? "キャンセル" : "閉じる"}</button>{canDelete ? <button type="submit" className="button danger-button" disabled={saving || !confirmationMatches}>{saving ? <LoaderCircle className="spin" /> : <Trash2 />}年度データを削除</button> : null}</footer>
    </form>
  </div></div>;
}

export function SnapshotSettingsModal({ snapshot, onClose, onSubmit, saving, fxOnly = false, error = "", currencyCodes = positionCurrencies, customerName = "", onReloadCurrencies }: { snapshot: Snapshot; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; saving: boolean; fxOnly?: boolean; error?: string; currencyCodes?: string[]; customerName?: string; onReloadCurrencies?: () => void }) {
  const visibleCurrencies = currencyOptions(currencyCodes).filter((code) => code !== "JPY");
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy: saving, initialFocus: fxOnly ? 'input[name="fxRate.USD"]' : "#snapshot-as-of-date" });
  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal snapshot-tax-modal" role="dialog" aria-modal="true" aria-labelledby="snapshot-settings-title" aria-busy={saving} aria-describedby={customerName ? "snapshot-settings-context" : undefined}>
    <header><div><h2 id="snapshot-settings-title">{fiscalYearLabel(snapshot)}の{fxOnly ? "為替レート設定" : "年度設定"}</h2>{customerName ? <p className="snapshot-settings-context" id="snapshot-settings-context">対象顧客：{customerName} ／ 対象年度：{fiscalYearLabel(snapshot)}</p> : null}</div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header>
    <form onSubmit={onSubmit}>
      <p className="form-intro">{fxOnly ? "対象年度の円換算レートを入力します。保存すると、同じ年度の外貨明細の評価額を再計算します。" : "B/S基準日・税額・円換算レートを修正します。"}</p>
      {error ? <p role="alert" className="asset-detail-hint warning">{error}</p> : null}
      {fxOnly ? <>
        <input type="hidden" name="fxRatesOnly" value="true" />
        <input type="hidden" name="asOfDate" value={snapshot.asOfDate} />
        <input type="hidden" name="estimatedInheritanceTax" value={snapshot.estimatedInheritanceTax} />
        <input type="hidden" name="otherTaxes" value={snapshot.otherTaxes} />
      </> : <div className="form-grid snapshot-settings-grid">
        {/* 年度の追加・顧客の追加の基準日と同じく、和暦でも入れられる欄にする。 */}
        <div className="date-field snapshot-date-field">
          <label htmlFor="snapshot-as-of-date">B/S基準日</label>
          <DateInput id="snapshot-as-of-date" name="asOfDate" label="B/S基準日" min={`${snapshot.fiscalYear}-01-01`} max={`${snapshot.fiscalYear}-12-31`} defaultValue={snapshot.asOfDate} describedBy="snapshot-as-of-date-help" required disabled={saving} />
          <small id="snapshot-as-of-date-help" className="field-help">対象年度内の日付を指定してください。</small>
        </div>
        <label>相続税（円）<CommaNumberInput name="estimatedInheritanceTax" defaultValue={snapshot.estimatedInheritanceTax} maxFractionDigits={0} placeholder="0" /></label>
        <label>その他税金（円）<CommaNumberInput name="otherTaxes" defaultValue={snapshot.otherTaxes} maxFractionDigits={0} placeholder="0" /></label>
      </div>}
      <fieldset className="fx-rate-fieldset"><legend>円換算レート（1通貨あたりの円）</legend>
        <p className="field-help">例：1 USD = 150.25円なら、USDに「150.25」と入力します。使わない通貨は空欄のままで構いません。</p>
        <div className="fx-rate-grid">{visibleCurrencies.map((code) => <label key={code}>{code}<CommaNumberInput name={`fxRate.${code}`} defaultValue={snapshot.fxRates[code] ?? ""} maxFractionDigits={6} placeholder="円／1通貨" positive required={false} /></label>)}</div>
        {Object.entries(snapshot.fxRates).filter(([code]) => !visibleCurrencies.includes(code)).map(([code, rate]) => <input type="hidden" key={code} name={`fxRate.${code}`} value={rate} />)}
      </fieldset>
      <details className="currency-extra-settings"><summary>その他の通貨を使う場合</summary><p><Link href="/settings" target="_blank" rel="noopener noreferrer">共通設定で通貨を追加（別タブ）</Link></p>{onReloadCurrencies ? <button type="button" className="button secondary" onClick={onReloadCurrencies}>追加した通貨を反映</button> : null}</details>
      <footer>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" onClick={requestClose} disabled={saving}>{fxOnly ? "戻る" : "キャンセル"}</button><button type="submit" className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" /> : <Pencil />}{saving ? "保存中…" : fxOnly ? "保存して戻る" : "保存して閉じる"}</button></>}</footer>
    </form>
  </div></div>;
}

/** 税金あり貸借対照表で使う金額を手入力する。対象は開いている年度。相続人の構成は親族関係タブが唯一の入力先なのでここでは扱わない。 */
export function ForecastModal({ snapshot, onClose, onSubmit, saving }: { snapshot: Portfolio["snapshots"][number]; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; saving: boolean }) {
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({ onClose, busy: saving, initialFocus: 'input[name="estimatedInheritanceTax"]' });
  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal forecast-modal" role="dialog" aria-modal="true" aria-labelledby="forecast-modal-title" aria-busy={saving}><header><div><h2 id="forecast-modal-title">税金・費用の入力</h2></div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header><form onSubmit={onSubmit}><p className="form-intro">「税金あり」の貸借対照表で差し引く金額です。ここで入力した金額は、次に相続税を計算するまで保持されます。</p><div className="form-grid"><label>想定相続税（円）<CommaNumberInput name="estimatedInheritanceTax" defaultValue={snapshot.estimatedInheritanceTax} maxFractionDigits={0} placeholder="0" /></label><label>その他税金（円）<CommaNumberInput name="otherTaxes" defaultValue={snapshot.otherTaxes} maxFractionDigits={0} placeholder="0" /></label><label>承継関連費用（円）<CommaNumberInput name="successionCosts" defaultValue={snapshot.successionCosts} maxFractionDigits={0} placeholder="0" /></label></div>{snapshot.inheritanceTaxUpdatedAt ? <p className="sync-status">前回の計算：{new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" }).format(new Date(snapshot.inheritanceTaxUpdatedAt))}</p> : null}<footer>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" onClick={requestClose} disabled={saving}>キャンセル</button><button type="submit" className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" /> : <Pencil />}{saving ? "保存中…" : "保存して閉じる"}</button></>}</footer></form></div></div>;
}
