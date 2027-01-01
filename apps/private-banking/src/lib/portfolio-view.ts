import { decimalToFraction, eraYearWareki, valuationNumber } from "@/lib/format";
import type { GiftAdjustments } from "@/lib/gift-adjustments";
import type { FamilyMember } from "@/lib/family";
import type { FxRates } from "@/lib/fx-rates";
import type { InheritanceTaxCalculation } from "@/lib/inheritance-tax-calculation";
import type { SecondaryInheritanceSimulation, SecondaryInheritanceState } from "@/lib/secondary-inheritance";
import { propertyLocationText } from "@/lib/property-location";

/** 画面側で扱うポートフォリオの型。API (`/api/portfolio`) のレスポンスと対応する。 */
export type Position = {
  id: number; side: "ASSET" | "LIABILITY"; category: string; name: string; institution: string;
  currency: string; originalAmount: number; fxRate: number; valueJpy: number; liquidity: string;
  includedInNetWorth: boolean; valuationMethod: string; valuationFormula: ValuationFormula;
  valuationQuantity: number | null; valuationUnitPrice: number | null; adjustmentRate: number | null;
  landArea: number | null; roadsideValue: number | null; fixedAssetTaxValue: number | null; valuationMultiplier: number | null; ownershipShare: number | null;
  ownershipNumerator: number | null; ownershipDenominator: number | null;
  assetDetails: AssetDetails | null;
  allocations?: PositionAllocation[];
  note: string;
  /** 年度をまたいで同じ明細をつなぐキー（lib/position-lineage.ts）。保存前の明細には無い。 */
  lineageKey?: string;
};
export type PositionAllocation = {
  id: number;
  familyMemberId: number;
  familyMemberName: string;
  role: "ACQUIRER" | "DEBT_BEARER";
  numerator: number;
  denominator: number;
};
export type AssetDetails = {
  accountType?: string; branchName?: string; accountSuffix?: string; maturityDate?: string;
  securityType?: string; securityCode?: string;
  insuranceType?: string; policyNumber?: string; insuredPerson?: string; beneficiary?: string; deathBenefit?: number;
  propertyType?: string; propertyAddress?: string; landCategory?: string; smallLotType?: string;
  /** 所在の構造（property-location.ts）。propertyAddress はその原文 */
  municipalityCode?: string; prefectureName?: string; municipalityName?: string; townName?: string; aza?: string; lotNumber?: string; houseNumber?: string;
  propertyPlan?: string; propertyPlanNote?: string; propertyPlanTiming?: string;
  buildingType?: string; buildingStructure?: string; floorArea?: number;
  shareClass?: string; totalIssuedShares?: number; valuationApproach?: string;
  businessAssetType?: string; businessName?: string; storageLocation?: string;
  retirementType?: string; retirementRecipient?: string; retirementAllowance?: number;
  benefitAllocations?: BenefitAllocation[];
  otherAssetType?: string;
  repaymentDueDate?: string; interestRate?: number; collateral?: string;
  contractEndDate?: string; paymentDueDate?: string;
  relatedProperty?: string; returnTerms?: string;
  principalDebtor?: string; guaranteeExpiryDate?: string;
};
/** 死亡保険金・死亡退職金を複数の受取人へ分数で割り振るときの1行。 */
export type BenefitAllocation = { recipient: string; familyMemberId?: number; numerator: number; denominator: number };
export type Snapshot = {
  id: number; label: string; asOfDate: string; fiscalYear: number; isCurrent: boolean;
  estimatedInheritanceTax: number; inheritanceTaxCalculation: InheritanceTaxCalculation | null;
  secondaryInheritanceSimulation?: SecondaryInheritanceSimulation | null;
  otherTaxes: number; successionCosts: number; inheritanceTaxUpdatedAt: string | null;
  giftAdjustments?: GiftAdjustments;
  fxRates: FxRates; updatedAt: string; positions: Position[];
};
export type PositionSection = "ASSET" | "LIABILITY" | "CONTINGENT";
export type ValuationFormula = "MANUAL" | "STOCK" | "UNIT_RATE" | "LAND_ROADSIDE" | "LAND_MULTIPLIER" | "BUILDING";
export type Portfolio = {
  currencies?: string[];
  household: { id: number; clientCode: string; name: string; nameKana: string; birthDate: string | null; staffId: number | null; assignedStaff: string; relatedCompany: string; currency: string };
  /** 家族構成。税金・費用は年度（snapshots）が持つ。 */
  planning: {
    hasSpouse: boolean; heirRank: "none" | "rank1" | "rank2" | "rank3"; heirCount: number;
  };
  familyMembers: FamilyMember[];
  snapshots: Snapshot[];
};
/** サイドバーのメニュー key。そのまま URL の `/customers/<id>/<key>` になる。 */
export type Section = "balance" | "position-list" | "positions" | "property-plan" | "tax" | "progressive-tax" | "secondary-inheritance" | "profile" | "family" | "history" | "activity" | "backup";
/** 顧客の画面の名前。サイドバーの項目名とブラウザのタブ名の両方に使う。並びはサイドバーの順＝仕事の順（人 → 登録 → 帳票 → 税額 → 控え）。 */
export const sectionLabels = {
  profile: "本人情報",
  family: "親族関係",
  positions: "資産・負債の登録・編集",
  "position-list": "財産目録・分割案",
  balance: "貸借対照表",
  tax: "相続税の概算",
  "progressive-tax": "超過累進税率の計算",
  "secondary-inheritance": "二次相続の試算",
  "property-plan": "不動産の今後の方針",
  history: "年度比較",
  activity: "操作履歴",
  backup: "バックアップ",
} as const satisfies Record<Section, string>;
export type BulkPositionPayload = Record<string, unknown>;
export type BulkPositionRowOrder = {
  previousIds: number[];
  rows: Array<{ id: number } | { newIndex: number }>;
};
export type BalanceScenario = "without-tax" | "with-tax";
export type PrintSection = "profile-family" | "balance" | "tax-calculation" | "progressive-tax" | "secondary-inheritance" | "tax-quick-table" | "position-list" | "details" | "property-plan" | "history";

