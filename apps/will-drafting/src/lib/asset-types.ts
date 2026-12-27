import { yenText } from './format';
import { ASSET_TYPE_IDS, type Asset, type AssetType } from './schema';

/**
 * 財産の種類ごとの項目。入力欄・文案・財産目録・確認一覧はすべてここから作る（SPEC 5章）。
 */

export interface AssetField {
  key: string;
  label: string;
  /** 財産を特定するのに要る項目。空なら確認一覧の「直す」に出る */
  required?: boolean;
  type?: 'text' | 'multiline' | 'check' | 'date';
  /** 入力欄の幅（全角の文字数） */
  chars?: number;
  placeholder?: string;
  choices?: string[];
  /** 文案・目録に出さない項目 */
  hidden?: boolean;
}

/** 文案での並び（不動産 → 預貯金・有価証券 → その他） */
export type AssetSection = 'realEstate' | 'financial' | 'other';

export interface AssetTypeDef {
  label: string;
  /** 「別紙財産目録1の土地」の「土地」 */
  noun: string;
  section: AssetSection;
  fields: AssetField[];
  /** 入力欄の上に出す注意 */
  note: string;
  bookPage: string;
}

const text = (key: string, label: string, chars = 16, extra: Partial<AssetField> = {}): AssetField => ({ key, label, chars, ...extra });
const must = (key: string, label: string, chars = 16, extra: Partial<AssetField> = {}): AssetField => text(key, label, chars, { required: true, ...extra });

const LAND_FIELDS = [
  must('location', '所在', 26, { placeholder: '登記事項証明書どおり' }),
  must('lotNumber', '地番', 10),
  must('landCategory', '地目', 8, { choices: ['宅地', '田', '畑', '山林', '雑種地'] }),
  must('area', '地積', 10, { placeholder: '123.45㎡' }),
  text('ownership', '持分', 8, { placeholder: '2分の1' }),
];
const INSTITUTION_FIELDS = [must('institution', '金融機関', 14), must('branch', '支店', 12)];

export const ASSET_TYPES: Record<AssetType, AssetTypeDef> = {
  land: { label: '土地', noun: '土地', section: 'realEstate', fields: LAND_FIELDS, note: '登記事項証明書どおりに書きます。所在・地番は住所と違います。', bookPage: '68〜81' },
  farmland: { label: '農地', noun: '土地', section: 'realEstate', fields: LAND_FIELDS, note: '相続人以外へ個別に渡すと、農地法の許可が要ります。', bookPage: '' },
  building: {
    label: '建物', noun: '建物', section: 'realEstate', bookPage: '82〜91',
    note: '未登記の建物は、固定資産税の証明書どおりに書きます。',
    fields: [
      must('location', '所在', 26), must('houseNumber', '家屋番号', 10), must('buildingKind', '種類', 8, { placeholder: '居宅' }),
      must('structure', '構造', 20, { placeholder: '木造瓦葺2階建' }), must('floorArea', '床面積', 26, { placeholder: '1階 60.00㎡　2階 45.00㎡' }),
      text('ownership', '持分', 8, { placeholder: '2分の1' }),
      { key: 'unregistered', label: '未登記', type: 'check' },
    ],
  },
  condominium: {
    label: 'マンション', noun: '区分建物', section: 'realEstate', bookPage: '84',
    note: '一棟の建物・専有部分・敷地権の3つを、登記事項証明書どおりに書きます。敷地権の割合を落とさないでください。',
    fields: [
      must('wholeBuilding', '一棟の建物の表示', 40, { type: 'multiline', placeholder: '所在、建物の名称、構造、床面積' }),
      must('unit', '専有部分の表示', 40, { type: 'multiline', placeholder: '家屋番号、建物の名称、種類、構造、床面積' }),
      must('siteRight', '敷地権の表示', 40, { type: 'multiline', placeholder: '土地の符号・所在・地番・地目・地積、敷地権の種類・割合' }),
      text('ownership', '持分', 8),
    ],
  },
  leasehold: {
    label: '借地権', noun: '借地権', section: 'realEstate', bookPage: '153', note: '相続人以外へ渡すときは、地主の承諾が要ります。',
    fields: [
      must('location', '土地の所在', 26), must('lotNumber', '地番', 10), text('landCategory', '地目', 8), text('area', '地積', 10),
      must('landlord', '地主（賃貸人）', 14), text('contractDate', '契約日', 10, { type: 'date' }),
    ],
  },
  deposit: {
    label: '預貯金', noun: '預貯金', section: 'financial', bookPage: '130〜140', note: '残高は変わるため、文案には書きません。',
    fields: [...INSTITUTION_FIELDS, must('accountType', '種類', 10, { placeholder: '普通預金', choices: ['普通預金', '定期預金', '当座預金', '貯蓄預金'] }), must('accountNumber', '口座番号', 12)],
  },
  securities: {
    label: '上場株式・投資信託', noun: '有価証券', section: 'financial', bookPage: '108〜116', note: '口座単位で書くと、銘柄を入れ替えても文面が合います。銘柄は任意です。',
    fields: [must('institution', '証券会社', 14), must('branch', '支店', 12), must('accountNumber', '口座番号', 12), text('issue', '銘柄', 26)],
  },
  bond: {
    label: '国債', noun: '国債', section: 'financial', bookPage: '117', note: '満期になると預金に変わることがあります。',
    fields: [...INSTITUTION_FIELDS, must('issue', '銘柄・回号', 26), text('faceValue', '額面', 12, { placeholder: '100万円' })],
  },
  unlistedShares: {
    label: '非上場株式', noun: '株式', section: 'financial', bookPage: '109、244〜262', note: '共有にすると、議決権を使う人を決める必要があります。譲渡制限も確かめてください。',
    fields: [must('company', '会社名', 18), must('headOffice', '本店所在地', 26), must('shareClass', '株式の種類', 10, { placeholder: '普通株式' }), must('shareCount', '株数', 8, { placeholder: '100株' })],
  },
  vehicle: {
    label: '自動車', noun: '自動車', section: 'other', bookPage: '97', note: '買い替えると文面と合わなくなります。',
    fields: [must('carName', '車名', 14), must('registrationNumber', '登録番号', 14), must('chassisNumber', '車台番号', 16)],
  },
  movable: {
    label: '動産', noun: '動産', section: 'other', bookPage: '92〜96', note: 'ほかの物と区別できる特徴を書きます。',
    fields: [must('item', '品名', 18), must('feature', '特徴', 26), text('storage', '保管場所', 20)],
  },
  loan: {
    label: '貸付金', noun: '貸付金', section: 'other', bookPage: '141、351', note: '借主が受け取る本人なら、債務の免除になります。',
    fields: [must('borrower', '借主', 14), must('contractDate', '契約日', 10, { type: 'date' }), text('originalAmount', '元の金額', 12, { placeholder: '金100万円' })],
  },
  other: {
    label: 'その他', noun: '財産', section: 'other', bookPage: '', note: '専門家に、書き方を確かめてください。',
    fields: [must('content', '内容', 40, { type: 'multiline' })],
  },
};

