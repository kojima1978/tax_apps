"use client";


import { AlertTriangle, Copy, Eraser, Info, LoaderCircle, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { BuildingTypeField, CommaNumberInput, LandCategoryField, OwnershipFractionInput } from "@/components/form-fields";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
import { useModalDialog } from "@/components/use-modal-dialog";
import { PropertyLocationFields } from "@/components/property-location-fields";
import { BenefitRecipientSelect } from "@/components/benefit-recipient-select";
import { isBenefitLegalHeir, type BenefitMember } from "@/lib/benefit-recipients";
import { personSelectOptions } from "@/lib/family";
import { contractAmountText, currencyOptions, fxRateFor, positionCurrencies, type FxRates } from "@/lib/fx-rates";
import { decimalToFraction, yen } from "@/lib/format";
import { assetDetailLabel, assetDetailTypeOptions } from "@/lib/position-display";
import {
  type AssetDetails,
  type AssetGroupLabel,
  type BenefitAllocation,
  type Position,
  type PositionSection,
  type ValuationFormula,
  assetCategoryGroups,
  assetGroupOf,
  categoryLabels,
  foreignCurrencyCategories,
  fractionTotal,
  splitBenefit,
  valuationFromFormula,
  liabilityCategories,
  otherLiabilityCategories,
  positionSection,
  propertyTypeOf,
  manualAssetValuationMethods,
  realEstateCategories,
  smallLotTypeOptions,
  unitRateBaseLabel,
  unitRateCategories,
} from "@/lib/portfolio-view";

/** 中分類に属する科目。科目セレクトの選択肢と、中分類を切り替えたときの既定科目に使う。 */
const groupCategories = (label: AssetGroupLabel): readonly string[] => assetCategoryGroups.find((group) => group.label === label)!.categories;
/** 科目を選び直したときの既定の算式。ここに無い科目は金額を直接入力する。 */
const defaultFormulaByCategory: Record<string, ValuationFormula> = {
  SECURITIES: "STOCK", PRIVATE_SHARES: "STOCK", COLLECTIBLES: "UNIT_RATE",
  ...Object.fromEntries(realEstateCategories.map((category) => [category, "LAND_ROADSIDE" as const])),
};
/** その他負債の「相手先」欄の見出し。借入金は「金融機関・債権者」のまま。 */
const otherLiabilityInstitutionLabels: Record<string, string> = {
  LEASE_OBLIGATION: "リース会社",
  ACCOUNTS_PAYABLE: "支払先",
  FUNERAL_EXPENSES: "支払先",
  DEPOSITS_RECEIVED: "預り先（賃借人など）",
};
/**
 * 科目のすぐ下に置く「種類」欄。詳細がこの1項目しかない科目は fieldset を畳んで
 * ここへ出し、どの科目でも同じ位置で選べるようにする。
 */
const categoryTypeFields: Record<string, { label: string; name: string; fallback: string; options: Record<string, string>; read: (details: AssetDetails) => string | undefined; hint?: string }> = {
  DEPOSIT: { label: "預金種類", name: "assetDetail.accountType", fallback: "ORDINARY", read: (details) => details.accountType,
    options: assetDetailTypeOptions.accountType },
  // 以前のまとめて入力が保存した STOCK は選択肢に無いので、上場株式として選んだ状態で開く。
  SECURITIES: { label: "証券種類", name: "assetDetail.securityType", fallback: "LISTED_STOCK", read: (details) => details.securityType === "STOCK" ? "LISTED_STOCK" : details.securityType,
    options: assetDetailTypeOptions.securityType },
  BUSINESS_ASSETS: { label: "資産種類", name: "assetDetail.businessAssetType", fallback: "EQUIPMENT", read: (details) => details.businessAssetType,
    options: assetDetailTypeOptions.businessAssetType },
  COLLECTIBLES: { label: "資産種類", name: "assetDetail.otherAssetType", fallback: "PRECIOUS_METAL", read: (details) => details.otherAssetType,
    options: assetDetailTypeOptions.otherAssetType, hint: "明細一覧の「所在地・金融機関等」に表示します。" },
};

/**
 * 本人・親族の氏名から select の選択肢を作る。既存データの自由入力値は選択肢に足して保全する。
 * 受取人欄（exemptionNote あり）では、選んだ人が法定相続人かどうかをその場で判定して表示する。
 * 非課税枠の対象かを別途チェックさせると入れ忘れに気づけないため、入力させずに判定結果だけ見せる。
 */
function PersonSelect({ label, name, value, people, legalHeirNames, exemptionNote }: { label: string; name: string; value: string; people: string[]; legalHeirNames?: ReadonlySet<string>; exemptionNote?: string }) {
  const [selected, setSelected] = useState(value);
  const options = personSelectOptions(people, value);
  const isLegalHeir = legalHeirNames?.has(selected.trim()) ?? false;
  return <label>{label}<select name={name} value={selected} onChange={(event) => setSelected(event.target.value)}>
    <option value="">未選択</option>
    {options.map((person) => <option key={person} value={person}>{person}</option>)}
  </select>{people.length === 0 ? <small className="asset-detail-hint">親族関係タブに登録すると選択肢に表示されます。</small> : null}
  {exemptionNote && people.length > 0 ? <small className={`asset-detail-hint ${isLegalHeir ? "legal-heir-ok" : "warning"}`}>{selected.trim() === ""
    ? "受取人を選ぶと非課税枠の判定を表示します。"
    : isLegalHeir
      ? `法定相続人のため${exemptionNote}`
      : "法定相続人ではないため非課税枠の対象外です。親族関係タブの続柄と取得原因（相続）をご確認ください。"}</small> : null}</label>;
}

/** 編集中の明細から受取人行の初期値を作る。配列が無ければ従来の受取人へ 1/1。 */
function allocationDefaults(details: AssetDetails, recipientKey: "beneficiary" | "retirementRecipient"): BenefitAllocation[] {
  const allocations = details.benefitAllocations;
  if (allocations && allocations.length > 0) return allocations;
  return [{ recipient: details[recipientKey] ?? "", numerator: 1, denominator: 1 }];
}

/** 補足説明は既定で畳んで見出しだけを出す。毎回全文が出ると、後ろの入力欄が画面の下へ押し出されるため。 */
function FieldNote({ summary, children }: { summary: string; children: ReactNode }) {
  return <details className="field-note"><summary><Info aria-hidden="true" />{summary}</summary><p>{children}</p></details>;
}


function LoanTermsFields({ details, legend }: { details: AssetDetails; legend: string }) {
  return <fieldset className="asset-detail-fieldset full"><legend>{legend}</legend><div className="asset-detail-grid">
    <label>返済期限<input type="date" name="assetDetail.repaymentDueDate" defaultValue={details.repaymentDueDate ?? ""} /></label>
    <label>利率（年％）<CommaNumberInput name="assetDetail.interestRate" defaultValue={details.interestRate ?? ""} maxFractionDigits={4} required={false} /></label>
    <label className="wide">担保<input name="assetDetail.collateral" defaultValue={details.collateral ?? ""} /></label>
  </div></fieldset>;
}

function LiabilitySpecificFields({ category, details }: { category: string; details: AssetDetails }) {
  if (["LOAN_HOME", "LOAN_INVESTMENT_PROPERTY", "LOAN_SECURITIES", "LOAN_BUSINESS", "LOAN_OTHER", "LOAN"].includes(category)) {
    return <LoanTermsFields details={details} legend="借入条件" />;
  }
  if (category === "LEASE_OBLIGATION") return <fieldset className="asset-detail-fieldset full"><legend>契約情報</legend><div className="asset-detail-grid">
    <label>契約終了日<input type="date" name="assetDetail.contractEndDate" defaultValue={details.contractEndDate ?? ""} /></label>
  </div></fieldset>;
  if (["ACCOUNTS_PAYABLE", "FUNERAL_EXPENSES"].includes(category)) return <fieldset className="asset-detail-fieldset full"><legend>支払情報</legend><div className="asset-detail-grid">
    <label>支払期限<input type="date" name="assetDetail.paymentDueDate" defaultValue={details.paymentDueDate ?? ""} /></label>
  </div></fieldset>;
  if (category === "DEPOSITS_RECEIVED") return <fieldset className="asset-detail-fieldset full"><legend>預り情報</legend><div className="asset-detail-grid">
    <label>対象物件<input name="assetDetail.relatedProperty" defaultValue={details.relatedProperty ?? ""} /></label>
    <label>返還条件<input name="assetDetail.returnTerms" defaultValue={details.returnTerms ?? ""} /></label>
  </div></fieldset>;
  if (category === "GUARANTEE") return <fieldset className="asset-detail-fieldset full"><legend>保証情報</legend><div className="asset-detail-grid">
    <label>主債務者<input name="assetDetail.principalDebtor" defaultValue={details.principalDebtor ?? ""} /></label>
    <label>保証期限<input type="date" name="assetDetail.guaranteeExpiryDate" defaultValue={details.guaranteeExpiryDate ?? ""} /></label>
  </div></fieldset>;
  return null;
}

type AllocationRow = { key: number; recipient: string; familyMemberId?: number; numerator: string; denominator: string };
/** 全行が同じ取り分か（＝分数を手で触っていない状態か）。均等割りに直してよいかの判断に使う。 */
const evenlySplit = (rows: AllocationRow[]) => rows.every((row) => row.numerator === rows[0].numerator && row.denominator === rows[0].denominator);
const evenRows = (rows: AllocationRow[]) => rows.map((row) => ({ ...row, numerator: "1", denominator: String(rows.length) }));

/**
 * 死亡保険金・死亡退職金の給付金額と、その受取人。受取人が複数のときは分数で割り振る。
 * 受取人1人のときは分数欄を出さず 1/1 として扱い、従来どおりの入力のままにする。
 */
function BenefitRecipientsField({ benefitLabel, benefitName, benefitDefault, recipientName, allocationDefaults, people, familyMembers, legalHeirNames, exemptionNote, onValidChange, currency = "JPY", fxRate = 1 }: {
  benefitLabel: string; benefitName: string; benefitDefault: string; recipientName: string;
  allocationDefaults: BenefitAllocation[]; people: string[]; familyMembers: BenefitMember[]; legalHeirNames: ReadonlySet<string>; exemptionNote: string;
  onValidChange: (valid: boolean) => void;
  currency?: string; fxRate?: number | null;
}) {
  const [benefit, setBenefit] = useState(benefitDefault);
  const [rows, setRows] = useState<AllocationRow[]>(() => allocationDefaults.map((allocation, index) => ({
    key: index, recipient: allocation.recipient, familyMemberId: allocation.familyMemberId, numerator: String(allocation.numerator), denominator: String(allocation.denominator),
  })));
  const multiple = rows.length > 1;
  const total = fractionTotal(rows.map((row) => ({ numerator: Number(row.numerator) || 0, denominator: Number(row.denominator) || 0 })));
  const totalIsOne = total !== null && total.numerator === total.denominator;
  // 合計が1でないまま登録ボタンを押せると、サーバの検証まで行ってから画面に出ているのと同じ警告を見ることになる。
  // 受取人欄が消えるとき（科目を変えたとき）に true へ戻すのが要点で、残したままだと登録ボタンが二度と戻らない。
  useEffect(() => { onValidChange(totalIsOne); return () => onValidChange(true); }, [totalIsOne, onValidChange]);
  const benefitAmount = Number(benefit.replace(/,/g, "")) || 0;
  const allocations = rows.map((row) => ({ recipient: row.recipient, numerator: Number(row.numerator) || 0, denominator: Number(row.denominator) || 1 }));
  const amounts = splitBenefit(benefitAmount, allocations, currency === "JPY" ? 1 : 0.01);
  const amountsJpy = fxRate === null ? [] : splitBenefit(Math.round(benefitAmount * fxRate), allocations);
  const updateRow = (key: number, patch: Partial<AllocationRow>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row));
  const addRow = () => setRows((current) => {
    const next = [...current, { key: Math.max(...current.map((row) => row.key)) + 1, recipient: "", numerator: "1", denominator: "1" }];
    return evenlySplit(current) ? evenRows(next) : next;
  });
  const removeRow = (key: number) => setRows((current) => {
    const next = current.filter((row) => row.key !== key);
    return evenlySplit(current) ? evenRows(next) : next;
  });
  return <div className="benefit-recipients wide">
    <div className="benefit-amount-field">
      <label><span className="benefit-amount-heading">{benefitLabel}（{currency === "JPY" ? "円" : currency}）</span><CommaNumberInput name={benefitName} defaultValue="" value={benefit} onValueChange={setBenefit} maxFractionDigits={2} placeholder="" required={false} /></label>
      {currency !== "JPY" ? <small className="asset-detail-hint">{fxRate === null ? "円換算レート未登録" : `${benefitLabel}の円換算額：${contractAmountText(Math.round(benefitAmount * fxRate), "JPY")}`}</small> : null}
    </div>
    <div className="benefit-recipient-rows" role="group" aria-label={`${benefitLabel}の受取人`}>
      <div className="benefit-recipient-heading"><span>受取人{multiple ? "と取り分" : ""}</span><button type="button" className="button secondary" onClick={addRow}><Plus />受取人を追加</button></div>
      {rows.map((row, index) => {
        const isLegalHeir = isBenefitLegalHeir(row, familyMembers, legalHeirNames);
        return <div key={row.key} className="benefit-recipient-row">
          <BenefitRecipientSelect aria-label={multiple ? `受取人${index + 1}` : "受取人"} selection={row} members={familyMembers} people={people} onSelect={(selected) => updateRow(row.key, selected)} />
          <input type="hidden" name={`assetDetail.benefitAllocation.${index}.recipient`} value={row.recipient} />
          <input type="hidden" name={`assetDetail.benefitAllocation.${index}.familyMemberId`} value={row.familyMemberId ?? ""} />
          {multiple ? <>
            <span className="benefit-recipient-fraction">
              <input aria-label={`受取人${index + 1}の分子`} name={`assetDetail.benefitAllocation.${index}.numerator`} inputMode="numeric" value={row.numerator} onChange={(event) => updateRow(row.key, { numerator: event.target.value.replace(/[^0-9]/g, "") })} />
              <strong aria-hidden="true">／</strong>
              <input aria-label={`受取人${index + 1}の分母`} name={`assetDetail.benefitAllocation.${index}.denominator`} inputMode="numeric" value={row.denominator} onChange={(event) => updateRow(row.key, { denominator: event.target.value.replace(/[^0-9]/g, "") })} />
            </span>
            <span className="benefit-recipient-amount">{benefitAmount > 0 ? contractAmountText(amounts[index], currency) : ""}{currency !== "JPY" && benefitAmount > 0 ? <small>{fxRate === null ? "円換算未登録" : `円換算 ${contractAmountText(amountsJpy[index], "JPY")}`}</small> : null}</span>
            <button type="button" className="icon-button" aria-label={`受取人${index + 1}を削除`} onClick={() => removeRow(row.key)}><Trash2 /></button>
          </> : <>
            <input type="hidden" name={`assetDetail.benefitAllocation.${index}.numerator`} value="1" />
            <input type="hidden" name={`assetDetail.benefitAllocation.${index}.denominator`} value="1" />
          </>}
          <small className={`benefit-recipient-judgement ${row.recipient.trim() === "" ? "" : isLegalHeir ? "legal-heir-ok" : "warning"}`}>{row.recipient.trim() === "" ? "" : isLegalHeir ? "法定相続人" : "非課税枠の対象外"}</small>
        </div>;
      })}
      {/* 受取人が1人のときの互換用。複数受取人に対応する前の明細も同じキーを読むため、先頭の受取人を入れておく。 */}
      <input type="hidden" name={recipientName} value={rows[0]?.recipient ?? ""} />
      {people.length === 0 ? <small className="asset-detail-hint">親族関係タブに登録すると選択肢に表示されます。</small> : null}
      {multiple ? <small className={`asset-detail-hint ${totalIsOne ? "legal-heir-ok" : "warning"}`}>{total === null
        ? "分母には1以上の数を入力してください。"
        : totalIsOne
          ? `分数の合計 ${total.numerator}/${total.denominator}（= 1）`
          : `分数の合計が ${total.numerator}/${total.denominator} です。合計が1になるように入力してください。`}</small> : null}
      {people.length > 0 ? <small className="asset-detail-hint">法定相続人が受け取る分だけ{exemptionNote}</small> : null}
    </div>
  </div>;
}

