"use client";
import { prefectureNames } from "@/lib/municipality";

import { BenefitRecipientSelect } from "@/components/benefit-recipient-select";
import { isBenefitLegalHeir, type BenefitMember } from "@/lib/benefit-recipients";
import { AlertTriangle, CircleCheck, Copy, GripVertical, LoaderCircle, Plus, Table2, Trash2, X } from "lucide-react";
import { ClipboardEvent, Fragment, KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useState } from "react";
import { BulkBenefitRecipients, benefitDraftError, benefitDrafts, benefitValues, type BulkBenefitDraft } from "@/components/bulk-benefit-recipients";
import { ModalCloseConfirm } from "@/components/modal-close-confirm";
import { MunicipalityDatalist, PrefectureDatalist, municipalityHintFor } from "@/components/property-location-fields";
import { useModalDialog } from "@/components/use-modal-dialog";
import { reorderBulkRows, useBulkRowReorder } from "@/components/use-bulk-row-reorder";
import { personSelectOptions } from "@/lib/family";
import { currencyOptions, fxRateFor, positionCurrencies } from "@/lib/fx-rates";
import { decimalToFraction, formatCommaNumberInput, yen } from "@/lib/format";
import { propertyLocationOf } from "@/lib/municipality";
import { assetDetailLabel, assetDetailTypeOptions } from "@/lib/position-display";
import { bulkEntryGroups, bulkEntryTypeForPage, bulkEntryTypes, DETAIL_PAGES, type BulkEntryType, type DetailPage } from "@/lib/position-detail-pages";
import { type CarriedOverPositions } from "@/lib/position-trend";
import {
  type AssetDetails,
  type BenefitAllocation,
  type BulkPositionPayload,
  type BulkPositionRowOrder,
  type Position,
  type Snapshot,
  type ValuationFormula,
  buildingTypeOptions,
  categoryLabels,
  foreignCurrencyCategories,
  landCategoryByValue,
  landCategoryOptions,
  loanCategories,
  manualValuationLabel,
  propertyTypeOf,
  realEstateCategories,
  unitRateBaseLabel,
  unitRateCategories,
  valuationFromFormula,
} from "@/lib/portfolio-view";
import { propertyLocationKeys } from "@/lib/property-location";

const extraDetailKeys = ["branchName", "securityType", "businessAssetType", "businessName", "otherAssetType", "contractEndDate", "paymentDueDate", "relatedProperty", "returnTerms", "principalDebtor", "guaranteeExpiryDate"] as const;
type ExtraDetailKey = typeof extraDetailKeys[number];
type BulkField = ExtraDetailKey | "currency" | "category" | "valuationFormula" | "name" | "institution" | "accountType" | "policyNumber" | "insuredPerson" | "benefit" | "recipient" | "prefectureName" | "municipalityName" | "townName" | "aza" | "lotNumber" | "houseNumber" | "propertyAddress" | "landCategory" | "buildingType" | "floorArea" | "quantity" | "unitPrice" | "landArea" | "roadsideValue" | "fixedAssetTaxValue" | "multiplier" | "adjustmentRate" | "ownershipNumerator" | "ownershipDenominator" | "originalAmount" | "repaymentDueDate" | "interestRate" | "collateral" | "note";
type BulkRow = Record<BulkField, string> & { id: number; positionId: number | null; recipientFamilyMemberId?: number; error: string; errorFields: BulkField[]; benefitAllocations: BulkBenefitDraft[] };
/**
 * conditional は「どの方式のときに使う欄か」。見出しの札と、使わない方式で無効にした欄の説明にそのまま出す。
 * legalHeirMark は受取人欄に出す印。非課税枠は法定相続人が受け取る分にしか効かないので、選んだその場で当否を見せる。
 */
type BulkColumn = { key: BulkField; label: string; numeric?: boolean; required?: boolean; conditional?: string; kind?: "category" | "formula" | "landCategory" | "buildingType" | "person" | "date" | "prefecture"; legalHeirMark?: boolean; width?: string; options?: Record<string, string> };
const bulkRowNumberWidth = 68;
const bulkValueWidth = 128;
const bulkActionWidth = 196;
const propertyActionWidth = 124;
const propertyColumnWeights = [109, 109, 105, 124, 110, 100, 88, 94, 161];

function bulkColumnWidth(column: BulkColumn) {
  if (column.kind === "formula") return Math.max(140, Number.parseInt(column.width ?? "0", 10));
  if (column.width) return Number.parseInt(column.width, 10);
  if (column.kind === "date" || column.numeric) return 140;
  return 160;
}

const bulkEntryTypeLabels: Record<string, string> = { ...categoryLabels, DEPOSIT: "現金・預貯金", LAND: "土地", BUILDING: "建物" };
const bulkLiabilityTypes = new Set(DETAIL_PAGES.filter((page) => page.section !== "ASSET").map((page) => page.category));
const bulkForeignCurrencyTypes = new Set(foreignCurrencyCategories);
const benefitEntryTypes = new Set(["INSURANCE", "RETIREMENT_ALLOWANCE"]);
const currencyColumn: BulkColumn = { key: "currency", label: "通貨", width: "90px" };

const bulkNumberOrNull = (value: string) => value ? Number(value.replace(/,/g, "")) : null;
/** 保存時に組み立てる assetDetails。空欄の数値欄は null で送るので、AssetDetails より緩い。 */
type BulkAssetDetails = { [K in keyof AssetDetails]: AssetDetails[K] | null };
/** 表の受取人欄（1列）を、個別モーダルと同じ受取人ごとの分数へ直す。取り分は常に 1/1。 */
const soleAllocation = (recipient: string, familyMemberId?: number): BenefitAllocation[] => [{ recipient: recipient.trim(), ...(familyMemberId ? { familyMemberId } : {}), numerator: 1, denominator: 1 }];

/**
 * 算式を持たず金額を直接入れるだけの科目（生命保険・退職金・貸付金）。
 * 列・必須項目・保存内容の違いをここだけに持たせ、表側に科目ごとの分岐を増やさない。
 * 生命保険は個別モーダルと同じく保険会社名を名称として保存する。
 */
type SimpleEntryType = "INSURANCE" | "INSURANCE_RIGHTS" | "PERSONAL_ANNUITY" | "RETIREMENT_ALLOWANCE" | "LOAN_RECEIVABLE";
const simpleEntryConfigs: Record<SimpleEntryType, {
  nameFrom: BulkField;
  columns: BulkColumn[];
  required: BulkField[];
  details: (row: BulkRow) => BulkAssetDetails;
}> = {
  INSURANCE: {
    nameFrom: "institution",
    required: ["institution", "originalAmount"],
    columns: [
      { key: "institution", label: "保険会社", required: true, width: "170px" },
      { key: "policyNumber", label: "証券番号", width: "130px" },
      { key: "insuredPerson", label: "被保険者", kind: "person", width: "130px" },
      { key: "currency", label: "通貨", width: "90px" },
      { key: "originalAmount", label: "解約返戻金（円）", numeric: true, required: true, width: "170px" },
      { key: "benefit", label: "死亡保険金（円）", numeric: true, width: "140px" },
      { key: "recipient", label: "受取人", kind: "person", legalHeirMark: true, width: "150px" },
      { key: "note", label: "メモ", width: "150px" },
    ],
    details: (row) => ({ policyNumber: row.policyNumber.trim(), insuredPerson: row.insuredPerson.trim(), beneficiary: row.recipient.trim(), deathBenefit: bulkNumberOrNull(row.benefit), benefitAllocations: row.benefitAllocations.length > 1 ? benefitValues(row.benefitAllocations) : soleAllocation(row.recipient, row.recipientFamilyMemberId) }),
  },
  // 生命保険契約に関する権利は保険事故が起きていないので、死亡保険金と受取人の列を持たない。
  INSURANCE_RIGHTS: {
    nameFrom: "institution",
    required: ["institution", "originalAmount"],
    columns: [
      { key: "institution", label: "保険会社", required: true, width: "170px" },
      { key: "policyNumber", label: "証券番号", width: "130px" },
      { key: "insuredPerson", label: "被保険者", kind: "person", width: "150px" },
      currencyColumn,
      { key: "originalAmount", label: "解約返戻金（円）", numeric: true, required: true, width: "170px" },
      { key: "note", label: "メモ", width: "200px" },
    ],
    details: (row) => ({ policyNumber: row.policyNumber.trim(), insuredPerson: row.insuredPerson.trim() }),
  },
  PERSONAL_ANNUITY: {
    nameFrom: "name",
    required: ["name", "originalAmount"],
    columns: [
      { key: "name", label: "契約名", required: true, width: "170px" },
      { key: "institution", label: "保険会社・取扱機関", width: "170px" },
      { key: "policyNumber", label: "証券・契約番号", width: "150px" },
      currencyColumn,
      { key: "originalAmount", label: "評価額（円）", numeric: true, required: true, width: "140px" },
      { key: "note", label: "メモ", width: "170px" },
    ],
    details: (row) => ({ policyNumber: row.policyNumber.trim() }),
  },
  RETIREMENT_ALLOWANCE: {
    nameFrom: "name",
    required: ["institution", "originalAmount"],
    columns: [
      // 通貨の列を足した分、勤務先を詰めて 1,400px の画面で横スクロールを出さない。
      { key: "institution", label: "勤務先", required: true, width: "160px" },
      { key: "name", label: "制度名・契約名", width: "150px" },
      currencyColumn,
      { key: "originalAmount", label: "解約手当金（円）", numeric: true, required: true, width: "140px" },
      { key: "benefit", label: "死亡退職金（円）", numeric: true, width: "140px" },
      { key: "recipient", label: "受取人", kind: "person", legalHeirMark: true, width: "150px" },
      { key: "note", label: "メモ", width: "150px" },
    ],
    details: (row) => ({ retirementRecipient: row.recipient.trim(), retirementAllowance: bulkNumberOrNull(row.benefit), benefitAllocations: row.benefitAllocations.length > 1 ? benefitValues(row.benefitAllocations) : soleAllocation(row.recipient, row.recipientFamilyMemberId) }),
  },
  LOAN_RECEIVABLE: {
    nameFrom: "name",
    required: ["name", "originalAmount"],
    columns: [
      { key: "name", label: "名称", required: true, width: "200px" },
      { key: "institution", label: "貸付先", width: "180px" },
      { key: "repaymentDueDate", label: "返済期限", kind: "date", width: "132px" },
      { key: "interestRate", label: "利率（年％）", numeric: true, width: "104px" },
      { key: "collateral", label: "担保", width: "180px" },
      { key: "originalAmount", label: "貸付金残高（円）", numeric: true, required: true, width: "150px" },
      { key: "note", label: "メモ", width: "200px" },
    ],
    details: (row) => ({
      ...(row.repaymentDueDate.trim() ? { repaymentDueDate: row.repaymentDueDate.trim() } : {}),
      ...(row.interestRate.trim() ? { interestRate: Number(row.interestRate.replace(/,/g, "")) } : {}),
      ...(row.collateral.trim() ? { collateral: row.collateral.trim() } : {}),
    }),
  },
};
const simpleEntryConfigOf = (type: BulkEntryType) => simpleEntryConfigs[type as SimpleEntryType] ?? null;
const liabilityFields: Partial<Record<BulkEntryType, BulkColumn[]>> = {
  LEASE_OBLIGATION: [{ key: "contractEndDate", label: "契約終了日", kind: "date" }],
  ACCOUNTS_PAYABLE: [{ key: "paymentDueDate", label: "支払期限", kind: "date" }],
  FUNERAL_EXPENSES: [{ key: "paymentDueDate", label: "支払期限", kind: "date" }],
  DEPOSITS_RECEIVED: [{ key: "relatedProperty", label: "対象物件" }, { key: "returnTerms", label: "返還条件" }],
  GUARANTEE: [{ key: "principalDebtor", label: "主債務者" }, { key: "guaranteeExpiryDate", label: "保証期限", kind: "date" }],
};
const liabilityInstitutionLabels: Partial<Record<BulkEntryType, string>> = {
  LEASE_OBLIGATION: "リース会社", ACCOUNTS_PAYABLE: "支払先", FUNERAL_EXPENSES: "支払先", DEPOSITS_RECEIVED: "預り先（賃借人など）",
};
const loanTermColumns = simpleEntryConfigs.LOAN_RECEIVABLE.columns.filter(({ key }) => ["repaymentDueDate", "interestRate", "collateral"].includes(key));
const ownedFieldsForAdditionalType = (type: BulkEntryType): BulkField[] =>
  loanCategories.includes(type) ? loanTermColumns.map(({ key }) => key)
    : type === "BUSINESS_ASSETS" ? ["businessAssetType", "businessName"]
    : type === "COLLECTIBLES" ? ["otherAssetType"]
    : (liabilityFields[type] ?? []).map(({ key }) => key);
