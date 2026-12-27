import { z } from 'zod';
import { isRealDate } from './dates';

/**
 * 案件の形。画面・API・DB・JSON の控えのすべてがここを通る。
 * 文字は未入力を ''、金額は未入力を null で表す（0円と未入力を混ぜない）。
 */

const text = (max: number) => z.string().max(max);
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const nullableId = id.nullable();
const date = z.string().refine((value) => value === '' || isRealDate(value), '日付が正しくありません');
const yen = z.number().int().min(0).max(9_999_999_999_999).nullable();
const part = z.number().int().min(0).max(999_999);
const denominator = z.number().int().min(1).max(999_999);

export const RELATIONS = {
  spouse: '配偶者',
  child: '子',
  descendant: '孫・ひ孫',
  parent: '父母',
  grandparent: '祖父母',
  sibling: '兄弟姉妹',
  nephew: '甥・姪',
} as const;
export type Relation = keyof typeof RELATIONS;

export const personSchema = z.object({
  id,
  kind: z.enum(['relative', 'other', 'corporation']),
  name: text(100),
  kana: text(100),
  /** 親族だけが持つ。親族以外は null */
  relation: z.enum(['spouse', 'child', 'descendant', 'parent', 'grandparent', 'sibling', 'nephew']).nullable(),
  /** 文案に書く続柄（長男・妻・内縁の妻など） */
  relationLabel: text(40),
  /** 代襲の枝を作るための「親にあたる人」 */
  parentPersonId: nullableId,
  birthDate: date,
  address: text(200),
  occupation: text(60),
  deceased: z.boolean(),
  deathDate: date,
  adopted: z.boolean(),
  adoptedOn: date,
  /** 父母の一方だけが同じ兄弟姉妹 */
  halfBlood: z.boolean(),
  /** 欠格・廃除 */
  excluded: z.boolean(),
  /** 相続開始後に相続放棄が成立した場合の試算 */
  renounced: z.boolean().default(false),
  /** 現在の配偶者との子ではない（前婚の子など） */
  otherParent: z.boolean().default(false),
  fetus: z.boolean().default(false),
  simultaneousDeath: z.boolean().default(false),
  dualQualification: z.boolean().default(false),
  /** 自動で判定できない家族のときだけ使う手入力の割合 */
  manualShare: z.object({ n: part, d: denominator }).nullable(),
  manualReserve: z.object({ n: part, d: denominator }).nullable(),
  manualRepresenting: nullableId.default(null),
});
export type Person = z.infer<typeof personSchema>;

export const ASSET_TYPE_IDS = [
  'land', 'farmland', 'building', 'condominium', 'leasehold', 'deposit', 'securities',
  'bond', 'unlistedShares', 'vehicle', 'movable', 'loan', 'other',
] as const;
export type AssetType = (typeof ASSET_TYPE_IDS)[number];

export const assetSchema = z.object({
  id,
  type: z.enum(ASSET_TYPE_IDS),
  /** 種類ごとの項目。欄の一覧は asset-types.ts */
  details: z.record(text(40), z.union([text(1000), z.boolean()])),
  value: yen,
  valuedOn: date,
  valueBasis: text(100),
  memo: text(1000),
});
export type Asset = z.infer<typeof assetSchema>;

export const debtSchema = z.object({ id, name: text(100), creditor: text(100), balance: yen });
export type Debt = z.infer<typeof debtSchema>;

export const giftSchema = z.object({
  id,
  personId: nullableId,
  date,
  description: text(200),
  amount: yen,
  /** 遺留分の基礎財産に入れるか。auto は時期と相手から決める */
  includeInBase: z.enum(['auto', 'yes', 'no']),
  /** 婚姻・養子縁組のため、又は生計の資本としての贈与 */
  specialBenefit: z.boolean(),
});
export type Gift = z.infer<typeof giftSchema>;

const portionSchema = z.object({ personId: id, n: part, d: denominator });
export type Portion = z.infer<typeof portionSchema>;

const fallbackSchema = z.object({
  kind: z.enum(['none', 'persons', 'children']),
  persons: z.array(portionSchema).max(20),
});
export type Fallback = z.infer<typeof fallbackSchema>;

/** amount は預貯金だけで使う「うち○円」の指定。null は割合（金額の人がいれば「残り」）、0 は金額をまだ入れていない */
export const shareSchema = portionSchema.extend({ amount: yen.default(null), fallback: fallbackSchema });
export type Share = z.infer<typeof shareSchema>;

export const obligationSchema = z.object({
  id,
  kind: z.enum(['compensation', 'burden']),
  payerId: nullableId,
  payeeId: nullableId,
  amount: yen,
  /** 代償金の期限（遺言者の死亡の日から何か月以内） */
  months: z.number().int().min(1).max(600).nullable(),
  content: text(500),
});
export type Obligation = z.infer<typeof obligationSchema>;