function AssetSpecificFields({
  category,
  currency, fxRate,
  details,
  people,
  familyMembers,
  legalHeirNames,
  propertyType,
  formula,
  onPropertyTypeChange,
  landArea,
  onLandAreaChange,
  fixedAssetTaxValue,
  onFixedAssetTaxValueChange,
  ownershipNumerator,
  ownershipDenominator,
  onOwnershipNumeratorChange,
  onOwnershipDenominatorChange,
  onBenefitAllocationValidChange,
}: {
  category: string;
  currency: string; fxRate: number | null;
  details: AssetDetails;
  people: string[];
  familyMembers: BenefitMember[];
  legalHeirNames: ReadonlySet<string>;
  propertyType: string;
  formula: ValuationFormula;
  onPropertyTypeChange: (value: string) => void;
  landArea: string;
  onLandAreaChange: (value: string) => void;
  fixedAssetTaxValue: string;
  onFixedAssetTaxValueChange: (value: string) => void;
  ownershipNumerator: string;
  ownershipDenominator: string;
  onOwnershipNumeratorChange: (value: string) => void;
  onOwnershipDenominatorChange: (value: string) => void;
  onBenefitAllocationValidChange: (valid: boolean) => void;
}) {
  if (realEstateCategories.includes(category)) return <fieldset className="asset-detail-fieldset full"><legend>不動産の情報</legend><div className="asset-detail-grid real-estate-detail-grid">
    <label>資産区分<select name="assetDetail.propertyType" value={propertyType} onChange={(event) => onPropertyTypeChange(event.target.value)}><option value="LAND">土地</option><option value="BUILDING">建物</option></select></label>
    {propertyType === "LAND" ? <>
      <LandCategoryField defaultValue={details.landCategory ?? ""} />
      <label>面積（㎡）<CommaNumberInput name="landArea" defaultValue="" value={landArea} onValueChange={onLandAreaChange} maxFractionDigits={4} placeholder="" positive required={formula === "LAND_ROADSIDE"} /></label>
    </> : <>
      <BuildingTypeField defaultValue={details.buildingType ?? ""} />
      {/* 建物は固定資産税評価額から評価するので、床面積は計算に使わない（記録と一覧表示のため）。 */}
      <label>床面積（㎡）<CommaNumberInput name="assetDetail.floorArea" defaultValue={details.floorArea ?? ""} maxFractionDigits={2} placeholder="" positive required={false} /></label>
    </>}
    <div className={`wide property-valuation-conditions${propertyType === "LAND" ? " land-valuation-conditions" : ""}`}>
    <label className="property-fixed-value">固定資産税評価額（円）<CommaNumberInput name="fixedAssetTaxValue" defaultValue="" value={fixedAssetTaxValue} onValueChange={onFixedAssetTaxValueChange} maxFractionDigits={2} placeholder="" positive required={formula === "LAND_MULTIPLIER" || formula === "BUILDING"} /></label>
    <OwnershipFractionInput numerator={ownershipNumerator} denominator={ownershipDenominator} onNumeratorChange={onOwnershipNumeratorChange} onDenominatorChange={onOwnershipDenominatorChange} />
    {propertyType === "LAND" ? <div className="property-small-lot"><label>小規模宅地等の特例（概算）<select name="assetDetail.smallLotType" defaultValue={details.smallLotType ?? ""}><option value="">適用しない</option>{smallLotTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}（{option.detail}）</option>)}</select></label><FieldNote summary="特例の反映について">選択すると相続税の概算計算で減額割合を反映します（限度面積を超える分は按分）。要件充足の可否は別途ご確認ください。</FieldNote></div> : null}
    </div>
  </div><FieldNote summary="土地と建物の登録について">土地と建物は別明細で登録します。面積・固定資産税評価額・持分は、選択した評価方法へ自動反映されます。建物の床面積は記録用で、評価額の計算には使いません。</FieldNote></fieldset>;

  if (category === "INSURANCE") return <fieldset key={category} className="asset-detail-fieldset full"><legend>死亡保険金・受取人</legend><div className="asset-detail-grid">
    <BenefitRecipientsField benefitLabel="死亡保険金" benefitName="assetDetail.deathBenefit" benefitDefault={String(details.deathBenefit ?? "")} recipientName="assetDetail.beneficiary" allocationDefaults={allocationDefaults(details, "beneficiary")} people={people} familyMembers={familyMembers} legalHeirNames={legalHeirNames} exemptionNote="非課税枠（500万円 × 法定相続人数）の対象です。" onValidChange={onBenefitAllocationValidChange} currency={currency} fxRate={fxRate} />
  </div></fieldset>;

  // 生命保険契約に関する権利は保険事故が起きていないので、死亡保険金も受取人も存在しない。
  // 欄を出すと入れられてしまい、非課税枠の対象だと誤解させるため被保険者だけにする。
  if (category === "INSURANCE_RIGHTS") return <div className="full"><FieldNote summary="生命保険契約に関する権利の扱い">被相続人が保険料を負担し、被保険者が被相続人以外（配偶者・子など）の契約です。相続開始時点で保険事故が起きていないため死亡保険金は支払われず、解約返戻金相当額が<strong>本来の相続財産</strong>として課税価格に入ります。生命保険金の非課税枠（500万円 × 法定相続人数）の対象ではありません。評価額には解約返戻金相当額を入力します。</FieldNote></div>;

  if (category === "RETIREMENT_ALLOWANCE") return <fieldset key={category} className="asset-detail-fieldset full"><legend>死亡退職金・受取人</legend><div className="asset-detail-grid">
    <BenefitRecipientsField benefitLabel="死亡退職金" benefitName="assetDetail.retirementAllowance" benefitDefault={String(details.retirementAllowance ?? "")} recipientName="assetDetail.retirementRecipient" allocationDefaults={allocationDefaults(details, "retirementRecipient")} people={people} familyMembers={familyMembers} legalHeirNames={legalHeirNames} exemptionNote="非課税枠（500万円 × 法定相続人数・生命保険金とは別枠）の対象です。" onValidChange={onBenefitAllocationValidChange} currency={currency} fxRate={fxRate} />
  </div><FieldNote summary="解約手当金と死亡退職金の扱い">評価額には、生存中に解約した場合の解約返戻金（解約手当金）を入力します。死亡退職金は相続税の概算にだけ反映し、資産合計には含めません。</FieldNote></fieldset>;

  if (category === "LOAN_RECEIVABLE") return <LoanTermsFields details={details} legend="貸付条件" />;

  return null;
}