/** 画面に対応する印刷の様式。対応する様式が無い画面（バックアップ）は null。 */
export const printSectionForSection = (section: Section): PrintSection | null =>
  section === "profile" || section === "family" ? "profile-family"
    : section === "balance" ? "balance"
      : section === "position-list" ? "position-list"
      : section === "positions" ? "details"
        : section === "tax" ? "tax-calculation"
          : section === "progressive-tax" ? "progressive-tax"
          : section === "secondary-inheritance" ? "secondary-inheritance"
          : section === "property-plan" ? "property-plan"
          : section === "history" ? "history"
            : null;

/**
 * 中身が無くて印刷できない様式と、選べない理由。印刷ダイアログの選択肢と、
 * ブラウザの印刷（Ctrl+P）が作る表紙・目次の両方がここだけを見る。
 * 片方でしか判定しないと「目次に載っているのに本文が1ページも出ない」組み合わせができる。
 *
 * 年度比較は年度が1つでも選べる（以前は「2年度目から選択可」で外していた）。
 * 比べる相手が無いことも報告の中身なので、推移表は常に3期ぶんの列で刷り、登録の無い期は
 * 全行に「データなし」と出す。表の下の注記（history-view.tsx の `trend-print-note`）は紙だけ。
 */
export const unprintableSections = (snapshot: Snapshot, secondaryState: SecondaryInheritanceState, quickTableState: TaxQuickTableState): Partial<Record<PrintSection, string>> => ({
  ...(snapshot.inheritanceTaxCalculation ? {} : { "tax-calculation": "計算後に選択可", "progressive-tax": "計算後に選択可" }),
  // 二次相続は前提が変わった試算を刷らない（数字が今の B/S と合わない）。判定は secondaryInheritanceState 1本。
  ...(secondaryState === "fresh" ? {} : { "secondary-inheritance": SECONDARY_UNPRINTABLE_REASON[secondaryState] }),
  // 早見表は今の入力に合う概算からだけ作る。行は印刷ダイアログを開いたときに取りに行く。
  ...(!snapshot.inheritanceTaxCalculation ? { "tax-quick-table": "計算後に選択可" } : quickTableState === "ready" ? {} : { "tax-quick-table": QUICK_TABLE_UNPRINTABLE_REASON[quickTableState] }),
});
/** 印刷の「相続税の早見表」の利用可否。 */
export type TaxQuickTableState = "ready" | "loading" | "error" | "stale";
const QUICK_TABLE_UNPRINTABLE_REASON = {
  loading: "読み込み中",
  error: "計算サービスに接続できません",
  stale: "再計算後に選択可",
} as const satisfies Record<Exclude<TaxQuickTableState, "ready">, string>;
const SECONDARY_UNPRINTABLE_REASON = {
  unavailable: "配偶者と子がいる場合に選択可",
  none: "試算後に選択可",
  changed: "試算し直した後に選択可",
} as const satisfies Record<Exclude<SecondaryInheritanceState, "fresh">, string>;