export const DISPOSITION_MODES = {
  individual: '個別',
  liquidate: '売って分ける',
  residue: '残り全部',
  all: '全財産',
  ratio: '割合',
} as const;
export type DispositionMode = keyof typeof DISPOSITION_MODES;

export const dispositionSchema = z.object({
  id,
  mode: z.enum(['individual', 'liquidate', 'residue', 'all', 'ratio']),
  assetIds: z.array(id).max(300),
  shares: z.array(shareSchema).max(30),
  obligations: z.array(obligationSchema).max(20),
});
export type Disposition = z.infer<typeof dispositionSchema>;

/** 遺言執行者。personId があれば案件の人、無ければこの欄に書いた人 */
const actorSchema = z.object({
  personId: nullableId,
  name: text(100),
  birthDate: date,
  address: text(200),
  occupation: text(60),
  isCorporation: z.boolean(),
  bankrupt: z.boolean(),
});
export type Actor = z.infer<typeof actorSchema>;

export const provisionSchemas = {
  executor: z.object({ primary: actorSchema.nullable(), next: actorSchema.nullable(), power: z.boolean(), fee: text(300) }),
  rites: z.object({ personId: nullableId }),
  debts: z.object({ shares: z.array(portionSchema).max(30) }),
  residence: z.object({
    enabled: z.boolean(),
    personId: nullableId,
    buildingAssetId: nullableId,
    landAssetId: nullableId,
    term: z.enum(['life', 'years']),
    years: z.number().int().min(1).max(99).nullable(),
    buildingValue: yen,
    landValue: yen,
    /** 遺言者と配偶者以外の人が建物を共有している（民法1028条1項ただし書） */
    sharedWithOthers: z.boolean(),
  }),
  revocation: z.object({
    status: z.enum(['unknown', 'none', 'exists']),
    scope: z.enum(['all', 'one']),
    date,
    office: text(100),
    number: text(60),
  }),
  message: z.object({ text: text(5000) }),
};
const provisionsSchema = z.object(provisionSchemas);
export type Provisions = z.infer<typeof provisionsSchema>;

export const overrideSchema = z.object({
  /** 条の鍵（compose.ts の ComposedClause.key） */
  key: text(200),
  text: text(5000),
  /** 手直ししたときの組み立て文。いまの組み立て文と違えば「入力が変わりました」 */
  source: text(10000),
});
export type ClauseOverride = z.infer<typeof overrideSchema>;

export const METHODS = { undecided: '未定', holograph: '自筆証書', notarial: '公正証書' } as const;
export const STATUSES = {
  consulting: '相談中',
  reviewing: '専門家の確認中',
  done: '作成済み',
  cancelled: '中止',
} as const;

/** 専門家に確認する事項。選ぶと定型文を出さずに確認一覧へ出す */
export const EXPERT_TOPICS = {
  recognition: '子の認知',
  disinheritance: '廃除・廃除の取消し',
  guardian: '未成年後見人の指定',
  trust: '信託',
  foundation: '財団の設立',
  condition: '条件・期限を付けた遺言',
  hotchpot: '特別受益の持戻しの免除',
  overseas: '海外の財産',
  foreign: '外国籍の方がいる',
  ip: '著作権・特許',
  special: '船舶・鉱業権・温泉権',
} as const;
export type ExpertTopic = keyof typeof EXPERT_TOPICS;
const expertTopicSchema = z.enum(Object.keys(EXPERT_TOPICS) as [ExpertTopic, ...ExpertTopic[]]);

export const caseBodySchema = z.object({
  testator: z.object({
    name: text(100),
    kana: text(100),
    birthDate: date,
    address: text(200),
    domicile: text(200),
    occupation: text(60),
  }),
  staffId: text(64),
  staffName: text(100),
  method: z.enum(['undecided', 'holograph', 'notarial']),
  plannedDate: date,
  status: z.enum(['consulting', 'reviewing', 'done', 'cancelled']),
  /** 自動では相続人を判定できない事情 */
  special: z.object({ dual: z.boolean(), fetus: z.boolean(), simultaneous: z.boolean() }),
  /** 判断能力（診断書・面談記録の要否）を検討した */
  capacityReviewed: z.boolean(),
  expertTopics: z.array(expertTopicSchema).max(20),
  persons: z.array(personSchema).max(100),
  assets: z.array(assetSchema).max(300),
  debts: z.array(debtSchema).max(100),
  gifts: z.array(giftSchema).max(100),
  dispositions: z.array(dispositionSchema).max(400),
  provisions: provisionsSchema,
  overrides: z.array(overrideSchema).max(300),
});
export type CaseBody = z.infer<typeof caseBodySchema>;

export interface CaseRecord {
  id: string;
  updatedAt: string;
  createdAt: string;
  deletedAt: string | null;
  body: CaseBody;
}