/**
 * 表が列として持っている assetDetails のキー。保存ではこれだけを入れ替え、
 * 列の無い項目（証券種類・小規模宅地等の特例・保険種類など）は登録済みの値をそのまま残す。
 * 以前は assetDetails をまるごと作り直していたので、1行も触らずに保存しただけで
 * それらが消えていた（登録済みの行は編集の有無に関わらず全件送られるため）。
 */
/** 所在の列が持つキー。市区町村コードは保存時に名前から付け直すので、表の持ち物として入れ替える。 */
const propertyLocationDetailKeys = ["municipalityCode", ...propertyLocationKeys, "propertyAddress"] as const satisfies ReadonlyArray<keyof AssetDetails>;
const ownedDetailKeys: Partial<Record<BulkEntryType, Array<keyof AssetDetails>>> = {
  DEPOSIT: ["accountType", "branchName"],
  SECURITIES: ["securityType"],
  PRIVATE_SHARES: ["shareClass"],
  LAND: ["propertyType", ...propertyLocationDetailKeys, "landCategory"],
  BUILDING: ["propertyType", ...propertyLocationDetailKeys, "buildingType", "floorArea"],
  INSURANCE: ["policyNumber", "insuredPerson", "beneficiary", "deathBenefit", "benefitAllocations"],
  INSURANCE_RIGHTS: ["policyNumber", "insuredPerson"],
  PERSONAL_ANNUITY: ["policyNumber"],
  RETIREMENT_ALLOWANCE: ["retirementRecipient", "retirementAllowance", "benefitAllocations"],
  LOAN_RECEIVABLE: ["repaymentDueDate", "interestRate", "collateral"],
};
/** 預金種類。貼り付け時のラベル照合にも使うので、選択肢と同じ並びを1箇所で持つ。 */
/**
 * 方式セレクトの表示名。以前は「路」「倍」「直」の1文字で、何を選んでいるか読めなかった。
 * 貼り付け時のラベル照合にも使う（正式名称の「路線価方式」なども別途受け付ける）。
 */
const bulkFormulaLabels: Partial<Record<ValuationFormula, string>> = { STOCK: "単価×株数", UNIT_RATE: "調整率で計算", LAND_ROADSIDE: "路線価", LAND_MULTIPLIER: "倍率", BUILDING: "固定資産税", MANUAL: "直接入力" };
const bulkFormulaOptions = (entryType: BulkEntryType): ValuationFormula[] => entryType === "LAND" ? ["LAND_ROADSIDE", "LAND_MULTIPLIER", "MANUAL"]
  : entryType === "BUILDING" ? ["BUILDING", "MANUAL"]
    : unitRateCategories.includes(entryType) ? ["UNIT_RATE", "MANUAL"]
    : ["STOCK", "MANUAL"];

function createBulkRow(id: number, positionId: number | null = null): BulkRow {
  return {
    id, positionId, error: "", errorFields: [], benefitAllocations: [], currency: "JPY", category: "REAL_ESTATE", valuationFormula: "STOCK", name: "", institution: "",
    accountType: "", policyNumber: "", insuredPerson: "", benefit: "", recipient: "",
    prefectureName: "", municipalityName: "", townName: "", aza: "", lotNumber: "", houseNumber: "", propertyAddress: "", landCategory: "", buildingType: "",
    floorArea: "", quantity: "", unitPrice: "", landArea: "", roadsideValue: "", fixedAssetTaxValue: "", multiplier: "1.0",
    adjustmentRate: "1.0", ownershipNumerator: "1", ownershipDenominator: "1", originalAmount: "",
    repaymentDueDate: "", interestRate: "", collateral: "", note: "",
    branchName: "", securityType: "", businessAssetType: "", businessName: "", otherAssetType: "", contractEndDate: "", paymentDueDate: "", relatedProperty: "", returnTerms: "", principalDebtor: "", guaranteeExpiryDate: "",
  };
}

function bulkEntryTypeForPosition(position: Position): BulkEntryType | null {
  const type = (position.category === "LOAN" ? "LOAN_OTHER" : position.category) as BulkEntryType;
  if (position.currency !== "JPY" && !bulkForeignCurrencyTypes.has(type)) return null;
  if (position.side === "LIABILITY") return bulkLiabilityTypes.has(type) && position.valuationFormula === "MANUAL" ? type : null;
  if (unitRateCategories.includes(type)) return ["UNIT_RATE", "MANUAL"].includes(position.valuationFormula) ? type : null;
  if (position.category === "DEPOSIT") return position.valuationFormula === "MANUAL" ? "DEPOSIT" : null;
  if (simpleEntryConfigOf(position.category as BulkEntryType)) {
    return position.valuationFormula === "MANUAL" ? type : null;
  }
  if (position.category === "SECURITIES" && ["STOCK", "MANUAL"].includes(position.valuationFormula)) return "SECURITIES";
  if (position.category === "PRIVATE_SHARES" && ["STOCK", "MANUAL"].includes(position.valuationFormula)) return "PRIVATE_SHARES";
  const propertyType = propertyTypeOf(position);
  if (propertyType === null) return null;
  if (propertyType === "BUILDING" && !["LAND_ROADSIDE", "LAND_MULTIPLIER"].includes(position.valuationFormula)) return "BUILDING";
  if (propertyType === "LAND" && position.valuationFormula !== "BUILDING") return "LAND";
  return null;
}

function bulkNumber(value: number | null | undefined, maxFractionDigits = 2) {
  return value === null || value === undefined ? "" : formatCommaNumberInput(String(value), maxFractionDigits);
}

const bulkMunicipalityListId = "bulk-municipality-options";
const bulkPrefectureListId = "bulk-prefecture-options";
const municipalityWarning = (name: string) => municipalityHintFor(name).text || undefined;

function bulkLocationFields(details: AssetDetails) {
  const { location } = propertyLocationOf(details);
  return {
    prefectureName: location.prefectureName, municipalityName: location.municipalityName, townName: location.townName, aza: location.aza,
    lotNumber: location.lotNumber, houseNumber: location.houseNumber, propertyAddress: location.source,
  };
}