/** 区分ごとの既定科目。区分を切り替えたときと、表ごとの「追加」から開いたときの初期値を揃える。 */
const defaultCategoryOf = (section: PositionSection) => section === "ASSET" ? "DEPOSIT" : section === "LIABILITY" ? "LOAN_OTHER" : "GUARANTEE";

type PositionModalProps = {
  position: Position | null;
  /** この明細のすぐ下へ追加する。内容を写した状態で開き、空欄からの入力にも切り替えられる。 */
  insertAfter?: Position | null;
  positions?: Position[];
  defaultSection?: PositionSection;
  defaultCategory?: string;
  defaultPropertyType?: "LAND" | "BUILDING";
  people: string[];
  familyMembers?: BenefitMember[];
  legalHeirNames: ReadonlySet<string>;
  fxRates: FxRates;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  saving: boolean;
  onOpenFxSettings?: () => void;
  currencyCodes?: string[];
};

/** 旧科目「LOAN」は今の科目「LOAN_OTHER」として写す。 */
const currentCategoryOf = (source: Position): Position => source.category === "LOAN" ? { ...source, category: "LOAN_OTHER" } : source;

export function PositionModal(props: PositionModalProps) {
  const [duplicate, setDuplicate] = useState<{ source: Position | null; revision: number } | null>(props.insertAfter ? { source: currentCategoryOf(props.insertAfter), revision: 0 } : null);
  return <PositionModalForm
    key={duplicate?.revision ?? 0}
    {...props}
    duplicateSource={duplicate?.source ?? undefined}
    onDuplicate={(source) => setDuplicate((previous) => ({ source, revision: (previous?.revision ?? 0) + 1 }))}
  />;
}