/**
 * 1件ずつの形は正しくても、行どうしのつながりが壊れていることがある。
 * 保存・復元の前に確かめて、つながりの切れた案件を DB に入れない。
 */
export function findBrokenReference(body: CaseBody): string | null {
  const persons = new Set(body.persons.map((person) => person.id));
  const assets = new Set(body.assets.map((asset) => asset.id));
  const rowIds = [
    ...body.persons, ...body.assets, ...body.debts, ...body.gifts, ...body.dispositions,
    ...body.dispositions.flatMap((item) => item.obligations),
  ].map((row) => row.id);
  if (new Set(rowIds).size !== rowIds.length) return '同じ ID の行があります';
  const personRefs = [
    ...body.persons.map((person) => person.parentPersonId),
    ...body.persons.map((person) => person.manualRepresenting),
    ...body.gifts.map((gift) => gift.personId),
    ...body.dispositions.flatMap((item) => [
      ...item.shares.flatMap((share) => [share.personId, ...share.fallback.persons.map((entry) => entry.personId)]),
      ...item.obligations.flatMap((entry) => [entry.payerId, entry.payeeId]),
    ]),
    body.provisions.executor.primary?.personId ?? null,
    body.provisions.executor.next?.personId ?? null,
    body.provisions.rites.personId,
    ...body.provisions.debts.shares.map((entry) => entry.personId),
    body.provisions.residence.personId,
  ];
  if (personRefs.some((ref) => ref !== null && !persons.has(ref))) return '使われている人が見つかりません';
  const placed = body.dispositions.flatMap((item) => item.assetIds);
  const assetRefs = [...placed, body.provisions.residence.buildingAssetId, body.provisions.residence.landAssetId];
  if (assetRefs.some((ref) => ref !== null && !assets.has(ref))) return '使われている財産が見つかりません';
  if (new Set(placed).size !== placed.length) return '1つの財産が2つの渡し方に入っています';
  for (const item of body.dispositions) {
    const recipients = item.shares.map((share) => share.personId);
    if (new Set(recipients).size !== recipients.length) return '1つの財産に同じ人が2回入っています';
    if (item.shares.some((share) => share.amount !== null)) {
      const only = item.assetIds.length === 1 ? body.assets.find((asset) => asset.id === item.assetIds[0]) : undefined;
      if (item.mode !== 'individual' || only?.type !== 'deposit') return '金額での指定は、預貯金をそのまま渡すときだけ使えます';
    }
  }
  const whole = body.dispositions.filter((item) => item.mode === 'residue' || item.mode === 'all' || item.mode === 'ratio');
  if (whole.length > 1) return '「残り全部」「全財産」「割合」は1つだけ置けます';
  if (whole.some((item) => item.mode !== 'residue') && body.dispositions.length > 1) return '「全財産」「割合」はほかの渡し方と同時に使えません';
  const seen = new Map(body.persons.map((person) => [person.id, person.parentPersonId]));
  for (const person of body.persons) {
    let current = person.parentPersonId;
    for (let depth = 0; current !== null; depth += 1) {
      if (current === person.id || depth > 100) return '親にあたる人のつながりが輪になっています';
      current = seen.get(current) ?? null;
    }
  }
  return null;
}

export const emptyProvisions = (): Provisions => ({
  executor: { primary: null, next: null, power: true, fee: '' },
  rites: { personId: null },
  debts: { shares: [] },
  residence: {
    enabled: false, personId: null, buildingAssetId: null, landAssetId: null,
    term: 'life', years: null, buildingValue: null, landValue: null, sharedWithOthers: false,
  },
  revocation: { status: 'unknown', scope: 'all', date: '', office: '', number: '' },
  message: { text: '' },
});

export const emptyCaseBody = (): CaseBody => ({
  testator: { name: '', kana: '', birthDate: '', address: '', domicile: '', occupation: '' },
  staffId: '', staffName: '', method: 'undecided', plannedDate: '', status: 'consulting',
  special: { dual: false, fetus: false, simultaneous: false },
  capacityReviewed: false, expertTopics: [],
  persons: [], assets: [], debts: [], gifts: [], dispositions: [],
  provisions: emptyProvisions(), overrides: [],
});

export const emptyPerson = (newId: string, kind: Person['kind'], relation: Relation | null = null): Person => ({
  id: newId, kind, name: '', kana: '', relation, relationLabel: '', parentPersonId: null,
  birthDate: '', address: '', occupation: '', deceased: false, deathDate: '', adopted: false, adoptedOn: '',
  halfBlood: false, excluded: false, renounced: false, otherParent: false, fetus: false, simultaneousDeath: false, dualQualification: false, manualShare: null, manualReserve: null, manualRepresenting: null,
});

export const emptyActor = (personId: string | null = null): Actor => ({
  personId, name: '', birthDate: '', address: '', occupation: '', isCorporation: false, bankrupt: false,
});