export const categoryLabels: Record<string, string> = {
  DEPOSIT: "預金・現金", SECURITIES: "有価証券", HOME_REAL_ESTATE: "居宅", REAL_ESTATE: "収益不動産", BUSINESS_REAL_ESTATE: "事業用不動産", IDLE_REAL_ESTATE: "遊休不動産", OTHER_REAL_ESTATE: "その他不動産",
  PRIVATE_SHARES: "自社株", BUSINESS_ASSETS: "事業用資産", LOAN_RECEIVABLE: "貸付金", INSURANCE: "生命保険", INSURANCE_RIGHTS: "生命保険契約に関する権利", PERSONAL_ANNUITY: "個人年金", RETIREMENT_ALLOWANCE: "退職金", COLLECTIBLES: "その他資産",
  LOAN_HOME: "住宅ローン", LOAN_INVESTMENT_PROPERTY: "不動産投資ローン", LOAN_SECURITIES: "証券担保ローン",
  LOAN_BUSINESS: "事業用借入", LOAN_OTHER: "その他借入金", LOAN: "その他借入金",
  LEASE_OBLIGATION: "リース債務", ACCOUNTS_PAYABLE: "未払金", FUNERAL_EXPENSES: "葬儀関連費用", DEPOSITS_RECEIVED: "預り敷金・保証金", GUARANTEE: "個人保証",
};
/** その他資産の資産種類。明細フォームの選択肢と一覧の表示ラベルを兼ねる。 */
export const otherAssetTypeLabels: Record<string, string> = {
  PRECIOUS_METAL: "金・貴金属", ART: "美術品", WATCH: "時計", VEHICLE: "車両", MEMBERSHIP: "会員権", CRYPTO: "暗号資産", OTHER: "その他",
};
export const landCategoryOptions = [
  { value: "RICE_FIELD", label: "田", definition: "農地で、用水を利用して湛水して栽培する土地（稲など）" },
  { value: "FIELD", label: "畑", definition: "農地で、用水を利用しないで栽培する土地（野菜、果樹など）" },
  { value: "RESIDENTIAL", label: "宅地", definition: "建物の敷地、およびその維持・効用を果たすための土地（住宅、店舗、工場など）" },
  { value: "SCHOOL", label: "学校用地", definition: "学校、幼稚園などの校舎、グラウンド、その他附属施設の敷地" },
  { value: "RAILWAY", label: "鉄道用地", definition: "鉄道の線路敷、駅舎、操車場などの敷地" },
  { value: "SALT_FIELD", label: "塩田", definition: "海水を引き入れて塩を製造するための土地" },
  { value: "MINERAL_SPRING", label: "鉱泉地", definition: "温泉（鉱泉を含む）の湧出口、およびその維持に必要な土地" },
  { value: "POND_MARSH", label: "池沼", definition: "灌漑用でない、水のたまっている土地（池、沼など）" },
  { value: "FOREST", label: "山林", definition: "耕作によらないで竹木が生育している土地" },
  { value: "PASTURE", label: "牧場", definition: "家畜を放牧し、または飼料用草などを栽培する土地" },
  { value: "WILDERNESS", label: "原野", definition: "耕作によらないで雑草、かん木（低い木）が生育している土地" },
  { value: "CEMETERY", label: "墓地", definition: "人の遺体や遺骨を埋葬するための土地" },
  { value: "RELIGIOUS", label: "境内地", definition: "神社、寺院、教会など（宗教法人）の境内にある土地、参道など" },
  { value: "CANAL", label: "運河用地", definition: "運河の用に供される土地" },
  { value: "WATERWORKS", label: "水道用地", definition: "給水のための水源地、貯水池、浄水場、送水管路などの敷地" },
  { value: "IRRIGATION_DRAINAGE", label: "用悪水路", definition: "灌漑用の用水路や、排水用の悪水路" },
  { value: "RESERVOIR", label: "ため池", definition: "灌漑用の水を貯留するための人工的な池" },
  { value: "EMBANKMENT", label: "堤", definition: "防水などのために水をせき止める土手や堤防" },
  { value: "DITCH", label: "井溝", definition: "田畝の間にある通水路や、自然の小川（溝など）" },
  { value: "PROTECTED_FOREST", label: "保安林", definition: "水源かん養、土砂崩壊防備などのため、法律に基づき指定された森林" },
  { value: "PUBLIC_ROAD", label: "公衆用道路", definition: "一般公衆の通行の用に供される道路（私道でも不特定多数が通る場合を含む）" },
  { value: "PARK", label: "公園", definition: "公衆の憩いの場、または遊楽のために設けられた土地" },
  { value: "MISCELLANEOUS", label: "雑種地", definition: "他の22種類のいずれにも該当しない土地（駐車場、資材置場、ゴルフ場など）" },
] as const;
export const landCategoryByValue: ReadonlyMap<string, typeof landCategoryOptions[number]> = new Map(landCategoryOptions.map((option) => [option.value, option]));
export const buildingTypeOptions = [
  { value: "RESIDENCE", label: "居宅", definition: "一般的な戸建て住宅や、分譲マンションの専有部分（一室）" },
  { value: "APARTMENT", label: "共同住宅", definition: "賃貸マンションやアパートなど、建物全体を一括で登記する場合" },
  { value: "DORMITORY", label: "寄宿舎", definition: "学生寮や社員寮など" },
  { value: "ROW_HOUSE", label: "長屋", definition: "テラスハウスやタウンハウスなど、壁を共有して並んでいる住宅" },
  { value: "STORE", label: "店舗", definition: "小売店、ショールームなど" },
  { value: "OFFICE", label: "事務所", definition: "オフィス、書斎など" },
  { value: "RESTAURANT", label: "飲食店", definition: "レストラン、居酒屋、カフェなど" },
  { value: "RYOKAN", label: "旅館", definition: "和式の宿泊施設" },
  { value: "HOTEL", label: "ホテル", definition: "洋式の宿泊施設" },
  { value: "FACTORY", label: "工場", definition: "製造業の作業場やプラントなど" },
  { value: "WAREHOUSE", label: "倉庫", definition: "物品を保管する建物" },
  { value: "WORKSHOP", label: "作業場", definition: "簡易的な加工や組み立てを行う場所" },
  { value: "STORAGE", label: "物置", definition: "家庭用や業務用の小規模な保管庫（附属建物として登記される場合を含む）" },
  { value: "HOSPITAL", label: "病院", definition: "入院設備を備えた医療施設" },
  { value: "CLINIC", label: "診療所", definition: "外来診療を中心とする医療施設" },
  { value: "NURSING_HOME", label: "老人ホーム", definition: "高齢者福祉施設" },
  { value: "NURSERY", label: "保育所", definition: "託児・保育施設" },
  { value: "SCHOOL", label: "学校", definition: "小学校、中学校、高等学校などの教育施設" },
  { value: "KINDERGARTEN", label: "幼稚園", definition: "幼児を対象とする教育施設" },
  { value: "GARAGE", label: "車庫", definition: "ガレージ、立体駐車場など" },
  { value: "BICYCLE_PARKING", label: "駐輪場", definition: "自転車置き場" },
  { value: "POWER_PLANT", label: "発電所", definition: "電力を発生させるエネルギーインフラ施設" },
  { value: "SUBSTATION", label: "変電所", definition: "電圧を変換し送配電するエネルギーインフラ施設" },
] as const;
export const buildingTypeByValue: ReadonlyMap<string, typeof buildingTypeOptions[number]> = new Map(buildingTypeOptions.map((option) => [option.value, option]));
/** 小規模宅地等の特例の区分。明細フォームの選択肢に使う。
    減額割合・限度面積は概算計算側（lib/inheritance-tax-integration）が持つ。 */