function PositionModalForm({ position: editingPosition, insertAfter = null, positions = [], duplicateSource, onDuplicate, defaultSection = "ASSET", defaultCategory, defaultPropertyType = "LAND", people, familyMembers = [], legalHeirNames, fxRates, onClose, onSubmit, saving, onOpenFxSettings, currencyCodes = positionCurrencies }: PositionModalProps & {
  duplicateSource?: Position;
  onDuplicate: (source: Position | null) => void;
}) {
  const position = editingPosition ?? duplicateSource;
  const currencyFieldId = useId();
  const initialCategory = position?.category ?? defaultCategory ?? defaultCategoryOf(defaultSection);
  const assetDetails = position?.assetDetails ?? {};
  const [fallbackOwnershipNumerator, fallbackOwnershipDenominator] = decimalToFraction(position?.ownershipShare ?? null);
  const [section, setSection] = useState<PositionSection>(position ? positionSection(position) : defaultSection);
  // 科目は中分類で絞り込んでから選ぶ。科目が11件のフラットな一覧だと目的の科目を探しづらいため。
  const [group, setGroup] = useState<AssetGroupLabel>(assetGroupOf(initialCategory) ?? "金融資産・保険資産");
  const [category, setCategory] = useState(initialCategory);
  const [currency, setCurrency] = useState(foreignCurrencyCategories.includes(position?.category ?? "") ? position?.currency ?? "JPY" : "JPY");
  // 自社株も直接入力を選べるので、保存済みの評価方法をそのまま開く。新規追加時の既定は changeCategory 側で決める。
  const [formula, setFormula] = useState<ValuationFormula>(position?.valuationFormula ?? (realEstateCategories.includes(initialCategory) && defaultPropertyType === "BUILDING" ? "BUILDING" : defaultFormulaByCategory[initialCategory] ?? "MANUAL"));
  const [quantity, setQuantity] = useState(position?.valuationQuantity === null || position?.valuationQuantity === undefined ? "" : String(position.valuationQuantity));
  const [unitPrice, setUnitPrice] = useState(position?.valuationUnitPrice === null || position?.valuationUnitPrice === undefined ? "" : String(position.valuationUnitPrice));
  const [adjustmentRate, setAdjustmentRate] = useState(position?.adjustmentRate === null || position?.adjustmentRate === undefined ? "1.0" : String(position.adjustmentRate));
  const [landArea, setLandArea] = useState(position?.landArea === null || position?.landArea === undefined ? "" : String(position.landArea));
  const [roadsideValue, setRoadsideValue] = useState(position?.roadsideValue === null || position?.roadsideValue === undefined ? "" : String(position.roadsideValue));
  const [fixedAssetTaxValue, setFixedAssetTaxValue] = useState(position?.fixedAssetTaxValue === null || position?.fixedAssetTaxValue === undefined ? "" : String(position.fixedAssetTaxValue));
  const [valuationMultiplier, setValuationMultiplier] = useState(position?.valuationMultiplier === null || position?.valuationMultiplier === undefined ? "" : String(position.valuationMultiplier));
  const [ownershipNumerator, setOwnershipNumerator] = useState(String(position?.ownershipNumerator ?? fallbackOwnershipNumerator));
  const [ownershipDenominator, setOwnershipDenominator] = useState(String(position?.ownershipDenominator ?? fallbackOwnershipDenominator));
  const [propertyType, setPropertyType] = useState<string>((position ? propertyTypeOf(position) : null) ?? defaultPropertyType);
  // 直接入力の金額。下の操作行に常に表示するため、入力欄の中ではなくここで持つ。
  const [manualAmount, setManualAmount] = useState(position ? String(position.originalAmount) : "");
  // 生命保険は契約名を持たせず、保険会社を明細の名称として使う。
  const [institution, setInstitution] = useState(position?.institution ?? "");
  // 受取人ごとの分数の合計が1かどうか。受取人欄（BenefitRecipientsField）から受け取る。
  const [benefitAllocationValid, setBenefitAllocationValid] = useState(true);
  // 開いたときのフォーカスと Tab の巡回、閉じ方。開いた直後は名称・金融機関などの最初の入力欄（区分と科目は
  // 開く前の画面で決まっていることが多いので飛ばす）。Escape・×・キャンセルはどれも requestClose を通り、
  // 開いたときから入力が変わっていれば「変更を保存せずに閉じますか？」を挟む（何も変えていなければそのまま閉じる）。
  const { dialogRef, onKeyDown, requestClose, closeConfirm, hasChanges } = useModalDialog<HTMLDivElement>({
    onClose, busy: saving,
    initialFocus: '.position-identity-grid input:not([type="hidden"]), .position-identity-grid select',
  });

  // 区分の切替も科目の切替を通す。以前は setCategory を直に呼んでいたため通貨が JPY へ戻らず、
  // 外貨預金から負債へ切り替えると「借入残高（USD）」と見せたまま JPY で保存され、
  // レート未登録の通貨では通貨欄ごと消えて（＝直す手段が画面に無い状態で）登録ボタンが止まっていた。
  function changeSection(nextSection: PositionSection) {
    setSection(nextSection);
    setGroup("金融資産・保険資産");
    changeCategory(defaultCategoryOf(nextSection));
  }

  function changeGroup(nextGroup: AssetGroupLabel) {
    setGroup(nextGroup);
    changeCategory(groupCategories(nextGroup)[0]);
  }

  function changeCategory(nextCategory: string) {
    setCategory(nextCategory);
    if (realEstateCategories.includes(category) && realEstateCategories.includes(nextCategory)) return;
    if (!foreignCurrencyCategories.includes(nextCategory)) setCurrency("JPY");
    if (realEstateCategories.includes(nextCategory)) setPropertyType("LAND");
    setFormula(defaultFormulaByCategory[nextCategory] ?? "MANUAL");
    // 算式の内訳は科目ごとの値なので持ち越さない。上場株式の単価が骨とう品の「時価」へそのまま入ると、
    // 気づかないまま相続税の概算まで誤った額で進む。通貨・資産区分と揃えて、科目の既定へ戻す。
    // 直接入力の金額と所在地・金融機関等は、どの科目でも同じ意味を持つので残す。
    setQuantity("");
    setUnitPrice("");
    setAdjustmentRate("1.0");
    setLandArea("");
    setRoadsideValue("");
    setFixedAssetTaxValue("");
    setValuationMultiplier("");
  }

  function changePropertyType(nextPropertyType: string) {
    setPropertyType(nextPropertyType);
    setFormula(nextPropertyType === "BUILDING" ? "BUILDING" : "LAND_ROADSIDE");
  }

  const isEditing = editingPosition !== null;
  const categories: readonly string[] = section === "ASSET" ? groupCategories(group) : section === "LIABILITY" ? liabilityCategories : ["GUARANTEE"];
  const isStockCategory = ["SECURITIES", "PRIVATE_SHARES"].includes(category);
  const isSecurities = category === "SECURITIES";
  const currencyInIdentity = foreignCurrencyCategories.includes(category);
  const isPrivateShares = category === "PRIVATE_SHARES";
  const isJpyOnly = !foreignCurrencyCategories.includes(category);
  const isUnitRateCategory = unitRateCategories.includes(category);
  // 事業用資産は簿価に調整率を掛けて評価するので、同じ算式でも欄の見出しと算式の説明を「簿価」に変える。
  const unitRateLabel = unitRateBaseLabel(category);
  const isRealEstateCategory = realEstateCategories.includes(category);
  const previousPosition = isEditing ? null : insertAfter ?? positions.reduce<Position | null>((latest, candidate) => {
    const candidateCategory = candidate.category === "LOAN" ? "LOAN_OTHER" : candidate.category;
    if (positionSection(candidate) !== section || candidateCategory !== category) return latest;
    if (isRealEstateCategory && propertyTypeOf(candidate) !== propertyType) return latest;
    return latest && latest.id > candidate.id ? latest : candidate;
  }, null);

  function duplicatePreviousPosition() {
    if (!previousPosition || saving) return;
    if (hasChanges() && !window.confirm(`入力中の内容を、${insertAfter ? "上の行" : "前の明細"}で置き換えますか？`)) return;
    onDuplicate(currentCategoryOf(previousPosition));
  }

  function startBlank() {
    if (saving || (hasChanges() && !window.confirm("入力中の内容を消して、空欄から入力しますか？"))) return;
    onDuplicate(null);
  }
  // 生命保険契約に関する権利も同じ保険契約なので、名称の代わりに保険会社を使い証券番号の欄を出す。
  const isInsurance = category === "INSURANCE" || category === "INSURANCE_RIGHTS";
  /** 返戻金・解約手当金と給付額を契約通貨で入れる科目。外貨では返戻金の横に円の評価額を出し、下の合計欄では重ねて出さない。 */
  const hasBenefitAmount = isInsurance || category === "RETIREMENT_ALLOWANCE";
  const typeField = section === "ASSET" ? categoryTypeFields[category] ?? null : null;
  const nameLabel = isRealEstateCategory ? "用途" : category === "PRIVATE_SHARES" ? "会社名" : category === "LOAN_RECEIVABLE" ? "貸付金名" : category === "COLLECTIBLES" ? "資産名" : category === "RETIREMENT_ALLOWANCE" ? "制度名・契約名" : category === "PERSONAL_ANNUITY" ? "契約名" : "名称";
  // 「所在地・金融機関等」欄の見出し。生命保険（証券番号）と不動産（所在地）はここではなく専用の欄で出す。
  // 自社株・事業用資産・貸付金にも欄を用意して、どの科目でも場所を入力できるようにする（明細一覧の同名の列に出る）。
  // その他資産だけは列に「資産種類」を出すので欄を持たない。
  const institutionLabel = category === "DEPOSIT" ? "金融機関"
    : category === "SECURITIES" ? "証券会社"
    : category === "RETIREMENT_ALLOWANCE" ? "勤務先"
    : category === "PERSONAL_ANNUITY" ? "保険会社・取扱機関"
    : category === "PRIVATE_SHARES" ? "本店所在地"
    : category === "BUSINESS_ASSETS" ? "保管・所在場所"
    : category === "LOAN_RECEIVABLE" ? "貸付先"
    : section === "ASSET" ? null
    : otherLiabilityInstitutionLabels[category] ?? "金融機関・債権者";
  // 借入金ではない負債（リース債務・未払金・預り敷金）は「借入残高」ではなく「残高」と呼ぶ。
  const liabilityAmountLabel = otherLiabilityCategories.includes(category) ? "残高" : "借入残高";
  // 金額欄の見出しは貸付金を除いて「評価方法」と同じ表から引く（科目を足したときに片方だけ漏れるのを防ぐ）。
  const amountLabel = section === "LIABILITY" ? liabilityAmountLabel : section === "CONTINGENT" ? "保証金額" : category === "LOAN_RECEIVABLE" ? "貸付金残高" : manualAssetValuationMethods[category] ?? "評価額";
  // 金額欄の見出しに付ける単位。外貨を選んだときは通貨コードにして、円で入れてしまう誤りを防ぐ。
  const amountUnit = currency === "JPY" ? "円" : currency;
  const numericValue = (value: string) => Number(value) || 0;
  // 算式はサーバの保存処理と共有する（portfolio-view の valuationFromFormula）。
  // 式を画面側にも書くと、片方だけ直したときに「操作行に出た金額と保存された金額が違う」になる。
  const calculatedAmount = valuationFromFormula(formula, {
    valuationQuantity: numericValue(quantity), valuationUnitPrice: numericValue(unitPrice), adjustmentRate: numericValue(adjustmentRate),
    landArea: numericValue(landArea), roadsideValue: numericValue(roadsideValue),
    fixedAssetTaxValue: numericValue(fixedAssetTaxValue), valuationMultiplier: numericValue(valuationMultiplier),
    ownershipNumerator: numericValue(ownershipNumerator), ownershipDenominator: numericValue(ownershipDenominator),
  }) ?? 0;
  const isCalculated = formula !== "MANUAL";
  // 円換算レートは明細ではなく年度設定で持つ。未登録の外貨は登録できないよう保存ボタンを止める。
  const fxRate = fxRateFor(fxRates, currency);
  const calculatedJpy = Math.round(calculatedAmount * (fxRate ?? 0));
  const hasFormulaChoice = isStockCategory || isRealEstateCategory || isUnitRateCategory;
  const valuationLegend = section !== "ASSET" ? "残高・金額" : isInsurance ? "解約返戻金（現在価値）" : category === "RETIREMENT_ALLOWANCE" ? "解約手当金（現在価値）" : hasFormulaChoice && !isPrivateShares ? "評価額の計算方法" : "評価額";
  const formatAmount = (value: number) => value.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
  // 操作行に出す金額。入力中の欄がどこにあっても、登録される金額をスクロールせずに確かめられるようにする。
  // 算式の値がそろわず0になっている間は「0 円」と見せず未入力として扱う。
  const summaryAmount = isCalculated ? (calculatedAmount === 0 ? null : calculatedAmount) : manualAmount === "" ? null : numericValue(manualAmount);
  const summaryJpy = currency === "JPY" || summaryAmount === null ? null : fxRate === null ? "円換算レート未登録" : `評価額（円） ${yen.format(Math.round(summaryAmount * fxRate))}`;
  const formulaExpression = formula === "STOCK" ? "単価 × 株数・口数 × 調整率" : formula === "UNIT_RATE" ? `${unitRateLabel} × 調整率` : formula === "LAND_ROADSIDE" ? "路線価 × 調整率 × 面積 × 持分（分子 ÷ 分母）" : formula === "LAND_MULTIPLIER" || formula === "BUILDING" ? "固定資産税評価額 × 倍率 × 調整率 × 持分（分子 ÷ 分母）" : "";
  const identityLegend = isRealEstateCategory ? "物件の基本情報" : isInsurance || category === "RETIREMENT_ALLOWANCE" ? "契約の基本情報" : category === "DEPOSIT" ? "預金・口座の基本情報" : isStockCategory ? "銘柄・会社の基本情報" : section === "CONTINGENT" ? "保証の基本情報" : section === "LIABILITY" ? "債務の基本情報" : "基本情報";
  const currencyField = isJpyOnly
    ? <input type="hidden" name="currency" value="JPY" />
    : <div className="valuation-currency-field"><div className="valuation-currency-heading"><label htmlFor={currencyFieldId}>通貨</label>{onOpenFxSettings ? <button type="button" className="text-button fx-settings-entry" onClick={onOpenFxSettings} disabled={saving}>為替レート設定へ</button> : null}</div><select id={currencyFieldId} name="currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{currencyOptions(currencyCodes, currency).map((code) => <option key={code} value={code}>{code}</option>)}</select>{currency === "JPY" ? null : <small className={fxRate === null ? "asset-detail-hint warning" : "asset-detail-hint"}>{fxRate === null ? "この通貨の円換算レートが未登録です。為替レート設定から登録してください。" : `円換算レート 1 ${currency} = ${fxRate.toLocaleString("ja-JP", { maximumFractionDigits: 6 })} 円`}</small>}</div>;
  const formulaSelector = <select name="valuationFormula" aria-label="評価額の計算方法" value={formula} onChange={(event) => setFormula(event.target.value as ValuationFormula)}>{isUnitRateCategory ? <option value="UNIT_RATE">{unitRateLabel}×調整率</option> : null}<option value="MANUAL">金額を直接入力</option>{isStockCategory ? <option value="STOCK">単価・株数から計算</option> : null}{isRealEstateCategory && propertyType === "LAND" ? <><option value="LAND_ROADSIDE">路線価方式</option><option value="LAND_MULTIPLIER">倍率方式</option></> : null}{isRealEstateCategory && propertyType === "BUILDING" ? <option value="BUILDING">固定資産税評価額方式</option> : null}</select>;
  const propertyMethodRow = isRealEstateCategory ? <div className="property-method-row">
    <label>評価の方式{formulaSelector}</label>
    {formula === "LAND_ROADSIDE" ? <label>路線価（円/㎡）<CommaNumberInput name="roadsideValue" defaultValue="" value={roadsideValue} onValueChange={setRoadsideValue} maxFractionDigits={2} placeholder="" positive /></label> : null}
    {formula === "LAND_MULTIPLIER" || formula === "BUILDING" ? <label className="property-rate-field">倍率<CommaNumberInput name="valuationMultiplier" defaultValue="" value={valuationMultiplier} onValueChange={setValuationMultiplier} maxFractionDigits={6} positive /></label> : null}
    {formula !== "MANUAL" ? <label className="property-rate-field">調整率<CommaNumberInput name="adjustmentRate" defaultValue="" value={adjustmentRate} onValueChange={setAdjustmentRate} maxFractionDigits={2} positive /></label> : null}
  </div> : null;
  const calculatedResult = <div className="valuation-result"><span>算式による評価額（{amountUnit}）</span><output aria-label={`算式による評価額（${amountUnit}）`}>{formatAmount(calculatedAmount)}</output>{currency === "JPY" || fxRate === null ? null : <small>評価額（円） {yen.format(calculatedJpy)}</small>}</div>;
  const specificBeforeValuation = section === "ASSET" && category !== "LOAN_RECEIVABLE";
  const examples = [
    isRealEstateCategory ? `所在地　東京都 港区、番地 123番4${propertyType === "BUILDING" ? "、家屋番号 123番4" : ""}` : "",
    ["LAND_MULTIPLIER", "BUILDING"].includes(formula) ? "倍率　1.1" : "",
    isInsurance ? "保険会社　日本生命、証券番号　1234567890" : "",
    isPrivateShares ? "会社名　山田産業株式会社" : "",
    formula === "STOCK" ? "単価　2,500、株数・口数　10,000" : "",
    formula === "UNIT_RATE" ? `${unitRateLabel}　3,000,000` : "",
    isCalculated ? `調整率　${category === "BUSINESS_ASSETS" ? "0.7" : "1.0"}` : "",
    category === "LOAN_RECEIVABLE" || category === "LOAN" || category.startsWith("LOAN_") ? "利率　1.5%、担保　対象不動産・無担保" : "",
  ].filter(Boolean);
  const specificFields = section === "ASSET" ? <AssetSpecificFields
    category={category} currency={currency} fxRate={fxRate} details={assetDetails} people={people} familyMembers={familyMembers} legalHeirNames={legalHeirNames}
    propertyType={propertyType} formula={formula} onPropertyTypeChange={changePropertyType}
    landArea={landArea} onLandAreaChange={setLandArea}
    fixedAssetTaxValue={fixedAssetTaxValue} onFixedAssetTaxValueChange={setFixedAssetTaxValue}
    ownershipNumerator={ownershipNumerator} ownershipDenominator={ownershipDenominator}
    onOwnershipNumeratorChange={setOwnershipNumerator} onOwnershipDenominatorChange={setOwnershipDenominator}
    onBenefitAllocationValidChange={setBenefitAllocationValid}
  /> : <LiabilitySpecificFields category={category} details={assetDetails} />;

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className={`modal position-modal${isInsurance ? " insurance-position-modal" : ""}${isSecurities ? " securities-position-modal" : ""}${isStockCategory ? " stock-position-modal" : ""}${isRealEstateCategory && propertyType === "BUILDING" ? " building-position-modal" : ""}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
    <header><div><h2 id="modal-title">{categoryLabels[category]}{isRealEstateCategory ? `（${propertyType === "LAND" ? "土地" : "建物"}）` : ""}を{isEditing ? "修正" : "追加"}</h2><p className="position-modal-caption">{section === "ASSET" ? `資産の部 ／ ${group}` : section === "LIABILITY" ? "負債の部 ／ 債務・葬儀費用等" : "偶発債務の部"}</p></div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header>
    <form onSubmit={onSubmit}>
      <div className="position-modal-body">
      <input type="hidden" name="side" value={section === "ASSET" ? "ASSET" : "LIABILITY"} />
      <fieldset className="classification-fieldset"><legend className="sr-only">登録する区分</legend><div className="classification-row"><span aria-hidden="true">登録する区分</span><div className="segment three-segment compact"><label><input type="radio" name="entrySection" value="ASSET" checked={section === "ASSET"} onChange={() => changeSection("ASSET")} /><span>資産の部</span></label><label><input type="radio" name="entrySection" value="LIABILITY" checked={section === "LIABILITY"} onChange={() => changeSection("LIABILITY")} /><span>負債の部</span></label><label><input type="radio" name="entrySection" value="CONTINGENT" checked={section === "CONTINGENT"} onChange={() => changeSection("CONTINGENT")} /><span>偶発債務の部</span></label></div></div></fieldset>
      {section === "ASSET" ? <p className="personal-owner-note"><ShieldCheck />オーナー本人が直接所有する個人資産を登録します。</p> : null}
      {section === "CONTINGENT" ? <p className="contingent-form-note"><AlertTriangle />偶発債務はB/S外として登録し、純資産の計算には含めません。</p> : null}
      <div className="form-grid">
        <div className="position-category-fields full">
        {section === "ASSET" ? <label>中分類<select aria-label="中分類" value={group} onChange={(event) => changeGroup(event.target.value as AssetGroupLabel)}>{assetCategoryGroups.map((assetGroup) => <option key={assetGroup.label} value={assetGroup.label}>{assetGroup.label}</option>)}</select><small className="asset-detail-hint">科目の選択肢がこの中分類の中だけに絞られます。</small></label> : null}
        <label>科目<select name="category" value={category} onChange={(event) => changeCategory(event.target.value)} required>{categories.map((key) => <option key={key} value={key}>{categoryLabels[key]}</option>)}</select></label>
        </div>
        {insertAfter ? <div className="position-insert-note full"><p role="status">「{insertAfter.name || insertAfter.institution || "選んだ明細"}」のすぐ下に追加します。{duplicateSource ? "内容をコピーしてあるので、違うところだけ直してください。" : "空欄から入力してください。"}</p>
          {duplicateSource ? <button type="button" className="button secondary" onClick={startBlank} disabled={saving}><Eraser />空欄から入力</button> : <button type="button" className="button secondary" onClick={duplicatePreviousPosition} disabled={saving}><Copy />上の行をコピー</button>}</div> : null}
        {previousPosition && !insertAfter ? <div className="full"><button type="button" className="button secondary" onClick={duplicatePreviousPosition} disabled={saving}><Copy />前の明細を複製</button></div> : null}
        {duplicateSource && !insertAfter ? <p className="asset-detail-hint full" role="status">前の明細を複製しました。内容を確認して登録してください。</p> : null}
        <fieldset className="position-identity-fieldset full"><legend>{identityLegend}</legend><div className="position-identity-grid">
        {category === "RETIREMENT_ALLOWANCE" ? <label>勤務先<input name="institution" required value={institution} onChange={(event) => setInstitution(event.target.value)} /></label> : null}
        {isSecurities ? <label>銘柄<input name="name" maxLength={100} defaultValue={position?.category === "SECURITIES" && position.name !== categoryLabels.SECURITIES ? position.name : ""} /></label> : null}
        {!isInsurance && !isRealEstateCategory && !isSecurities && category !== "DEPOSIT" && typeField && institutionLabel ? <label>{institutionLabel}<input name="institution" value={institution} onChange={(event) => setInstitution(event.target.value)} /></label> : null}
        {typeField ? <label key={category}>{typeField.label}{category === "DEPOSIT" ? <input name={typeField.name} maxLength={100} defaultValue={assetDetailLabel("accountType", assetDetails.accountType ?? "")} /> : <select name={typeField.name} defaultValue={typeField.read(assetDetails) ?? typeField.fallback}>{Object.entries(typeField.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}{typeField.hint ? <small className="asset-detail-hint">{typeField.hint}</small> : null}</label> : null}
        {isSecurities ? <label>証券会社<input name="institution" value={institution} onChange={(event) => setInstitution(event.target.value)} /></label>
          : category === "DEPOSIT"
          ? <><label>金融機関<input name="institution" value={institution} onChange={(event) => setInstitution(event.target.value)} /></label><label>支店<input name="assetDetail.branchName" maxLength={100} defaultValue={assetDetails.branchName ?? ""} /></label><input type="hidden" name="name" value={position?.category === "DEPOSIT" ? position.name || categoryLabels.DEPOSIT : categoryLabels.DEPOSIT} /></>
          : isInsurance
          ? <input type="hidden" name="name" value={institution} />
          : <label className={(typeField && !currencyInIdentity) || isPrivateShares || isRealEstateCategory ? "position-field-wide" : undefined}>{nameLabel}<input name="name" required={category !== "RETIREMENT_ALLOWANCE"} defaultValue={position?.name ?? ""} /></label>}
        {isInsurance ? <label>保険会社<input name="institution" required value={institution} onChange={(event) => setInstitution(event.target.value)} /><small className="asset-detail-hint">明細の「科目・名称」にはこの保険会社名を表示します。</small></label> : null}
        {isRealEstateCategory ? <><PropertyLocationFields details={assetDetails} propertyType={propertyType} /><input type="hidden" name="institution" value="" /></> : null}
        {category === "PERSONAL_ANNUITY" ? <label>証券・契約番号<input name="assetDetail.policyNumber" maxLength={100} defaultValue={assetDetails.policyNumber ?? ""} /></label> : null}
        {isInsurance ? <label>証券番号<input name="assetDetail.policyNumber" defaultValue={assetDetails.policyNumber ?? ""} /><small className="asset-detail-hint">明細の「所在地・金融機関等」に表示します。</small></label> : null}
        {isInsurance ? <PersonSelect key={`${category}-insured`} label="被保険者" name="assetDetail.insuredPerson" value={assetDetails.insuredPerson ?? ""} people={people} /> : null}
        {currencyInIdentity ? currencyField : null}
        {!isInsurance && !isRealEstateCategory && !typeField && category !== "RETIREMENT_ALLOWANCE" ? (institutionLabel ? <label className={isPrivateShares || category === "BUSINESS_ASSETS" ? "position-field-wide" : undefined}>{institutionLabel}<input name="institution" value={institution} onChange={(event) => setInstitution(event.target.value)} /></label> : <input type="hidden" name="institution" value="" />) : null}
        {!isInsurance && !isRealEstateCategory && typeField && !institutionLabel ? <input type="hidden" name="institution" value="" /> : null}
        </div></fieldset>
        {hasBenefitAmount ? <small className="full asset-detail-hint">{isInsurance ? "保険金・返戻金" : "死亡退職金・解約手当金"}は選択した通貨で入力します。通貨を切り替えても入力値自体は自動変換されません。</small> : null}
        {specificBeforeValuation ? specificFields : null}
        {/* 財産目録・分割案は一覧の表で行う。明細編集では既存値をそのまま保持する。 */}
        <input type="hidden" name="allocationsJson" value={JSON.stringify((editingPosition?.allocations ?? []).map(({ familyMemberId, numerator, denominator }) => ({ familyMemberId, numerator, denominator })))} />
        <fieldset className="valuation-formula-fieldset full"><legend>{valuationLegend}</legend>{!hasFormulaChoice ? <input type="hidden" name="valuationFormula" value="MANUAL" /> : isPrivateShares ? <><input type="hidden" name="valuationFormula" value={formula} /><label className="valuation-formula-check"><input type="checkbox" checked={formula === "STOCK"} onChange={(event) => setFormula(event.target.checked ? "STOCK" : "MANUAL")} /><span><strong>単価・株数から自動計算する</strong><small>外すと評価額を直接入力できます。</small></span></label></> : (isRealEstateCategory ? propertyMethodRow : formulaSelector)}{formulaExpression && !isRealEstateCategory ? <p className="valuation-formula-expression">{formulaExpression}</p> : null}
          {isCalculated && !currencyInIdentity ? <div className="valuation-currency-row">{currencyField}</div> : null}
          {formula === "STOCK" ? <div className="valuation-calculation-grid stock-formula"><label>単価（{amountUnit}）<CommaNumberInput name="valuationUnitPrice" defaultValue="" value={unitPrice} onValueChange={setUnitPrice} maxFractionDigits={2} positive={!isPrivateShares} /></label><span aria-hidden="true">×</span><label>株数・口数<CommaNumberInput name="valuationQuantity" defaultValue="" value={quantity} onValueChange={setQuantity} maxFractionDigits={6} positive /></label><span aria-hidden="true">×</span><label>調整率<CommaNumberInput name="adjustmentRate" defaultValue="" value={adjustmentRate} onValueChange={setAdjustmentRate} maxFractionDigits={2} positive /></label>{calculatedResult}</div> : null}
          {formula === "UNIT_RATE" ? <div className="valuation-calculation-grid real-estate-method-inputs"><label>{unitRateLabel}（{amountUnit}）<CommaNumberInput name="valuationUnitPrice" defaultValue="" value={unitPrice} onValueChange={setUnitPrice} maxFractionDigits={2} positive /></label><span aria-hidden="true">×</span><label>調整率<CommaNumberInput name="adjustmentRate" defaultValue="" value={adjustmentRate} onValueChange={setAdjustmentRate} maxFractionDigits={2} positive /></label></div> : null}
          {/* 円建ての科目は通貨表記と円換算後の評価額を出さずに金額1行だけにする。 */}
          {/* 算式で計算するときは結果だけを見せ、同じ金額の読み取り専用欄は置かない。 */}
          {isCalculated
            ? <>{formula === "STOCK" || isRealEstateCategory ? null : calculatedResult}<input type="hidden" name="originalAmount" value={String(calculatedAmount)} /></>
            : <div className="valuation-manual-grid">{currencyInIdentity ? null : currencyField}<label className="valuation-manual-amount">{amountLabel}（{amountUnit}）<CommaNumberInput name="originalAmount" defaultValue="" value={manualAmount} onValueChange={setManualAmount} maxFractionDigits={2} placeholder="" /></label>{hasBenefitAmount && currency !== "JPY" ? <div className="valuation-converted-field"><span>評価額（円）</span><output aria-label="評価額（円）" aria-live="polite">{manualAmount === "" ? "未入力" : fxRate === null ? "円換算レート未登録" : formatAmount(Math.round(numericValue(manualAmount) * fxRate))}</output></div> : null}</div>}
        </fieldset>
        {!specificBeforeValuation ? specificFields : null}
        <details className="full position-note-field" open={Boolean(position?.note)}><summary>メモ（任意）</summary><label><span className="sr-only">メモ</span><textarea name="note" rows={2} placeholder="評価日、根拠資料など" defaultValue={position?.note ?? ""} /></label></details>
        {examples.length > 0 ? <div className="full"><FieldNote summary="入力例">{examples.join(" ／ ")}</FieldNote></div> : null}
      </div>
      </div>
      {/* 直接入力のときは今打った金額をそのまま読み上げるだけなので黙らせ、
          複数の欄から決まる算式のときだけ読み上げる。 */}
      <footer><div className="position-modal-summary" aria-live={isCalculated ? "polite" : undefined}><span>{amountLabel}</span><strong>{summaryAmount === null ? "未入力" : `${formatAmount(summaryAmount)} ${amountUnit}`}</strong>{summaryJpy && !hasBenefitAmount ? <small>{summaryJpy}</small> : null}</div>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" onClick={requestClose} disabled={saving}>キャンセル</button><button type="submit" className="button primary" disabled={saving || fxRate === null || !benefitAllocationValid}>{saving ? <LoaderCircle className="spin" /> : isEditing ? <Pencil /> : <Plus />}{saving ? (isEditing ? "保存中…" : "登録中…") : isEditing ? "保存して閉じる" : "登録して閉じる"}</button></>}</footer>
    </form>
  </div></div>;
}