function bulkRowFromPosition(position: Position): BulkRow {
  const details = position.assetDetails ?? {};
  const [fallbackNumerator, fallbackDenominator] = decimalToFraction(position.ownershipShare);
  return {
    ...createBulkRow(position.id, position.id),
    category: position.category,
    currency: position.currency,
    valuationFormula: position.valuationFormula,
    name: position.name,
    institution: position.category === "PRIVATE_SHARES" ? details.shareClass ?? position.institution : position.institution,
    accountType: assetDetailLabel("accountType", details.accountType ?? ""),
    policyNumber: details.policyNumber ?? "",
    insuredPerson: details.insuredPerson ?? "",
    benefit: bulkNumber(details.deathBenefit ?? details.retirementAllowance),
    recipient: details.benefitAllocations?.[0]?.recipient ?? details.beneficiary ?? details.retirementRecipient ?? "",
    recipientFamilyMemberId: details.benefitAllocations?.[0]?.familyMemberId,
    benefitAllocations: benefitEntryTypes.has(position.category) ? benefitDrafts(details.benefitAllocations ?? []) : [],
    // 所在を構造で保存していない古い明細は、原文から分けた案を入れておく（触らなければ保存されない）
    ...bulkLocationFields(details),
    landCategory: details.landCategory ?? "",
    buildingType: details.buildingType ?? "",
    floorArea: bulkNumber(details.floorArea),
    quantity: bulkNumber(position.valuationQuantity, 6),
    unitPrice: bulkNumber(position.valuationUnitPrice),
    landArea: bulkNumber(position.landArea, 6),
    roadsideValue: bulkNumber(position.roadsideValue),
    fixedAssetTaxValue: bulkNumber(position.fixedAssetTaxValue),
    multiplier: bulkNumber(position.valuationMultiplier) || "1.0",
    adjustmentRate: bulkNumber(position.adjustmentRate) || "1.0",
    ownershipNumerator: bulkNumber(position.ownershipNumerator ?? fallbackNumerator, 0),
    ownershipDenominator: bulkNumber(position.ownershipDenominator ?? fallbackDenominator, 0),
    originalAmount: bulkNumber(position.originalAmount),
    repaymentDueDate: details.repaymentDueDate ?? "",
    interestRate: bulkNumber(details.interestRate, 4),
    collateral: details.collateral ?? "",
    ...Object.fromEntries(extraDetailKeys.map((key) => [key, details[key] ?? ""])),
    note: position.note,
  };
}

function editableBulkPositions(snapshot: Snapshot, entryType: BulkEntryType) {
  return snapshot.positions.filter((position) => bulkEntryTypeForPosition(position) === entryType);
}

function createEmptyRow(id: number, entryType: BulkEntryType, propertyCategory?: string) {
  return {
    ...createBulkRow(id),
    category: propertyCategory ?? "REAL_ESTATE",
    valuationFormula: bulkLiabilityTypes.has(entryType) || entryType === "DEPOSIT" || simpleEntryConfigOf(entryType) ? "MANUAL" : bulkFormulaOptions(entryType)[0],
  };
}

function initialRows(snapshot: Snapshot, entryType: BulkEntryType, propertyCategory?: string) {
  const existingRows = editableBulkPositions(snapshot, entryType).map(bulkRowFromPosition);
  const nextId = Math.max(0, ...existingRows.map((row) => row.id)) + 1;
  return [...existingRows, createEmptyRow(nextId, entryType, propertyCategory)];
}

/** 既定値を持つ列。行を1つ足しただけで埋まるので、入力の有無を見るときは外す。 */
const bulkDefaultedFields = new Set<BulkField>(["currency", "category", "valuationFormula", "multiplier", "adjustmentRate", "ownershipNumerator", "ownershipDenominator"]);
/** 入力の有無を見る列。列を足したときに書き漏らさないよう、行の形から引いて作る。 */
const bulkTouchableFields = (Object.keys(createBulkRow(0)) as Array<keyof BulkRow>)
  .filter((key): key is BulkField => !["id", "positionId", "error", "errorFields", "benefitAllocations"].includes(key) && !bulkDefaultedFields.has(key as BulkField));
/**
 * 保存対象になる新規行かどうか。フッターの件数・タブの印・保存の対象で同じ判定を使う。
 * 以前は名称・金融機関・所在地の3つしか見ておらず、保存側はさらに別の条件を持っていたので、
 * 金額だけ入れた行は「新規0件」と出るのに検証でエラーになり、単価・面積・床面積・証券番号・
 * 被保険者・受取人・メモだけを入れた行は何も言わずに捨てられていた。
 */
const bulkRowIsFilledNew = (row: BulkRow) => row.positionId === null && (row.currency !== "JPY" || bulkTouchableFields.some((field) => row[field].trim()) || row.benefitAllocations.length > 1);
/** 行の内容だけを比べるための文字列。id と検証結果は保存内容と関係しないので落とす。 */
const bulkRowContent = (row: BulkRow) => JSON.stringify({ ...row, id: 0, error: "", errorFields: [] });
const isOrderableRow = (row: BulkRow) => row.positionId !== null || bulkRowIsFilledNew(row);