export const smallLotTypeOptions = [
  { value: "RESIDENTIAL", label: "特定居住用宅地", detail: "80%・限度330㎡" },
  { value: "BUSINESS", label: "特定事業用宅地", detail: "80%・限度400㎡" },
  { value: "RENTAL", label: "貸付事業用宅地", detail: "50%・限度200㎡" },
] as const;
// 資産の中分類と、その中に属する科目。明細フォームの2段選択（中分類→科目）、明細一覧の並び順（categoryRank・
// middleClassification）、B/Sの小分類がすべてこの1箇所から決まる。同じ並びを複数箇所に書くと、科目を足したときに
// 中分類の判定だけ漏れて「その他資産」に落ちる事故が起きるため、唯一の定義元にしている。
// 生命保険・退職金も金融資産なので預金・有価証券に続ける。
// 生命保険契約に関する権利（被相続人が契約者で被保険者は別人。相続開始時点で保険事故が起きていない）は
// 生命保険とは別の科目にする。解約すれば現金になるので金融資産だが、死亡保険金は発生しないため
// みなし相続財産ではなく本来の相続財産で、解約返戻金相当額がそのまま課税価格に残る。
// 生命保険の科目に混ぜると deemedInheritanceCategories の置き換え（B/Sの死亡保険金への差し替え・
// 非課税枠・未入力警告）が丸ごと効いてしまい、死亡保険金が空欄なので0円に消える。
export const assetCategoryGroups = [
  { label: "金融資産・保険資産", categories: ["DEPOSIT", "SECURITIES", "INSURANCE", "INSURANCE_RIGHTS", "PERSONAL_ANNUITY", "RETIREMENT_ALLOWANCE"] },
  { label: "不動産", categories: ["HOME_REAL_ESTATE", "REAL_ESTATE", "BUSINESS_REAL_ESTATE", "IDLE_REAL_ESTATE", "OTHER_REAL_ESTATE"] },
  { label: "事業関連資産", categories: ["PRIVATE_SHARES", "BUSINESS_ASSETS", "LOAN_RECEIVABLE"] },
  { label: "その他資産", categories: ["COLLECTIBLES"] },
] as const;
export type AssetGroupLabel = typeof assetCategoryGroups[number]["label"];
export const assetCategories: string[] = assetCategoryGroups.flatMap((group) => [...group.categories]);
/** 不動産の科目。所在地欄・持分・小規模宅地など、不動産だけの扱いをする箇所で使う。 */
export const realEstateCategories: readonly string[] = assetCategoryGroups.find((group) => group.label === "不動産")!.categories;
/**
 * 外貨建てで登録しうる科目。1件ずつの入力画面とまとめて入力の表はここだけを見て通貨欄を出す。
 * これ以外（不動産・自社株・貸付金・その他資産・負債・偶発債務）は円建てのみなので JPY 固定にする。
 */
export const foreignCurrencyCategories: readonly string[] = ["DEPOSIT", "SECURITIES", "INSURANCE", "INSURANCE_RIGHTS", "PERSONAL_ANNUITY", "RETIREMENT_ALLOWANCE", "BUSINESS_ASSETS"];
/** 単価×調整率で評価する科目。事業用資産は同じ算式を「簿価×調整率」と呼び替えて使う。 */
export const unitRateCategories: readonly string[] = ["COLLECTIBLES", "BUSINESS_ASSETS"];
/**
 * 単価×調整率の左側の欄の呼び名。事業用資産は簿価に調整率を掛けて評価するので「簿価」と出す。
 * 入力欄の見出し・算式の説明・保存する評価方法をここ1箇所から出して、呼び名がずれないようにする。
 */
export const unitRateBaseLabel = (category: string) => category === "BUSINESS_ASSETS" ? "簿価" : "単価";
/** 中分類の科目を引く。同じ並びを別の場所に書き写すと、科目を足したときにそちらだけ漏れる。 */
const categoriesOfGroup = (label: AssetGroupLabel): readonly string[] => assetCategoryGroups.find((group) => group.label === label)!.categories;
export const financialCategories: readonly string[] = categoriesOfGroup("金融資産・保険資産");
export const businessCategories: readonly string[] = categoriesOfGroup("事業関連資産");
const assetGroupByCategory = new Map<string, AssetGroupLabel>(assetCategoryGroups.flatMap((group) => group.categories.map((category) => [category, group.label] as const)));
/** 科目からその中分類を引く。資産以外（借入金・その他負債・個人保証）は null。 */
export const assetGroupOf = (category: string) => assetGroupByCategory.get(category) ?? null;
export const loanCategories = ["LOAN_HOME", "LOAN_INVESTMENT_PROPERTY", "LOAN_SECURITIES", "LOAN_BUSINESS", "LOAN_OTHER"];
/** 借入金ではない負債。B/S・推移表では「借入金」と分けて「その他負債」にまとめる。 */
export const otherLiabilityCategories = ["LEASE_OBLIGATION", "ACCOUNTS_PAYABLE", "FUNERAL_EXPENSES", "DEPOSITS_RECEIVED"];
export const liabilityCategories = [...loanCategories, ...otherLiabilityCategories];

export const fiscalYearLabel = (snapshot: Pick<Snapshot, "fiscalYear">) => `${snapshot.fiscalYear}年度`;
/**
 * 年度の「西暦（和暦）」表記。和暦は年度の数字ではなく基準日から求める
 * （改元年を外さないため。基準日が 2019-12-31 なら令和元年度、2019-01-01 なら平成31年度）。
 * 幅に余裕のある印刷物で使う。画面の年度セレクタは選択肢が長くなるので西暦のままにしている。
 */
export const fiscalYearLabelWithWareki = (snapshot: Pick<Snapshot, "fiscalYear" | "asOfDate">) =>
  `${snapshot.fiscalYear}（${eraYearWareki(snapshot.asOfDate)}）年度`;