/** 画面の科目。登録画面と分け方で共通にする。 */
export const ASSET_CATEGORIES = [
  { id: 'deposit', label: '預貯金', description: '銀行・ゆうちょなど', types: ['deposit'] },
  { id: 'securities', label: '証券', description: '株式・投資信託・国債', types: ['securities', 'bond', 'unlistedShares'] },
  { id: 'property', label: '不動産', description: '土地・建物・マンションなど', types: ASSET_TYPE_IDS.filter((type) => ASSET_TYPES[type].section === 'realEstate') },
  { id: 'other', label: 'その他の財産', description: '自動車・形見・貸付金など', types: ASSET_TYPE_IDS.filter((type) => ASSET_TYPES[type].section === 'other') },
] as const satisfies readonly { id: string; label: string; description: string; types: readonly AssetType[] }[];

export const assetCategoryOf = (type: AssetType) => ASSET_CATEGORIES.find((category) => (category.types as readonly AssetType[]).includes(type))!;

export const detailText = (asset: Asset, key: string): string => {
  const value = asset.details[key];
  return typeof value === 'string' ? value.trim() : '';
};

/** 空のままの「特定に要る項目」。未登記の建物には家屋番号が無い */
export function missingFields(asset: Asset): AssetField[] {
  return ASSET_TYPES[asset.type].fields.filter((field) =>
    field.required && !(field.key === 'houseNumber' && asset.details.unregistered === true) && detailText(asset, field.key) === '');
}

/** 画面で財産を呼ぶときの短い名前 */
export function assetTitle(asset: Asset): string {
  const pick = (...keys: string[]) => keys.map((key) => detailText(asset, key)).filter(Boolean).join(' ').replace(/\s*\n\s*/g, ' ');
  const title = pick('location', 'lotNumber') || pick('institution', 'branch', 'accountType', 'accountNumber', 'issue') || pick('company', 'shareCount')
    || pick('carName', 'registrationNumber') || pick('item') || pick('borrower') || pick('content') || pick('wholeBuilding');
  return title ? (title.length > 40 ? `${title.slice(0, 40)}…` : title) : `${ASSET_TYPES[asset.type].label}（内容未入力）`;
}

const SECTION_LABELS: [AssetSection, string][] = [['realEstate', '不動産'], ['financial', '預貯金・有価証券'], ['other', 'その他の財産']];

export interface AssetGroup { section: AssetSection; label: string; assets: Asset[]; total: number; unvalued: number }

/** 財産を種類ごとにまとめる。中の順は入れた順のまま。財産の無い種類も返す */
export function groupAssets(assets: Asset[]): AssetGroup[] {
  return SECTION_LABELS.map(([section, label]) => {
    const own = assets.filter((asset) => ASSET_TYPES[asset.type].section === section);
    return { section, label, assets: own, total: own.reduce((sum, asset) => sum + (asset.value ?? 0), 0), unvalued: own.filter((asset) => asset.value === null).length };
  });
}
export const filledGroups = (assets: Asset[]): AssetGroup[] => groupAssets(assets).filter((group) => group.assets.length > 0);

/** 「3件　小計 50,000,000円（未評価 1件を除く）」 */
export function groupNote({ assets, total, unvalued }: AssetGroup): string {
  if (assets.length === 0) return 'なし';
  if (unvalued === assets.length) return `${assets.length}件　未評価`;
  return `${assets.length}件　小計 ${yenText(total)}${unvalued > 0 ? `（未評価 ${unvalued}件を除く）` : ''}`;
}