export function BulkPositionModal({ snapshot, initialPage, carriedOver, people, familyMembers = [], legalHeirNames, onClose, onSubmit, saving, currencyCodes = positionCurrencies, onOpenFxSettings }: {
  snapshot: Snapshot;
  initialPage?: DetailPage;
  /** 前の年度と金額が同じ明細。触っていない行の状態を「前年のまま」と出す。 */
  carriedOver?: CarriedOverPositions | null;
  /** 被保険者・受取人の選択肢。本人と親族関係タブの登録者。 */
  people: string[];
  familyMembers?: BenefitMember[];
  /** 受取人が非課税枠の対象かを判定するための法定相続人の氏名。 */
  legalHeirNames: ReadonlySet<string>;
  onClose: () => void;
  onSubmit: (positions: BulkPositionPayload[], rowOrders: BulkPositionRowOrder[]) => Promise<boolean>;
  saving: boolean;
  currencyCodes?: string[]; onOpenFxSettings?: () => void;
}) {
  const entryCounts = useMemo(() => Object.fromEntries(bulkEntryTypes.map((type) => [type, editableBulkPositions(snapshot, type).length])) as Record<BulkEntryType, number>, [snapshot]);
  /** 所在を原文から分けた案で開いた行の数（土地・建物）。案のまま他の欄を直して保存すると案も保存されるので知らせる。 */
  const inferredLocationCounts = useMemo(() => Object.fromEntries((["LAND", "BUILDING"] as const).map((type) => [type,
    editableBulkPositions(snapshot, type).filter((position) => propertyLocationOf(position.assetDetails).inferred).length])) as Record<"LAND" | "BUILDING", number>, [snapshot]);
  const initialPropertyCategory = initialPage?.propertyType ? initialPage.category : undefined;
  /** 開いた直後の行。タブに「未保存の編集」を出すため、比較の基準として持っておく。 */
  const initialRowsByType = useMemo(() => Object.fromEntries(
    bulkEntryTypes.map((type) => [type, initialRows(snapshot, type, initialPropertyCategory)]),
  ) as Record<BulkEntryType, BulkRow[]>, [snapshot, initialPropertyCategory]);
  const initialEntryType = (initialPage && bulkEntryTypeForPage(initialPage)) ?? bulkEntryTypes.find((type) => entryCounts[type] > 0) ?? "SECURITIES";
  const [entryType, setEntryType] = useState<BulkEntryType>(initialEntryType);
  const [rowsByType, setRowsByType] = useState<Record<BulkEntryType, BulkRow[]>>(initialRowsByType);
  const [formError, setFormError] = useState("");
  const [movedRow, setMovedRow] = useState<{ id: number; from: number; to: number } | null>(null);
  const [addedRowId, setAddedRowId] = useState<number | null>(null);
  const [expandedRecipientRow, setExpandedRecipientRow] = useState<string | null>(null);
  const [prefectureQuery, setPrefectureQuery] = useState("");
  const rows = rowsByType[entryType];
  const rowReorder = useBulkRowReorder(rows.filter(isOrderableRow).map((row) => row.id), saving, (id, target) => {
    const change = reorderBulkRows(rows, isOrderableRow, id, target);
    if (!change) return;
    setRows(() => change.next);
    setMovedRow({ id, from: change.from, to: change.to });
  });
  const isDeposit = entryType === "DEPOSIT";
  const isStock = ["SECURITIES", "PRIVATE_SHARES"].includes(entryType);
  const isLand = entryType === "LAND";
  const isBuilding = entryType === "BUILDING";
  const isRealEstate = isLand || isBuilding;
  const isUnitRate = unitRateCategories.includes(entryType);
  const hasRecipients = benefitEntryTypes.has(entryType);
  const hasCurrency = bulkForeignCurrencyTypes.has(entryType);
  const simpleConfig = simpleEntryConfigOf(entryType);
  /**
   * 保存の対象になる行。登録済みは開いたときから内容が変わった行だけ、新規は入力のある行だけ。
   * 以前は登録済みの行を編集の有無に関わらず全件送っていたので、1行も触らずに保存しただけで
   * 全件が更新され、表に列の無い項目を失う経路になっていた。
   * タブを切り替えても入力は残り一緒に保存されるので、見えていない種類の分も数える。
   */
  const savedRowsByType = useMemo(() => Object.fromEntries(bulkEntryTypes.map((type) => {
    const initialContents = new Map(initialRowsByType[type].map((row) => [row.positionId, bulkRowContent(row)]));
    return [type, rowsByType[type].filter((row) => row.positionId === null
      ? bulkRowIsFilledNew(row)
      : initialContents.get(row.positionId) !== bulkRowContent(row))];
  })) as Record<BulkEntryType, BulkRow[]>, [initialRowsByType, rowsByType]);
  const editedCounts = useMemo(() => Object.fromEntries(
    bulkEntryTypes.map((type) => [type, savedRowsByType[type].length]),
  ) as Record<BulkEntryType, number>, [savedRowsByType]);
  const savedRows = bulkEntryTypes.flatMap((type) => savedRowsByType[type]);
  const reorderedSheets = bulkEntryTypes.flatMap((type) => {
    const previousIds = initialRowsByType[type].flatMap((row) => row.positionId === null ? [] : [row.positionId]);
    const orderedRows = rowsByType[type].filter(isOrderableRow);
    const changed = previousIds.some((id, index) => orderedRows[index]?.positionId !== id);
    return changed ? [{ type, previousIds, orderedRows }] : [];
  });
  const savedExistingCount = savedRows.filter((row) => row.positionId !== null).length;
  const savedNewCount = savedRows.length - savedExistingCount;
  /**
   * 開いたときのフォーカスは表の先頭ではなく、いま開いている種類のタブへ移す。
   * まずどの種類を編集しているかが分かるようにする。
   * 保存対象の行があるときは、Escape・×・キャンセルのどれで閉じても確認を挟む。
   * 以前は Escape だけ止めていて、×とキャンセルは確認なしに捨てていた。
   */
  const { dialogRef, onKeyDown, requestClose, closeConfirm } = useModalDialog<HTMLDivElement>({
    initialFocus: ".bulk-entry-tab.is-active",
    onClose,
    busy: saving,
    isDirty: () => savedRows.length > 0 || reorderedSheets.length > 0,
  });
  useEffect(() => {
    if (!movedRow) return;
    const numberCell = dialogRef.current?.querySelector<HTMLElement>(".is-moved-row .bulk-row-number");
    const nextControl = numberCell?.querySelector<HTMLButtonElement>("button:enabled") ?? numberCell;
    nextControl?.focus({ preventScroll: true });
  }, [dialogRef, movedRow]);
  useEffect(() => {
    if (addedRowId === null) return;
    dialogRef.current?.querySelector<HTMLElement>(`[data-row-id="${addedRowId}"]:enabled`)?.focus();
  }, [dialogRef, addedRowId]);
  const errorCounts = useMemo(() => Object.fromEntries(
    bulkEntryTypes.map((type) => [type, rowsByType[type].filter((row) => row.error).length]),
  ) as Record<BulkEntryType, number>, [rowsByType]);

  const columns = useMemo<BulkColumn[]>(() => {
    if (simpleConfig) return simpleConfig.columns;
    if (bulkLiabilityTypes.has(entryType)) return [
      { key: "name", label: "名称", required: true, width: "180px" },
      { key: "institution", label: liabilityInstitutionLabels[entryType] ?? "金融機関・債権者", width: "170px" },
      ...(loanCategories.includes(entryType) ? loanTermColumns : liabilityFields[entryType] ?? []),
      { key: "originalAmount", label: `${manualValuationLabel(entryType)}（円）`, numeric: true, required: true, width: "140px" },
      { key: "note", label: "メモ", width: "170px" },
    ];
    if (isUnitRate) return [
      { key: "name", label: entryType === "COLLECTIBLES" ? "資産名" : "名称", required: true, width: "160px" },
      { key: entryType === "COLLECTIBLES" ? "otherAssetType" : "businessAssetType", label: "資産種類", options: entryType === "COLLECTIBLES" ? assetDetailTypeOptions.otherAssetType : assetDetailTypeOptions.businessAssetType },
      ...(entryType === "BUSINESS_ASSETS" ? [
        { key: "institution", label: "保管・所在場所" }, { key: "businessName", label: "事業名" }, currencyColumn,
      ] satisfies BulkColumn[] : []),
      { key: "valuationFormula", label: "方式", required: true, kind: "formula", width: "120px" },
      { key: "unitPrice", label: `${unitRateBaseLabel(entryType)}（円）`, numeric: true, conditional: "調整率で計算" },
      { key: "adjustmentRate", label: "調整率", numeric: true, conditional: "調整率で計算" },
      { key: "originalAmount", label: "直接入力額（円）", numeric: true, conditional: "直接入力" },
      { key: "note", label: "メモ", width: "170px" },
    ];
    // 預金は常に直接入力なので方式列を出さない。
    // 金額はどの種類も円単位。以前は不動産だけ千円単位で、1件ずつの入力画面（円単位）と桁が食い違っていた。
    if (isDeposit) return [
      { key: "accountType", label: "預金種類", width: "140px" },
      { key: "institution", label: "金融機関", width: "150px" },
      { key: "branchName", label: "支店", width: "130px" },
      currencyColumn,
      { key: "originalAmount", label: "残高（円）", numeric: true, required: true, width: "130px" },
      { key: "note", label: "メモ", width: "170px" },
    ];
    if (isStock) return [
      ...(entryType === "PRIVATE_SHARES" ? [{ key: "name" as const, label: "会社名", required: true, width: "190px" }] : [
        { key: "name", label: "銘柄", width: "170px" },
        { key: "securityType", label: "証券種類", options: assetDetailTypeOptions.securityType, width: "145px" },
      ] satisfies BulkColumn[]),
      { key: "institution", label: entryType === "PRIVATE_SHARES" ? "株式種類" : "証券会社", width: "150px" },
      ...(entryType === "SECURITIES" ? [currencyColumn] : []),
      { key: "valuationFormula", label: "方式", required: true, kind: "formula", width: "104px" },
      { key: "unitPrice", label: "単価（円）", numeric: true, conditional: "単価×株数", width: "130px" },
      { key: "quantity", label: "株数・口数", numeric: true, conditional: "単価×株数", width: "130px" },
      { key: "adjustmentRate", label: "調整率", numeric: true, conditional: "単価×株数", width: "90px" },
      { key: "originalAmount", label: "直接入力額（円）", numeric: true, conditional: "直接入力", width: "130px" },
      { key: "note", label: "メモ", width: "170px" },
    ];
    const basic: BulkColumn[] = [
      { key: "category", label: "科目", required: true, kind: "category", width: "132px" },
      { key: "name", label: "用途", required: true, width: "120px" },
      { key: "prefectureName", label: "県", kind: "prefecture", width: "104px" },
      { key: "municipalityName", label: "市区町村", width: "136px" },
      { key: "townName", label: "大字", width: "112px" },
      { key: "aza", label: "小字・丁目", width: "80px" },
      { key: "lotNumber", label: "番地", width: "88px" },
      ...(isBuilding ? [{ key: "houseNumber", label: "家屋番号", width: "88px" } satisfies BulkColumn] : []),
    ];
    if (isLand) {
      basic.push(
        { key: "landCategory", label: "地目", kind: "landCategory", width: "104px" },
        { key: "landArea", label: "面積（㎡）", numeric: true, width: "84px" },
        { key: "valuationFormula", label: "方式", required: true, kind: "formula", width: "96px" },
        { key: "roadsideValue", label: "路線価（円/㎡）", numeric: true, conditional: "路線価", width: "104px" },
        { key: "fixedAssetTaxValue", label: "固定資産税評価額（円）", numeric: true, width: "124px" },
        { key: "multiplier", label: "倍率", numeric: true, conditional: "倍率", width: "64px" },
      );
    } else {
      basic.push(
        { key: "buildingType", label: "建物種類", kind: "buildingType", width: "104px" },
        { key: "floorArea", label: "床面積（㎡）", numeric: true, width: "84px" },
        { key: "valuationFormula", label: "方式", required: true, kind: "formula", width: "112px" },
        { key: "fixedAssetTaxValue", label: "固定資産税評価額（円）", numeric: true, width: "124px" },
        { key: "multiplier", label: "倍率", numeric: true, conditional: "固定資産税", width: "64px" },
      );
    }
    basic.push(
      { key: "adjustmentRate", label: "調整率", numeric: true, conditional: "直接入力以外", width: "64px" },
      { key: "ownershipNumerator", label: "持分子", numeric: true, required: true, width: "60px" },
      { key: "ownershipDenominator", label: "持分母", numeric: true, required: true, width: "60px" },
      { key: "originalAmount", label: "直接入力額（円）", numeric: true, conditional: "直接入力", width: "124px" },
    );
    const order: BulkField[] = ["category", "name", "prefectureName", "municipalityName", "townName", "aza", "lotNumber", "houseNumber", "landCategory", "buildingType", "landArea", "floorArea", "ownershipNumerator", "ownershipDenominator", "valuationFormula", "roadsideValue", "fixedAssetTaxValue", "multiplier", "adjustmentRate", "originalAmount"];
    return basic.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }, [entryType, isBuilding, isDeposit, isLand, isStock, isUnitRate, simpleConfig]);

  const propertyIdentityCount = isLand ? 7 : 8;
  const minimumTableWidth = columns.reduce((width, column) => width + bulkColumnWidth(column), bulkRowNumberWidth + bulkValueWidth + bulkActionWidth);

  function changeEntryType(nextType: BulkEntryType) {
    if (nextType !== entryType) {
      rowReorder.cancel();
      setMovedRow(null);
    }
    setEntryType(nextType);
    setFormError("");
  }

  /** タブ間の移動。←→ で隣、Home/End で端へ。roving tabindex なのでフォーカスも移す。 */
  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0 && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const current = bulkEntryTypes.indexOf(entryType);
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? bulkEntryTypes.length - 1
        : (current + step + bulkEntryTypes.length) % bulkEntryTypes.length;
    const nextType = bulkEntryTypes[nextIndex];
    if (!nextType) return;
    changeEntryType(nextType);
    document.getElementById(`bulk-entry-tab-${nextType}`)?.focus();
  }

  function setRows(updater: (currentRows: BulkRow[]) => BulkRow[]) {
    setRowsByType((current) => ({ ...current, [entryType]: updater(current[entryType]) }));
  }

  function updateRow(rowId: number, key: BulkField, rawValue: string, numeric = false) {
    const fractionDigits = ["quantity", "landArea"].includes(key) ? 6 : key === "interestRate" ? 4 : 2;
    const value = numeric ? formatCommaNumberInput(rawValue, fractionDigits) : rawValue;
    setRows((currentRows) => currentRows.map((row) => row.id === rowId ? { ...row, [key]: value, ...(key === "recipient" ? { benefitAllocations: [], recipientFamilyMemberId: undefined } : {}), error: "", errorFields: row.errorFields.filter((field) => field !== key) } : row));
  }

  function updateRecipients(rowId: number, drafts: BulkBenefitDraft[]) {
    setRows((current) => current.map((row) => row.id === rowId ? { ...row, benefitAllocations: drafts, recipient: drafts[0]?.recipient ?? "", recipientFamilyMemberId: drafts[0]?.familyMemberId, error: "", errorFields: row.errorFields.filter((field) => field !== "recipient") } : row));
  }

  function fieldIsDisabled(row: BulkRow, key: BulkField) {
    if (simpleConfig) return false;
    const rowFormula = row.valuationFormula as ValuationFormula;
    if (isStock || isUnitRate) {
      if (key === "originalAmount") return rowFormula !== "MANUAL";
      if (["quantity", "unitPrice", "adjustmentRate"].includes(key)) return rowFormula === "MANUAL";
      return false;
    }
    if (!isRealEstate) return false;
    if (key === "originalAmount") return rowFormula !== "MANUAL";
    if (key === "adjustmentRate") return rowFormula === "MANUAL";
    if (key === "roadsideValue") return rowFormula !== "LAND_ROADSIDE";
    if (key === "multiplier") return !["LAND_MULTIPLIER", "BUILDING"].includes(rowFormula);
    return false;
  }

  function requiredFieldsForRow(row: BulkRow, targetType: BulkEntryType = entryType): BulkField[] {
    const targetSimpleConfig = simpleEntryConfigOf(targetType);
    if (targetSimpleConfig) return targetSimpleConfig.required;
    if (targetType === "DEPOSIT") return ["originalAmount"];
    if (bulkLiabilityTypes.has(targetType)) return ["name", "originalAmount"];
    if (unitRateCategories.includes(targetType)) return ["name", ...(row.valuationFormula === "MANUAL" ? ["originalAmount" as const] : ["unitPrice" as const, "adjustmentRate" as const])];
    const targetIsStock = ["SECURITIES", "PRIVATE_SHARES"].includes(targetType);
    if (targetIsStock) return [...(targetType === "PRIVATE_SHARES" ? ["name" as const] : []), "valuationFormula", ...(row.valuationFormula === "MANUAL" ? ["originalAmount" as const] : ["quantity" as const, "unitPrice" as const, "adjustmentRate" as const])];
    // 所在は「市区町村と地番」か「原文」のどちらかがあればよい。足りないときは原文の欄を指す
    const location: BulkField[] = ["prefectureName", "municipalityName", "lotNumber"];
    const common: BulkField[] = ["category", "name", ...location, "valuationFormula", "ownershipNumerator", "ownershipDenominator"];
    if (row.valuationFormula === "LAND_ROADSIDE") return [...common, "landArea", "roadsideValue", "adjustmentRate"];
    if (["LAND_MULTIPLIER", "BUILDING"].includes(row.valuationFormula)) return [...common, "fixedAssetTaxValue", "multiplier", "adjustmentRate"];
    return [...common, "originalAmount"];
  }

  function addRow(afterId?: number, source?: BulkRow) {
    // 足した行の最初の欄へ移る。途中に入ると、どこへ入ったのかを探すことになるため。
    const nextId = Math.max(0, ...rows.map((row) => row.id)) + 1;
    setAddedRowId(nextId);
    setRows((currentRows) => {
      const nextRow = source
        ? { ...source, id: nextId, positionId: null, error: "", errorFields: [] }
        : createEmptyRow(nextId, entryType, initialPropertyCategory);
      if (afterId === undefined) return [...currentRows, nextRow];
      const index = currentRows.findIndex((row) => row.id === afterId);
      return [...currentRows.slice(0, index + 1), nextRow, ...currentRows.slice(index + 1)];
    });
  }

  function removeRow(rowId: number) {
    const row = rows.find((candidate) => candidate.id === rowId);
    if (row && bulkRowIsFilledNew(row) && !window.confirm("入力した行を削除しますか？")) return;
    if (rowId === movedRow?.id) setMovedRow(null);
    setRows((currentRows) => {
      const remaining = currentRows.filter((row) => row.id !== rowId);
      return remaining.length > 0 ? remaining : [createEmptyRow(rowId, entryType, initialPropertyCategory)];
    });
  }

  /**
   * 行の評価額。算式そのものは明細一覧・個別モーダルと共通の valuationFromFormula に任せ、
   * ここでは算式を持たない科目（預金・生命保険・退職金・貸付金）と直接入力だけを見る。
   * 以前は同じ掛け算をこのファイルにも書いていた（算式の3つ目の写し）。
   */
  function calculatedRowValue(row: BulkRow, targetType: BulkEntryType = entryType) {
    const number = (value: string) => Number(value.replace(/,/g, "")) || 0;
    if (targetType === "DEPOSIT" || simpleEntryConfigOf(targetType)) return number(row.originalAmount);
    return valuationFromFormula(row.valuationFormula as ValuationFormula, {
      valuationQuantity: number(row.quantity), valuationUnitPrice: number(row.unitPrice), adjustmentRate: number(row.adjustmentRate),
      landArea: number(row.landArea), roadsideValue: number(row.roadsideValue),
      fixedAssetTaxValue: number(row.fixedAssetTaxValue), valuationMultiplier: number(row.multiplier),
      ownershipNumerator: number(row.ownershipNumerator), ownershipDenominator: number(row.ownershipDenominator),
    }) ?? number(row.originalAmount);
  }

  function normalizedPastedValue(key: BulkField, value: string) {
    const trimmed = value.trim();
    if (key === "category") {
      // 貼り付けは「居宅」などの表示ラベルで来る。ラベル→科目キーの対応は categoryLabels の逆引きで作る。
      // 科目名を「自宅」から「居宅」へ改めたので、以前のExcelからの貼り付けも受け付けるよう旧名を残す。
      if (trimmed === "自宅") return "HOME_REAL_ESTATE";
      return realEstateCategories.find((key) => categoryLabels[key] === trimmed) ?? trimmed;
    }
    if (key === "valuationFormula") {
      const formulas: Record<string, string> = {
        ...Object.fromEntries(Object.entries(bulkFormulaLabels).map(([formula, label]) => [label, formula])),
        路線価方式: "LAND_ROADSIDE", 倍率方式: "LAND_MULTIPLIER", 固定資産税評価額: "BUILDING", 固定資産税評価額方式: "BUILDING",
        // 株式の算式の並びを「単価×株数」へ改めたので、以前のExcelからの貼り付けも受け付けるよう旧表記を残す。
        "株数×単価": "STOCK",
      };
      return formulas[trimmed] ?? trimmed;
    }
    if (key === "landCategory") {
      const labelWithoutReading = trimmed.replace(/（[^）]*）/g, "");
      const matched = landCategoryOptions.find((option) => option.label === labelWithoutReading);
      return matched?.value ?? trimmed;
    }
    if (key === "buildingType") {
      const labelWithoutReading = trimmed.replace(/（[^）]*）/g, "");
      const matched = buildingTypeOptions.find((option) => option.label === labelWithoutReading);
      return matched?.value ?? trimmed;
    }
    return trimmed;
  }

  function handlePaste(event: ClipboardEvent<HTMLTableSectionElement>) {
    const input = event.target as HTMLInputElement;
    const rowId = Number(input.dataset.rowId);
    const startKey = input.dataset.columnKey as BulkField | undefined;
    const text = event.clipboardData.getData("text/plain");
    if (!rowId || !startKey || (!text.includes("\t") && !text.includes("\n"))) return;
    event.preventDefault();
    const pastedRows = text.replace(/\r/g, "").trimEnd().split("\n").map((line) => line.split("\t"));
    setRows((currentRows) => {
      const startRowIndex = currentRows.findIndex((row) => row.id === rowId);
      const startColumnIndex = columns.findIndex((column) => column.key === startKey);
      const nextRows = [...currentRows];
      while (nextRows.length < startRowIndex + pastedRows.length) nextRows.push(createEmptyRow(Math.max(0, ...nextRows.map((row) => row.id)) + 1, entryType, initialPropertyCategory));
      pastedRows.forEach((cells, rowOffset) => {
        const original = nextRows[startRowIndex + rowOffset];
        if (!original) return;
        const next = { ...original, error: "", errorFields: [] };
        cells.forEach((cell, columnOffset) => {
          const column = columns[startColumnIndex + columnOffset];
          if (!column) return;
          // 表の貼り付けで複数受取人の配分を意図せず1人へ上書きしない。
          if (column.key === "recipient" && original.benefitAllocations.length > 1) return;
          const fractionDigits = ["quantity", "landArea"].includes(column.key) ? 6 : column.key === "interestRate" ? 4 : 2;
          next[column.key] = column.numeric ? formatCommaNumberInput(cell, fractionDigits) : normalizedPastedValue(column.key, cell);
          if (column.key === "recipient") { next.benefitAllocations = []; next.recipientFamilyMemberId = undefined; }
        });
        nextRows[startRowIndex + rowOffset] = next;
      });
      return nextRows;
    });
  }

  function handleTableKeyDown(event: ReactKeyboardEvent<HTMLTableSectionElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input:not(:disabled), select:not(:disabled)"));
    const currentIndex = controls.indexOf(target);
    const nextIndex = currentIndex + (event.shiftKey ? -1 : 1);
    const nextControl = controls[nextIndex];
    if (!nextControl) return;
    event.preventDefault();
    nextControl.focus();
    if (nextControl instanceof HTMLInputElement) nextControl.select();
  }

  async function submitBulk() {
    setFormError("");
    if (savedRows.length === 0 && reorderedSheets.length === 0) {
      setFormError("保存する変更がありません。登録済みの明細を直すか、新しい行を入力してください。");
      return;
    }
    let invalid = false;
    const fieldLabels: Partial<Record<BulkField, string>> = {
      category: "科目", valuationFormula: "方式", name: "名称", prefectureName: "県", municipalityName: "市区町村", lotNumber: "番地", institution: "金融機関等", propertyAddress: "所在・地番の原文（または市区町村と地番）",
      policyNumber: "証券番号", insuredPerson: "被保険者", benefit: "給付金額", recipient: "受取人",
      repaymentDueDate: "返済期限", interestRate: "利率", collateral: "担保",
      quantity: "株数・口数", unitPrice: "単価", landArea: "面積", floorArea: "床面積", roadsideValue: "路線価",
      fixedAssetTaxValue: "固定資産税評価", multiplier: "倍率", adjustmentRate: "調整率",
      ownershipNumerator: "持分子", ownershipDenominator: "持分母", originalAmount: "直接入力額",
    };
    const numericFields = new Set<BulkField>(["quantity", "unitPrice", "landArea", "floorArea", "roadsideValue", "fixedAssetTaxValue", "multiplier", "adjustmentRate", "ownershipNumerator", "ownershipDenominator", "originalAmount", "interestRate"]);
    const checkedRowsByType = Object.fromEntries(bulkEntryTypes.map((type) => [type, rowsByType[type].map((row) => {
      if (!savedRowsByType[type].includes(row)) return { ...row, error: "", errorFields: [] };
      const requiredFields = requiredFieldsForRow(row, type);
      const missingFields = requiredFields.filter((field) => !row[field].trim());
      // 生命保険・退職金・貸付金は列名が科目ごとに違うので、エラー文でも画面の見出しをそのまま使う。
      const simpleColumns = simpleEntryConfigOf(type)?.columns;
      const missing = missingFields.map((field) => bulkLiabilityTypes.has(type) && field === "originalAmount" ? manualValuationLabel(type)
        : type === "DEPOSIT" && field === "originalAmount" ? "残高"
        : ["LAND", "BUILDING"].includes(type) && field === "name" ? "用途"
        : simpleColumns?.find((column) => column.key === field)?.label ?? fieldLabels[field] ?? field);
      const number = (value: string) => Number(value.replace(/,/g, "")) || 0;
      const invalidNumberFields = requiredFields.filter((field) => {
        if (!numericFields.has(field) || !row[field].trim()) return false;
        // 掛け捨て保険など解約返戻金が0円の契約や、株価が0円の自社株も登録できる。
        const allowsZero = (["INSURANCE", "INSURANCE_RIGHTS", "RETIREMENT_ALLOWANCE"].includes(type) && field === "originalAmount") || (type === "PRIVATE_SHARES" && field === "unitPrice");
        return allowsZero ? number(row[field]) < 0 : number(row[field]) <= 0;
      });
      const interestRate = Number(row.interestRate.replace(/,/g, ""));
      if ((type === "LOAN_RECEIVABLE" || loanCategories.includes(type)) && row.interestRate.trim() && (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100)) {
        invalid = true;
        return { ...row, error: "利率は0以上100以下で入力してください。", errorFields: [...missingFields, "interestRate" as BulkField] };
      }
      if (invalidNumberFields.length > 0) {
        invalid = true;
        return { ...row, error: "必須の数値は0より大きい値で入力してください。", errorFields: [...missingFields, ...invalidNumberFields] };
      }
      if (missing.length > 0) {
        invalid = true;
        return { ...row, error: `${missing.join("・")}を入力してください。`, errorFields: missingFields };
      }
      if ((type === "LAND" || type === "BUILDING") && !prefectureNames.some((name) => name === row.prefectureName.trim())) {
        invalid = true;
        return { ...row, error: "都道府県名を候補から選択してください。", errorFields: ["prefectureName" as BulkField] };
      }
      const allocationError = benefitEntryTypes.has(type) ? benefitDraftError(row.benefitAllocations) : "";
      if (bulkForeignCurrencyTypes.has(type) && fxRateFor(snapshot.fxRates, row.currency) === null) {
        invalid = true;
        return { ...row, error: `${row.currency}の円換算レートを為替レート設定に登録してください。`, errorFields: ["currency" as BulkField] };
      }
      if (allocationError) {
        invalid = true;
        return { ...row, error: allocationError, errorFields: ["recipient" as BulkField] };
      }
      return { ...row, error: "", errorFields: [] };
    })])) as Record<BulkEntryType, BulkRow[]>;
    setRowsByType(checkedRowsByType);
    if (invalid) {
      const firstInvalidType = bulkEntryTypes.find((type) => checkedRowsByType[type].some((row) => row.error));
      if (firstInvalidType) setEntryType(firstInvalidType);
      setFormError("入力エラーのある行を確認してください。");
      return;
    }
    const numberOrNull = (value: string) => value ? Number(value.replace(/,/g, "")) : null;
    const positionsById = new Map(snapshot.positions.map((position) => [position.id, position]));
    const payloads = bulkEntryTypes.flatMap((type) => savedRowsByType[type].map((row) => {
      const rowSimpleConfig = simpleEntryConfigOf(type);
      const rowIsDeposit = type === "DEPOSIT";
      const rowIsStock = ["SECURITIES", "PRIVATE_SHARES"].includes(type);
      const rowIsLand = type === "LAND";
      const rowIsRealEstate = ["LAND", "BUILDING"].includes(type);
      const rowIsUnitRate = unitRateCategories.includes(type);
      const rowHasCurrency = bulkForeignCurrencyTypes.has(type);
      const extraKeys = ownedFieldsForAdditionalType(type);
      const rowFormula = row.valuationFormula as ValuationFormula;
      // 表が書き換えるキーだけを入れ替え、列の無い項目は登録済みの値を残す。
      const storedDetails = (row.positionId === null ? null : positionsById.get(row.positionId)?.assetDetails) ?? {};
      const owned = new Set<string>([...(ownedDetailKeys[type] ?? []), ...extraKeys]);
      const extraDetails = Object.fromEntries(extraKeys.map((key) => [key, key === "interestRate" ? numberOrNull(row[key]) : row[key].trim()]));
      const mergedDetails = (tableDetails: BulkAssetDetails) =>
        ({ ...Object.fromEntries(Object.entries(storedDetails).filter(([key]) => !owned.has(key))), ...tableDetails } as BulkAssetDetails);
      const data = {
        side: bulkLiabilityTypes.has(type) ? "LIABILITY" : "ASSET",
        category: rowIsRealEstate ? row.category : type,
        name: (rowSimpleConfig ? row[rowSimpleConfig.nameFrom] : row.name || (["DEPOSIT", "SECURITIES"].includes(type) ? categoryLabels[type] : "")).trim(),
        institution: rowIsRealEstate ? "" : row.institution.trim(),
        currency: rowHasCurrency ? row.currency : "JPY",
        originalAmount: calculatedRowValue(row, type),
        fxRate: rowHasCurrency ? fxRateFor(snapshot.fxRates, row.currency) ?? 1 : 1,
        valuationFormula: rowFormula,
        valuationQuantity: rowIsStock ? numberOrNull(row.quantity) : null,
        valuationUnitPrice: rowIsStock || rowIsUnitRate ? numberOrNull(row.unitPrice) : null,
        adjustmentRate: rowFormula === "MANUAL" ? null : numberOrNull(row.adjustmentRate),
        landArea: rowIsLand ? numberOrNull(row.landArea) : null,
        roadsideValue: rowFormula === "LAND_ROADSIDE" ? numberOrNull(row.roadsideValue) ?? 0 : null,
        fixedAssetTaxValue: rowIsRealEstate ? numberOrNull(row.fixedAssetTaxValue) : null,
        valuationMultiplier: ["LAND_MULTIPLIER", "BUILDING"].includes(rowFormula) ? numberOrNull(row.multiplier) : null,
        ownershipNumerator: rowIsRealEstate ? numberOrNull(row.ownershipNumerator) : null,
        ownershipDenominator: rowIsRealEstate ? numberOrNull(row.ownershipDenominator) : null,
        assetDetails: mergedDetails(rowSimpleConfig
          ? rowSimpleConfig.details(row)
          : rowIsDeposit
          ? { accountType: row.accountType.trim(), ...(row.branchName.trim() ? { branchName: row.branchName.trim() } : {}) }
          : rowIsStock
          ? type === "SECURITIES" ? { securityType: row.securityType || (row.positionId === null ? "LISTED_STOCK" : "") } : { shareClass: row.institution.trim() }
          : !rowIsRealEstate ? extraDetails : {
            propertyType: rowIsLand ? "LAND" : "BUILDING",

            // 所在の各欄は、空ならキーを送らない。
            ...Object.fromEntries(Object.entries({
              prefectureName: row.prefectureName.trim(),
              municipalityName: row.municipalityName.trim(),
              townName: row.townName.trim(),
              aza: row.aza.trim(),
              lotNumber: row.lotNumber.trim(),
              ...(rowIsLand ? {} : { houseNumber: row.houseNumber.trim() }),
            }).filter(([, value]) => value !== "")),
            // 床面積は未入力なら項目ごと持たせない（0㎡として残さない）。
            ...(rowIsLand ? { landCategory: row.landCategory.trim() } : { buildingType: row.buildingType.trim(), ...(numberOrNull(row.floorArea) === null ? {} : { floorArea: numberOrNull(row.floorArea) }) }),
          }),
        note: row.note.trim(),
      };
      return { id: row.positionId, data };
    }));
    const payloadIndices = new Map(savedRows.map((row, index) => [row, index]));
    const rowOrders = reorderedSheets.map(({ previousIds, orderedRows }) => ({
      previousIds,
      rows: orderedRows.map((row) => row.positionId === null ? { newIndex: payloadIndices.get(row)! } : { id: row.positionId }),
    }));
    await onSubmit(payloads, rowOrders);
  }

  return <div className="modal-layer" role="presentation" onKeyDown={onKeyDown}><div ref={dialogRef} tabIndex={-1} className="modal bulk-position-modal" role="dialog" aria-modal="true" aria-labelledby="bulk-modal-title">
    <header><div><h2 id="bulk-modal-title">明細をまとめて入力</h2><p>{snapshot.fiscalYear}年度・資産と負債（{bulkEntryTypes.length}種類）</p></div><button type="button" className="icon-button" aria-label="閉じる" onClick={requestClose} disabled={saving}><X /></button></header>
    <div className="bulk-modal-body" data-bulk-reorder-scroll>
      <section className="bulk-common-settings" aria-label="共通条件">
        {onOpenFxSettings ? <button type="button" className="button secondary" onClick={onOpenFxSettings}>為替レート設定</button> : null}
        {/* 種類は絞り込みではなく入力シートの切替。どこに何件あるかを一覧できるよう、選択式ではなくタブで出す。 */}
        <div className="bulk-entry-tabs" role="tablist" aria-label="編集・追加する種類" onKeyDown={handleTabKeyDown}>{bulkEntryGroups.map((group) => <div key={group.label} className="bulk-entry-tab-group" role="presentation">
          <span className="bulk-entry-group-label" aria-hidden="true">{group.label}</span>
          <div className="bulk-entry-tab-row" role="presentation">{group.types.map((type) => {
            const errorCount = errorCounts[type];
            const editedCount = editedCounts[type];
            const reordered = reorderedSheets.some((sheet) => sheet.type === type);
            const stateLabel = errorCount ? `・入力エラー${errorCount}件` : editedCount ? `・未保存の編集${editedCount}件` : reordered ? "・並び順の変更あり" : "";
            return <button key={type} type="button" id={`bulk-entry-tab-${type}`} role="tab" aria-selected={type === entryType} aria-controls="bulk-entry-panel" tabIndex={type === entryType ? 0 : -1}
              aria-label={`${bulkEntryTypeLabels[type]}・登録済み${entryCounts[type]}件${stateLabel}`}
              className={`bulk-entry-tab${type === entryType ? " is-active" : ""}${errorCount ? " has-error" : ""}`}
              onClick={() => changeEntryType(type)}>
              <span aria-hidden="true">{bulkEntryTypeLabels[type]}</span>
              <em aria-hidden="true" className={entryCounts[type] ? "" : "is-zero"}>{entryCounts[type]}</em>
              {errorCount ? <b aria-hidden="true" className="bulk-tab-flag error"><AlertTriangle /></b> : editedCount || reordered ? <b aria-hidden="true" className="bulk-tab-flag edited">●</b> : null}
            </button>;
          })}</div>
        </div>)}</div>
        {/* 説明は畳んでおく。狭い画面では10行ほどになり、表が下へ押し出されていた。開いた状態は覚えない。 */}
        <details className="bulk-help"><summary><Table2 aria-hidden="true" />入力のしかた（金額の単位・貼り付け・セルの移動）</summary><p>登録済み行の修正と新規行の追加を同じ表で行えます。通貨欄がある科目は行ごとの通貨で入力し、評価額列に円換算後の額を表示します。Excelから複数セルを貼り付けることもできます（貼り付けは文字を打てる欄から始めてください。科目・方式・地目・建物種類・預金種類の選択欄では受け付けません）。灰色の欄は、選んだ方式では使いません。Enterで次のセル、Shift+Enterで前のセルへ移動します。</p></details>
      </section>
      {formError ? <p className="bulk-form-error" role="alert"><AlertTriangle />{formError}</p> : null}
      {isRealEstate && inferredLocationCounts[entryType] > 0 ? <p className="bulk-location-note"><AlertTriangle />所在地を原文から自動で分けた案の行が{inferredLocationCounts[entryType]}件あります。市区町村〜地番は原文と見比べてから保存してください（その行を直さなければ保存されません）。</p> : null}
      {isRealEstate ? <><PrefectureDatalist id={bulkPrefectureListId} query={prefectureQuery} /><MunicipalityDatalist id={bulkMunicipalityListId} /></> : null}
      <div className="bulk-table-scroll" id="bulk-entry-panel" role="tabpanel" aria-labelledby={`bulk-entry-tab-${entryType}`}>
        <table className={`bulk-entry-table${isRealEstate ? " bulk-property-table" : ""}`} style={isRealEstate ? undefined : { minWidth: minimumTableWidth }}>
          <colgroup>
            <col style={{ width: bulkRowNumberWidth }} />
            {isRealEstate ? <>
              {propertyColumnWeights.map((weight, index) => <col key={index} style={{ width: `calc((100cqw - ${bulkRowNumberWidth + propertyActionWidth}px) * ${weight / 1000})` }} />)}
              <col style={{ width: propertyActionWidth }} />
            </> : <>
              {columns.map((column) => <col key={column.key} style={{ width: bulkColumnWidth(column) }} />)}
              <col style={{ width: bulkValueWidth }} /><col style={{ width: bulkActionWidth }} />
            </>}
          </colgroup>
          {isRealEstate ? <thead className="sr-only"><tr><th>行</th><th colSpan={9}>物件の基本情報・評価条件</th><th>評価額・操作</th></tr></thead> : (<thead><tr><th className="bulk-row-number">行</th>{columns.map((column) => <th key={column.key}><span>{hasCurrency ? column.label.replace("（円）", "（登録通貨）") : column.label}</span>{column.required ? <em>必須</em> : column.conditional ? <em className="conditional" title={`方式が「${column.conditional}」の行で入力します`}>{column.conditional}</em> : null}</th>)}<th className="bulk-calculated-value">評価額（円）</th><th className="bulk-row-actions">操作・状態</th></tr></thead>)}

          <tbody onPaste={handlePaste} onKeyDown={handleTableKeyDown}>{rows.map((row, rowIndex) => {
          const renderCell = (column: BulkColumn) => {
              const disabled = fieldIsDisabled(row, column.key);
              const personName = column.kind === "person" ? row[column.key].trim() : "";
              /* 受取人が法定相続人かどうか。非課税枠はその分にしか効かないので、行が並ぶ表の中でも印1つで当否が分かるようにする。
                 親族関係タブが空のうちは判定しようがないため何も出さない。 */
              const heirMark = column.legalHeirMark && people.length > 0 && personName !== "" ? (isBenefitLegalHeir({ recipient: personName, familyMemberId: row.recipientFamilyMemberId }, familyMembers, legalHeirNames) ? "legal-heir-ok" : "warning") : "";
              const heirNote = heirMark === "legal-heir-ok" ? "法定相続人のため非課税枠の対象です" : heirMark === "warning" ? "法定相続人ではないため非課税枠の対象外です" : "";
              const commonProps = {
                value: row[column.key],
                "data-row-id": row.id,
                "data-column-key": column.key,
                "aria-label": `${rowIndex + 1}行目 ${hasCurrency && row.currency !== "JPY" ? column.label.replace("（円）", `（${row.currency}）`) : column.label}`,
                "aria-invalid": row.errorFields.includes(column.key),
              };
              return <td key={column.key} colSpan={isRealEstate && ((isLand && column.key === "name") || (isBuilding && column.key === "originalAmount")) ? 2 : undefined} className={disabled ? "is-disabled" : ""} title={disabled && column.conditional ? `方式が「${column.conditional}」の行で入力します` : undefined}>
                {isRealEstate ? <span className="bulk-property-field-label" aria-hidden="true">{column.label}{column.required ? <em>必須</em> : null}</span> : null}
                {column.key === "currency" ? <select {...commonProps} onChange={(event) => updateRow(row.id, "currency", event.target.value)}>{currencyOptions(currencyCodes, row.currency).map((code) => <option key={code} value={code}>{code}</option>)}</select> : hasRecipients && column.key === "recipient" && row.benefitAllocations.length > 1 ? <span className="bulk-recipient-summary">{row.recipient || "未選択"}ほか{row.benefitAllocations.length - 1}名{benefitDraftError(row.benefitAllocations) ? <small>配分を確認してください</small> : null}</span> : column.key === "recipient" ? <span className="bulk-person-cell"><BenefitRecipientSelect aria-label={commonProps["aria-label"]} data-row-id={row.id} data-column-key="recipient" aria-invalid={commonProps["aria-invalid"]} selection={{ recipient: row.recipient, familyMemberId: row.recipientFamilyMemberId }} members={familyMembers} people={people} onSelect={(selected) => updateRecipients(row.id, benefitDrafts([{ ...selected, numerator: 1, denominator: 1 }]))} /><b aria-hidden="true" className={`bulk-person-mark ${heirMark}`}>{heirMark === "legal-heir-ok" ? <CircleCheck /> : heirMark === "warning" ? <AlertTriangle /> : null}</b>{heirNote ? <span id={`bulk-heir-${row.id}-recipient`} className="sr-only">{heirNote}</span> : null}</span> : column.kind === "person" ? <span className="bulk-person-cell"><select {...commonProps} title={people.length === 0 ? "親族関係タブに登録すると選択肢に表示されます" : heirNote || undefined} aria-describedby={heirNote ? `bulk-heir-${row.id}-${column.key}` : undefined} onChange={(event) => updateRow(row.id, column.key, event.target.value)}><option value="">未選択</option>{personSelectOptions(people, row[column.key]).map((name) => <option key={name} value={name}>{name}</option>)}</select>{column.legalHeirMark ? <b aria-hidden="true" className={`bulk-person-mark ${heirMark}`}>{heirMark === "legal-heir-ok" ? <CircleCheck /> : heirMark === "warning" ? <AlertTriangle /> : null}</b> : null}{heirNote ? <span id={`bulk-heir-${row.id}-${column.key}`} className="sr-only">{heirNote}</span> : null}</span>
                  : column.kind === "prefecture" ? <input {...commonProps} list={bulkPrefectureListId} autoComplete="off" onFocus={() => setPrefectureQuery(row.prefectureName)} onChange={(event) => { setPrefectureQuery(event.target.value); updateRow(row.id, column.key, event.target.value); }} /> : column.kind === "category" ? <select {...commonProps} onChange={(event) => updateRow(row.id, column.key, event.target.value)}>{realEstateCategories.map((key) => <option key={key} value={key}>{categoryLabels[key]}</option>)}</select>
                  : column.options ? <select {...commonProps} onChange={(event) => updateRow(row.id, column.key, event.target.value)}><option value="">未選択</option>{row[column.key] && !(row[column.key] in column.options) ? <option value={row[column.key]}>{row[column.key]}</option> : null}{Object.entries(column.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                  : column.kind === "formula" ? <select {...commonProps} onChange={(event) => updateRow(row.id, column.key, event.target.value)}>{bulkFormulaOptions(entryType).map((formula) => <option key={formula} value={formula}>{bulkFormulaLabels[formula]}</option>)}</select>
                    : column.kind === "landCategory" ? <><select {...commonProps} title={landCategoryByValue.get(row.landCategory)?.definition ?? "地目を選択"} aria-describedby={row.landCategory ? `bulk-land-category-${row.id}` : undefined} onChange={(event) => updateRow(row.id, column.key, event.target.value)}><option value="">未選択</option>{landCategoryOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{row.landCategory ? <span id={`bulk-land-category-${row.id}`} className="sr-only">{landCategoryByValue.get(row.landCategory)?.definition}</span> : null}</>
                      : column.kind === "buildingType" ? <select {...commonProps} onChange={(event) => updateRow(row.id, column.key, event.target.value)}><option value="">未選択</option>{buildingTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                    : <input {...commonProps} type={column.kind === "date" ? "date" : "text"} inputMode={column.numeric ? "decimal" : undefined} disabled={disabled} placeholder={disabled ? "—" : undefined} list={column.key === "municipalityName" ? bulkMunicipalityListId : undefined} title={column.key === "municipalityName" ? municipalityWarning(`${row.prefectureName}${row.municipalityName}`) : undefined} onChange={(event) => updateRow(row.id, column.key, event.target.value, column.numeric)} />}
                {hasRecipients && column.key === "recipient" ? <button type="button" className="bulk-recipient-toggle" aria-expanded={expandedRecipientRow === `${entryType}-${row.id}`} aria-controls={`bulk-recipients-${row.id}`} aria-label={`${rowIndex + 1}行目の受取人設定`} onClick={() => setExpandedRecipientRow(expandedRecipientRow === `${entryType}-${row.id}` ? null : `${entryType}-${row.id}`)}>{row.benefitAllocations.length > 1 ? "配分を編集" : "複数人に設定"}</button> : null}
              </td>;
          };

          const calculated = <td className="bulk-calculated-value">{isRealEstate ? <span className="bulk-property-field-label">評価額（円）</span> : null}<strong>{hasCurrency && fxRateFor(snapshot.fxRates, row.currency) === null ? "レート未登録" : yen.format(Math.round(calculatedRowValue(row) * (hasCurrency ? fxRateFor(snapshot.fxRates, row.currency) ?? 1 : 1)))}</strong>{hasCurrency && row.currency !== "JPY" ? <small>円換算後</small> : null}{row.error ? <small>{row.error}</small> : null}</td>;
          const actions = <td className="bulk-row-actions" ><div className="bulk-row-actions-content">
              <button type="button" className="icon-button" aria-label={`${rowIndex + 1}行目を複製`} title="複製して下に追加" onClick={() => addRow(row.id, row)}><Copy /></button>
              <button type="button" className="icon-button" aria-label={`${rowIndex + 1}行目の下に空の行を追加`} title="下に空の行を追加" onClick={() => addRow(row.id)}><Plus /></button>
              {row.positionId === null ? <button type="button" className="icon-button danger" aria-label={`${rowIndex + 1}行目を削除`} title="新規行を削除" onClick={() => removeRow(row.id)}><Trash2 /></button> : null}
              {row.positionId === null ? <span className="bulk-new-badge">未登録</span>
                : carriedOver?.previous && carriedOver.ids.has(row.positionId) && !savedRowsByType[entryType].includes(row)
                  ? <span className="bulk-existing-badge carryover-badge" title={`${carriedOver.previous.fiscalYear}年度と同じ金額です`}>前年のまま</span>
                  : <span className="bulk-existing-badge">登録済</span>}
            </div></td>;
          const movedClass = row.id === movedRow?.id ? " is-moved-row" : "";
          const recipientsExpanded = hasRecipients && expandedRecipientRow === `${entryType}-${row.id}`;
          const sortableId = isOrderableRow(row) ? row.id : undefined;
          return <Fragment key={row.id}><tr data-bulk-sort-id={sortableId} className={`${isRealEstate ? "bulk-property-top-row" : ""}${row.error ? " has-error" : ""}${movedClass}${rowReorder.rowClasses(row.id, true, !isRealEstate && !recipientsExpanded)}`}>
            <th scope={isRealEstate ? "rowgroup" : "row"} rowSpan={isRealEstate ? 2 : undefined} className="bulk-row-number" tabIndex={-1}>
              <div className="bulk-row-move">
                <span>{rowIndex + 1}</span>
                <button type="button" {...rowReorder.handleProps(row.id)} aria-label={`${rowIndex + 1}行目の並び替え`} title="ドラッグで並び替え" aria-describedby="bulk-reorder-instructions"><GripVertical /></button>
              </div>
              {row.error ? <span className="sr-only">入力エラー</span> : null}
            </th>
            {(isRealEstate ? columns.slice(0, propertyIdentityCount) : columns).map(renderCell)}
            {calculated}{actions}
          </tr>{isRealEstate ? <tr data-bulk-sort-id={sortableId} className={`bulk-property-bottom-row${row.error ? " has-error" : ""}${movedClass}${rowReorder.rowClasses(row.id, false, true)}`}>{columns.slice(propertyIdentityCount).map(renderCell)}</tr> : null}{recipientsExpanded ? <tr data-bulk-sort-id={sortableId} className={`bulk-benefit-detail-row${movedClass}${rowReorder.rowClasses(row.id, false, true)}`} id={`bulk-recipients-${row.id}`}><td colSpan={columns.length + 3}><BulkBenefitRecipients benefitLabel={entryType === "RETIREMENT_ALLOWANCE" ? "死亡退職金" : "死亡保険金"} currency={row.currency} fxRate={fxRateFor(snapshot.fxRates, row.currency)} drafts={row.benefitAllocations.length ? row.benefitAllocations : benefitDrafts(soleAllocation(row.recipient, row.recipientFamilyMemberId))} benefit={row.benefit} people={people} familyMembers={familyMembers} legalHeirNames={legalHeirNames} rowLabel={`${rowIndex + 1}行目`} onChange={(drafts) => updateRecipients(row.id, drafts)} onClose={() => { setExpandedRecipientRow(null); dialogRef.current?.querySelector<HTMLButtonElement>(`button[aria-controls="bulk-recipients-${row.id}"]`)?.focus(); }} /></td></tr> : null}</Fragment>; })}</tbody>
        </table>
      </div>
      <div className="bulk-entry-feedback">
        <span className="sr-only" id="bulk-reorder-instructions">持ち手をドラッグします。キーボードではスペースでつかみ、上下キーで移動先を選び、スペースで置きます。</span>
        <button type="button" className="button secondary" onClick={() => addRow()}><Plus />新しい行を追加</button>
        <span className="bulk-move-message" role="status">{movedRow ? `${movedRow.from}行目を${movedRow.to}行目に移動しました` : ""}</span>
      </div>
      <footer><span>保存対象：編集 {savedExistingCount}件・新規 {savedNewCount}件（全{bulkEntryTypes.length}種類の合計）{reorderedSheets.length > 0 ? "・並び順の変更あり" : ""}</span><div>{closeConfirm.open ? <ModalCloseConfirm confirm={closeConfirm} /> : <><button type="button" className="button secondary" onClick={requestClose} disabled={saving}>キャンセル</button><button type="button" className="button primary" onClick={() => void submitBulk()} disabled={saving}>{saving ? <LoaderCircle className="spin" /> : <CircleCheck />}{saving ? "保存中…" : "確定して閉じる"}</button></>}</div></footer>
    </div>
  </div></div>;
}