export function positionSection(position: { side: string; includedInNetWorth: boolean }): PositionSection {
  if (position.side === "ASSET") return "ASSET";
  return position.includedInNetWorth ? "LIABILITY" : "CONTINGENT";
}

export const positionSectionLabels: Record<PositionSection, string> = {
  ASSET: "資産の部",
  LIABILITY: "負債の部",
  CONTINGENT: "偶発債務の部（B/S外）",
};

// 生命保険と死亡退職金は同じ構造のみなし相続財産。B/Sには解約返戻金（解約手当金）が載り、
// 死亡時はそれが給付金に置き換わる。非課税枠はそれぞれ別枠で、受取人が法定相続人の契約にだけ適用される。
// 法定相続人かどうかは入力させず、受取人が親族関係タブの法定相続人かどうかで判定する。
export const deemedInheritanceCategories = {
  INSURANCE: { label: "死亡保険金", surrenderLabel: "解約返戻金", benefitKey: "deathBenefit", recipientKey: "beneficiary" },
  RETIREMENT_ALLOWANCE: { label: "死亡退職金", surrenderLabel: "解約手当金", benefitKey: "retirementAllowance", recipientKey: "retirementRecipient" },
} as const;
export type DeemedCategory = keyof typeof deemedInheritanceCategories;
export const deemedConfig = (position: Position) => deemedInheritanceCategories[position.category as DeemedCategory] ?? null;

/**
 * 算式を使わない資産の評価方法。明細一覧の「評価方法」列にそのまま出る。
 * 金額欄の見出しにも使うが、そちらは貸付金だけ別扱いなので manualValuationLabel とは分けてある。
 */
export const manualAssetValuationMethods: Record<string, string> = {
  DEPOSIT: "残高",
  // 生命保険契約に関する権利は保険事故が起きていないので、解約返戻金相当額がそのまま評価額になる。
  INSURANCE_RIGHTS: "解約返戻金",
  ...Object.fromEntries(Object.entries(deemedInheritanceCategories).map(([category, config]) => [category, config.surrenderLabel])),
};
/**
 * 算式を使わない明細の評価方法を科目から決める。保存するのはサーバ側のこの1本だけ。
 * 以前は個別モーダル・まとめて入力・入力スキーマの既定値がそれぞれ文字列を組み立てていて、
 * サーバはそれを素通ししていたため、同じ預金でも経路によって「残高」と「手動入力」に割れていた。
 * 入力側から文字列を受け取らないようにして、経路を増やしても割れないようにする。
 */
export const manualValuationLabel = (category: string) =>
  category === "GUARANTEE" ? "保証金額"
  : otherLiabilityCategories.includes(category) ? "残高"
  : liabilityCategories.includes(category) || category === "LOAN" ? "借入残高"
  : manualAssetValuationMethods[category] ?? "直接入力";
/** 死亡保険金・死亡退職金の入力額（現地通貨建て。円換算前）。 */
export const deemedBenefit = (position: Position) => {
  const config = deemedConfig(position);
  return config ? position.assetDetails?.[config.benefitKey] ?? 0 : 0;
};
/** 死亡保険金・死亡退職金が入力済みか。明示的な0円は入力済みとし、円換算額では空欄と区別できないので入力値で判定する。 */
export const hasDeemedBenefit = (position: Position) => {
  const config = deemedConfig(position);
  return config !== null && position.assetDetails?.[config.benefitKey] != null;
};
/** 死亡保険金・死亡退職金の円換算額。B/Sの資産合計や明細の評価額（円）はこちらを使う。 */
export const deemedBenefitJpy = (position: Position) => {
  const benefit = deemedBenefit(position);
  return benefit > 0 ? Math.round(benefit * position.fxRate) : 0;
};
/**
 * 受取人ごとの取り分。複数受取人は `benefitAllocations` に分数で持つ。
 * 配列を持たない明細（複数受取人に対応する前の登録）は、従来の受取人へ 1/1 とみなす。
 */
export const deemedAllocations = (position: Position): BenefitAllocation[] => {
  const config = deemedConfig(position);
  if (!config) return [];
  const allocations = position.assetDetails?.benefitAllocations;
  if (allocations && allocations.length > 0) return allocations;
  return [{ recipient: (position.assetDetails?.[config.recipientKey] ?? "").trim(), numerator: 1, denominator: 1 }];
};

/** 分数の通分に使う最大公約数。受取人ごとの取り分と、持分の約分が共有する。 */
export const gcd = (a: number, b: number): number => b === 0 ? a : gcd(b, a % b);

/**
 * 分数の合計を通分した整数で返す。1/3 を3人分足しても誤差が出ないようにする。
 * 分母に0以下が混ざっていれば null（＝合計を判定できない）。1行以上を渡すこと。
 */
export function fractionTotal(fractions: Array<{ numerator: number; denominator: number }>) {
  if (fractions.some((fraction) => fraction.denominator <= 0)) return null;
  const denominator = fractions.reduce((lcm, fraction) => lcm / gcd(lcm, fraction.denominator) * fraction.denominator, 1);
  const numerator = fractions.reduce((sum, fraction) => sum + fraction.numerator * (denominator / fraction.denominator), 0);
  return { numerator, denominator };
}

/** 評価の算式が使う値。入力中の文字列を数値にした画面側と、検証済みのサーバ側の両方から渡す。 */
export type ValuationNumbers = {
  valuationQuantity?: number | null; valuationUnitPrice?: number | null; adjustmentRate?: number | null;
  landArea?: number | null; roadsideValue?: number | null; fixedAssetTaxValue?: number | null; valuationMultiplier?: number | null;
  ownershipNumerator?: number | null; ownershipDenominator?: number | null;
};

/**
 * 評価方法ごとの算式。モーダルの操作行に出すプレビューと、保存する金額の両方がここだけを使う。
 * 式を2箇所に置くと、片方だけ直したときに「画面に出た金額と保存された金額が違う」になる。
 * 算式を持たない直接入力（MANUAL）は null を返すので、呼び出し側が入力値を使う。
 */
export function valuationFromFormula(formula: ValuationFormula, values: ValuationNumbers): number | null {
  const at = (key: keyof ValuationNumbers) => values[key] ?? 0;
  const denominator = at("ownershipDenominator");
  const ownershipRatio = denominator > 0 ? at("ownershipNumerator") / denominator : 0;
  const amount = formula === "STOCK" ? at("valuationQuantity") * at("valuationUnitPrice") * at("adjustmentRate")
    : formula === "UNIT_RATE" ? at("valuationUnitPrice") * at("adjustmentRate")
      : formula === "LAND_ROADSIDE" ? at("landArea") * at("roadsideValue") * at("adjustmentRate") * ownershipRatio
        : formula === "LAND_MULTIPLIER" || formula === "BUILDING" ? at("fixedAssetTaxValue") * at("valuationMultiplier") * at("adjustmentRate") * ownershipRatio
          : null;
  if (amount === null) return null;
  // 不動産は円建て専用。途中の持分・倍率などは丸めず、最終評価額の円未満だけ切り捨てる。
  if (formula === "LAND_ROADSIDE" || formula === "LAND_MULTIPLIER" || formula === "BUILDING") return Math.floor(amount);
  return Math.round(amount * 100) / 100;
}

/**
 * 給付金を受取人ごとの分数で割り振る。丸めた各行の合計が総額とずれないよう、
 * 端数（unit 単位に満たない分）は最大剰余法で取り分の大きい行から配る。
 */
export function splitBenefit(totalJpy: number, allocations: BenefitAllocation[], unit = 1): number[] {
  if (allocations.length === 0) return [];
  const shares = allocations.map((allocation) => allocation.denominator > 0 ? allocation.numerator / allocation.denominator : 0);
  const shareTotal = shares.reduce((sum, share) => sum + share, 0);
  if (shareTotal <= 0) return allocations.map(() => 0);
  const units = Math.round(totalJpy / unit);
  const exact = shares.map((share) => units * share / shareTotal);
  const floored = exact.map((value) => Math.floor(value));
  let remainder = units - floored.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value) })).sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order) {
    if (remainder <= 0) break;
    floored[index] += 1;
    remainder -= 1;
  }
  return floored.map((value) => value * unit);
}

export function middleClassification(position: Position): string {
  const group = assetGroupOf(position.category);
  if (group) return group;
  if (position.category === "GUARANTEE") return "個人保証";
  return "債務・葬儀費用等";
}

export type PropertyType = "LAND" | "BUILDING";
export const propertyTypeLabels: Record<PropertyType, string> = { LAND: "土地", BUILDING: "建物" };
/**
 * 不動産の明細が土地か建物か。不動産以外は null。
 * 資産区分を保存していない古い明細は、建物の算式かどうかで判定する。
 * 1件ずつの入力画面・まとめて入力・明細一覧で判定を食い違わせないよう、この関数に揃える。
 */
export function propertyTypeOf(position: Pick<Position, "category" | "valuationFormula" | "assetDetails">): PropertyType | null {
  if (!realEstateCategories.includes(position.category)) return null;
  const saved = position.assetDetails?.propertyType ?? (position.valuationFormula === "BUILDING" ? "BUILDING" : "LAND");
  return saved === "BUILDING" ? "BUILDING" : "LAND";
}
/** 土地は地積、建物は床面積。どちらも未入力なら null（0㎡と区別する）。 */
export function propertyArea(position: Pick<Position, "landArea" | "assetDetails">, propertyType: PropertyType) {
  return propertyType === "LAND" ? position.landArea : position.assetDetails?.floorArea ?? null;
}
const propertyAreaLabels: Record<PropertyType, string> = { LAND: "地積", BUILDING: "床面積" };
/** 面積の表示。小数は2桁まで。 */
export const propertyAreaText = (area: number) => `${area.toLocaleString("ja-JP", { maximumFractionDigits: 2 })}㎡`;
/**
 * 明細一覧の評価方法に添える面積（「地積 197.97㎡」）。不動産以外と未入力は空。
 * 面積を計算に使う算式は路線価方式だけなので、そこは算式の中に出ている数字が本体 ──
 * 同じ数字を2度並べないようここでは出さない。倍率方式と建物は面積を計算に使わないが、
 * 様式や登記と突き合わせるのに要るので、算式の外（括弧）へ出して「記録」だと分かる形にする。
 */
export function propertyAreaNote(position: Position): string {
  const propertyType = propertyTypeOf(position);
  if (!propertyType || position.valuationFormula === "LAND_ROADSIDE") return "";
  const area = propertyArea(position, propertyType);
  return area === null ? "" : `${propertyAreaLabels[propertyType]} ${propertyAreaText(area)}`;
}

export function institutionOrPropertyAddress(position: Position) {
  const isRealEstate = realEstateCategories.includes(position.category);
  // 市区町村と地番を保存していればそこから組み、無ければ原文（古い明細はこちら）
  if (isRealEstate) return propertyLocationText(position.assetDetails);
  // 生命保険は保険会社名を明細の名称に使っているので、この欄には証券番号を出す。
  if (position.category === "INSURANCE" || position.category === "INSURANCE_RIGHTS") return position.assetDetails?.policyNumber?.trim() ?? "";
  // その他資産は保管先を持たせないので、この欄には資産種類を出す。
  if (position.category === "COLLECTIBLES") return otherAssetTypeLabels[position.assetDetails?.otherAssetType ?? ""] ?? "";
  return position.institution.trim();
}

/** 持分の「1/2」表示。分子・分母が未保存の明細は小数の持分から分数へ戻す。 */
export function ownershipFraction(position: Pick<Position, "ownershipShare" | "ownershipNumerator" | "ownershipDenominator">) {
  const [fallbackNumerator, fallbackDenominator] = decimalToFraction(position.ownershipShare);
  return `${valuationNumber.format(position.ownershipNumerator ?? fallbackNumerator)}/${valuationNumber.format(position.ownershipDenominator ?? fallbackDenominator)}`;
}

export function valuationBreakdown(position: Position) {
  const number = (value: number | null) => valuationNumber.format(value ?? 0);
  const benefitConfig = deemedConfig(position);
  if (benefitConfig && position.currency !== "JPY") return `1 ${position.currency} = ${number(position.fxRate)}円 ／ ${benefitConfig.label} ${number(deemedBenefit(position))} ${position.currency} ／ ${benefitConfig.surrenderLabel} ${number(position.originalAmount)} ${position.currency}`;
  const ownership = ownershipFraction(position);
  if (position.valuationFormula === "STOCK") return `${number(position.valuationQuantity)}株・口 × ${number(position.valuationUnitPrice)} × ${number(position.adjustmentRate)}`;
  if (position.valuationFormula === "UNIT_RATE") return `${number(position.valuationUnitPrice)}円 × ${number(position.adjustmentRate)}`;
  if (position.valuationFormula === "LAND_ROADSIDE") return `${number(position.landArea)}㎡ × ${number(position.roadsideValue)}円/㎡ × ${number(position.adjustmentRate)} × 持分${ownership}`;
  if (position.valuationFormula === "LAND_MULTIPLIER" || position.valuationFormula === "BUILDING") return `${number(position.fixedAssetTaxValue)}円 × ${number(position.valuationMultiplier)} × ${number(position.adjustmentRate)} × 持分${ownership}`;
  return "";
}

/**
 * 明細一覧の「評価方法」の下に出す1行。算式に面積を括弧で添える。
 * 面積だけを別の列にすると不動産以外の行で空く列が増えるので、ここへ寄せている。
 * CSV（lib/properties.ts）は面積の列を別に持っているので、そちらは算式だけを使う。
 */
export function valuationDetailLine(position: Position): string {
  const breakdown = valuationBreakdown(position);
  const area = propertyAreaNote(position);
  if (!area) return breakdown;
  return breakdown ? `${breakdown}（${area}）` : area;
}

const middleClassificationOrder = ["金融資産・保険資産", "不動産", "事業関連資産", "その他資産", "債務・葬儀費用等", "個人保証"];
export const middleClassificationRank = new Map(middleClassificationOrder.map((classification, index) => [classification, index]));
/** 中分類が同じ明細を並べるときの科目順。科目の選択肢と同じ並びを使う（預金・現金が先頭）。 */
export const categoryRank = new Map([...assetCategories, ...liabilityCategories, "GUARANTEE"].map((category, index) => [category, index]));

export function totals(positions: Position[]) {
  let assets = 0, liabilities = 0, guarantees = 0;
  for (const p of positions) {
    if (p.side === "ASSET") {
      assets += p.valueJpy;
    } else if (p.includedInNetWorth) liabilities += p.valueJpy;
    else guarantees += p.valueJpy;
  }
  return { assets, liabilities, guarantees, netWorth: assets - liabilities };
}

export type TrendValues = ReturnType<typeof trendValues>;

export function trendValues(snapshot: Snapshot) {
  let deposits = 0, securities = 0, insurance = 0, insuranceRights = 0, personalAnnuity = 0, retirementAllowance = 0;
  let homeRealEstate = 0, incomeRealEstate = 0, businessRealEstate = 0, idleRealEstate = 0, otherRealEstate = 0;
  let privateShares = 0, businessAssets = 0, loanReceivables = 0, otherAssets = 0;
  let loanHome = 0, loanInvestmentProperty = 0, loanSecurities = 0, loanBusiness = 0, loanOther = 0, guarantees = 0;
  let leaseObligations = 0, accountsPayable = 0, funeralExpenses = 0, depositsReceived = 0;
  for (const position of snapshot.positions) {
    if (position.side === "ASSET") {
      if (position.category === "DEPOSIT") deposits += position.valueJpy;
      else if (position.category === "SECURITIES") securities += position.valueJpy;
      else if (position.category === "INSURANCE") insurance += position.valueJpy;
      else if (position.category === "INSURANCE_RIGHTS") insuranceRights += position.valueJpy;
      else if (position.category === "PERSONAL_ANNUITY") personalAnnuity += position.valueJpy;
      else if (position.category === "RETIREMENT_ALLOWANCE") retirementAllowance += position.valueJpy;
      else if (position.category === "HOME_REAL_ESTATE") homeRealEstate += position.valueJpy;
      else if (position.category === "REAL_ESTATE") incomeRealEstate += position.valueJpy;
      else if (position.category === "BUSINESS_REAL_ESTATE") businessRealEstate += position.valueJpy;
      else if (position.category === "IDLE_REAL_ESTATE") idleRealEstate += position.valueJpy;
      else if (position.category === "OTHER_REAL_ESTATE") otherRealEstate += position.valueJpy;
      else if (position.category === "PRIVATE_SHARES") privateShares += position.valueJpy;
      else if (position.category === "BUSINESS_ASSETS") businessAssets += position.valueJpy;
      else if (position.category === "LOAN_RECEIVABLE") loanReceivables += position.valueJpy;
      else otherAssets += position.valueJpy;
    } else if (position.includedInNetWorth) {
      if (position.category === "LOAN_HOME") loanHome += position.valueJpy;
      else if (position.category === "LOAN_INVESTMENT_PROPERTY") loanInvestmentProperty += position.valueJpy;
      else if (position.category === "LOAN_SECURITIES") loanSecurities += position.valueJpy;
      else if (position.category === "LOAN_BUSINESS") loanBusiness += position.valueJpy;
      else if (position.category === "LEASE_OBLIGATION") leaseObligations += position.valueJpy;
      else if (position.category === "ACCOUNTS_PAYABLE") accountsPayable += position.valueJpy;
      else if (position.category === "FUNERAL_EXPENSES") funeralExpenses += position.valueJpy;
      else if (position.category === "DEPOSITS_RECEIVED") depositsReceived += position.valueJpy;
      else loanOther += position.valueJpy;
    } else {
      guarantees += position.valueJpy;
    }
  }
  const financial = deposits + securities + insurance + insuranceRights + personalAnnuity + retirementAllowance;
  const realEstate = homeRealEstate + incomeRealEstate + businessRealEstate + idleRealEstate + otherRealEstate;
  const business = privateShares + businessAssets + loanReceivables;
  const borrowings = loanHome + loanInvestmentProperty + loanSecurities + loanBusiness + loanOther;
  const otherLiabilities = leaseObligations + accountsPayable + funeralExpenses + depositsReceived;
  const inheritanceTax = snapshot.estimatedInheritanceTax;
  const otherTaxes = snapshot.otherTaxes;
  const taxes = inheritanceTax + otherTaxes;
  const liabilities = borrowings + otherLiabilities + taxes;
  const assets = financial + realEstate + business + otherAssets;
  return {
    deposits, securities, insurance, insuranceRights, personalAnnuity, retirementAllowance, financial,
    homeRealEstate, incomeRealEstate, businessRealEstate, idleRealEstate, otherRealEstate, realEstate,
    privateShares, businessAssets, loanReceivables, business, otherAssets, assets,
    inheritanceTax, otherTaxes, taxes,
    loanHome, loanInvestmentProperty, loanSecurities, loanBusiness, loanOther, borrowings,
    leaseObligations, accountsPayable, funeralExpenses, depositsReceived, otherLiabilities, liabilities,
    netWorth: assets - liabilities, guarantees,
  };
}

export type TrendGroup = "financial" | "realEstate" | "business" | "taxes" | "borrowings" | "otherLiabilities";
export type TrendRow = { label: string; key: keyof TrendValues; tone?: "section" | "total" | "net" | "outside"; group?: TrendGroup; child?: boolean };

export const trendRows: TrendRow[] = [
  { label: "資産の部", key: "assets", tone: "section" },
  { label: "金融資産・保険資産", key: "financial", group: "financial" },
  { label: "不動産", key: "realEstate", group: "realEstate" },
  { label: "事業関連資産", key: "business", group: "business" },
  { label: "その他資産", key: "otherAssets" },
  { label: "資産合計", key: "assets", tone: "total" },
  { label: "負債・税金等", key: "liabilities", tone: "section" },
  { label: "税金", key: "taxes", group: "taxes" },
  { label: "借入金", key: "borrowings", group: "borrowings" },
  { label: "その他負債", key: "otherLiabilities", group: "otherLiabilities" },
  { label: "負債・税金等合計", key: "liabilities", tone: "total" },
  { label: "純資産", key: "netWorth", tone: "net" },
  { label: "個人保証（B/S外）", key: "guarantees", tone: "outside" },
];

export const trendChildRows: Record<TrendGroup, TrendRow[]> = {
  financial: [
    { label: "預金・現金", key: "deposits", child: true },
    { label: "有価証券", key: "securities", child: true },
    { label: "生命保険", key: "insurance", child: true },
    { label: "生命保険契約に関する権利", key: "insuranceRights", child: true },
    { label: "個人年金", key: "personalAnnuity", child: true },
    { label: "退職金", key: "retirementAllowance", child: true },
  ],
  realEstate: [
    { label: "居宅", key: "homeRealEstate", child: true },
    { label: "収益不動産", key: "incomeRealEstate", child: true },
    { label: "事業用不動産", key: "businessRealEstate", child: true },
    { label: "遊休不動産", key: "idleRealEstate", child: true },
    { label: "その他不動産", key: "otherRealEstate", child: true },
  ],
  business: [
    { label: "自社株", key: "privateShares", child: true },
    { label: "事業用資産", key: "businessAssets", child: true },
    { label: "貸付金", key: "loanReceivables", child: true },
  ],
  taxes: [
    { label: "相続税", key: "inheritanceTax", child: true },
    { label: "その他税金", key: "otherTaxes", child: true },
  ],
  borrowings: [
    { label: "住宅ローン", key: "loanHome", child: true },
    { label: "不動産投資ローン", key: "loanInvestmentProperty", child: true },
    { label: "証券担保ローン", key: "loanSecurities", child: true },
    { label: "事業用借入", key: "loanBusiness", child: true },
    { label: "その他借入金", key: "loanOther", child: true },
  ],
  otherLiabilities: [
    { label: "リース債務", key: "leaseObligations", child: true },
    { label: "未払金", key: "accountsPayable", child: true },
    { label: "葬儀関連費用", key: "funeralExpenses", child: true },
    { label: "預り敷金・保証金", key: "depositsReceived", child: true },
  ],
};
