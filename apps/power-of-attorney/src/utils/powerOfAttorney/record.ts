/**
 * 委任状・復代理委任状の1枚ずつの中身（何をどの欄に刷るか）。画面の部品はこれを並べるだけにする。
 *
 * 文面と欄の決まりは事務所の委任状のひな形どおり:
 * - 法人の委任者は「法人名　代表者」を必ず刷り、生年月日の行を出さず、社印の注記にする
 * - 空の欄も行は残す（手書きで埋める欄として刷る）
 */
import type { Purpose } from './matters';

export type DocumentKind = 'both' | 'principal' | 'subdelegate' | 'principal-messenger' | 'messenger';

/** 使者（事務代行者）を立てる書類か。使者証明書は被相続人の案件でだけ作る */
export const usesMessenger = (documents: DocumentKind) => documents === 'principal-messenger' || documents === 'messenger';
export type NameMode = 'printed' | 'signature';

export type PrincipalInput = {
  kind: 'individual' | 'corporate';
  address: string;
  /** 個人は氏名、法人は法人名 */
  name: string;
  /** 法人だけ（役職と氏名） */
  representative: string;
  /** 和暦に直した生年月日（空なら手書き） */
  birthDate: string;
};

export type PowerOfAttorneyInput = {
  purpose: Purpose;
  documents: DocumentKind;
  /** false なら委任者の住所・生年月日を空欄で刷る */
  printDetails: boolean;
  nameMode: NameMode;
  deceased: { name: string; birthDate: string };
  principals: PrincipalInput[];
  /** 刷る委任事項（並べ済み） */
  matters: string[];
  /** 書類の日付（和暦）。空なら手書き */
  date: string;
  agent: { name: string; address: string; representative: string };
  subAgent: { name: string; address: string; birthDate: string } | null;
};

export type SheetRow = { label: string; value: string; seal?: string; sealNote?: string };

export type PowerOfAttorneySheet = {
  /** React の key と画面の見出しに使う（「1人目・委任状」など） */
  key: string;
  label: string;
  title: string;
  /** 上の表（委任状は受任者、復代理委任状は復代理人） */
  upperHeading: string;
  upperRows: SheetRow[];
  /** 表の下の本文（1要素1段落） */
  delegation: string[];
  matterHeading: string;
  matters: string[];
  closingItems: string[];
  date: string;
  principalHeading: string;
  principalRows: SheetRow[];
  principalNote?: string;
  /** 復代理委任状の末尾の代理人（＝受任会社）の表 */
  agentRows: SheetRow[] | null;
  /** 使者証明書は証明文から始め、使者と証明者の欄を並べる */
  messenger?: true;
};

const BLANK_NAME = '　　　　　　　　　';
const BLANK_DATE = '令和　　　年　　　月　　　日';
const BLANK_BIRTH = '　　　年　　　月　　　日';

const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join('　');

/** 委任者の氏名欄に刷る名前（空なら手書き） */
function principalName(principal: PrincipalInput, nameMode: NameMode): string {
  if (principal.kind === 'corporate') return join(principal.name, principal.representative);
  return nameMode === 'printed' ? principal.name.trim() : '';
}

function matterHeading(input: PowerOfAttorneyInput): string {
  if (input.purpose === 'personal') return '１．委任者本人の不動産証明の取得に関する下記の権限';
  const name = input.deceased.name.trim() || BLANK_NAME;
  const birth = input.deceased.birthDate.trim() || BLANK_BIRTH;
  return `１．被相続人　${name}（${birth}生）の相続手続きに関する下記の権限`;
}

function principalHeading(input: PowerOfAttorneyInput, principal: PrincipalInput, original: boolean): string {
  const prefix = original ? '本来の委任者' : '委任者';
  if (input.purpose === 'inheritance') return original ? `【${prefix}（相続人）】` : `【${prefix}（相続人及び受遺者）】`;
  return `【${prefix}（${principal.kind === 'corporate' ? '法人' : '本人'}）】`;
}

function principalRows(
  input: PowerOfAttorneyInput,
  principal: PrincipalInput,
  nameMode: NameMode,
  withSeal: boolean,
): SheetRow[] {
  const corporate = principal.kind === 'corporate';
  const seal = withSeal
    ? corporate
      ? { seal: '（社印）', sealNote: '法人名の入った社印を押印してください' }
      : { seal: '（印）' }
    : {};
  const rows: SheetRow[] = [
    { label: '住所', value: input.printDetails ? principal.address.trim() : '' },
    { label: '氏名', value: principalName(principal, nameMode), ...seal },
  ];
  // 法人に生年月日は無いので行ごと出さない
  if (!corporate) rows.push({ label: '生年月日', value: input.printDetails ? principal.birthDate.trim() : '' });
  return rows;
}

const agentRows = (input: PowerOfAttorneyInput, seal?: string): SheetRow[] => [
  { label: '所在地', value: input.agent.address.trim() },
  { label: '法人名・代表', value: join(input.agent.name, input.agent.representative), ...(seal ? { seal } : {}) },
];

const SUBDELEGATION_ITEM = '２．代理人の復代理人選任に関する一切の権限';
/** 使者は判断も書類の作成もしない。提出・受領などの事実行為だけを行わせる承諾にとどめる */
const MESSENGER_ITEM = '２．前項の権限の行使にあたり、申請書・届出書等の提出、交付申請、証明書・払戻書類等の受領その他これらに付随する事実行為を、受任者の補助者（使者・事務代行者）をして行わせることの承諾';

function principalSheet(input: PowerOfAttorneyInput, principal: PrincipalInput, index: number): PowerOfAttorneySheet {
  return {
    key: `${index}-principal`,
    label: `${index + 1}人目・委任状`,
    title: '委任状（原本還付希望）',
    upperHeading: '【受任者】',
    upperRows: agentRows(input),
    // 復委任・使者の承諾は下の「２．」にだけ書く（冒頭にも書くと重複する）
    delegation: ['私は、上記の者を代理人と定め、下記事項を委任します。'],
    matterHeading: matterHeading(input),
    matters: input.matters,
    closingItems: [usesMessenger(input.documents) ? MESSENGER_ITEM : SUBDELEGATION_ITEM, '３．本委任状の原本還付請求及び受領に関する一切の権限'],
    date: input.date.trim() || BLANK_DATE,
    principalHeading: principalHeading(input, principal, false),
    principalRows: principalRows(input, principal, input.nameMode, true),
    principalNote: principal.kind === 'individual'
      ? '※金融機関等提出の場合は実印を押印し、印鑑証明書を添付してください。'
      : undefined,
    agentRows: null,
  };
}

function subdelegateSheet(
  input: PowerOfAttorneyInput,
  principal: PrincipalInput,
  index: number,
  nameMode: NameMode,
): PowerOfAttorneySheet {
  const sub = input.subAgent;
  const name = principalName(principal, nameMode) || BLANK_NAME;
  return {
    key: `${index}-subdelegate`,
    label: `${index + 1}人目・復代理委任状`,
    title: '復代理委任状',
    upperHeading: '【復代理人】',
    upperRows: [
      { label: '住所', value: sub?.address.trim() ?? '' },
      { label: '氏名', value: sub?.name.trim() ?? '' },
      { label: '生年月日', value: sub?.birthDate.trim() || BLANK_BIRTH },
    ],
    delegation: [
      `私は、委任者　${name}　より受任した権限に基づき、${input.agent.name.trim()}　の職員である上記の者を復代理人と定め、下記事項を委任します。`,
    ],
    matterHeading: matterHeading(input),
    matters: input.matters,
    closingItems: ['２．本委任状の原本還付請求及び受領に関する一切の権限'],
    date: input.date.trim() || BLANK_DATE,
    principalHeading: principalHeading(input, principal, true),
    principalRows: principalRows(input, principal, nameMode, false),
    agentRows: agentRows(input, '（印）'),
  };
}

/** 使者証明書は委任者ごとではなく、案件と派遣職員の組み合わせで1枚発行する。 */
function messengerSheet(input: PowerOfAttorneyInput): PowerOfAttorneySheet {
  const name = input.deceased.name.trim() || BLANK_NAME;
  const principals = input.principals.map((principal) => principalName(principal, 'printed')).filter(Boolean).join('、') || BLANK_NAME;
  const birth = input.deceased.birthDate.trim() || BLANK_BIRTH;
  return {
    key: 'messenger',
    label: '使者証明書',
    title: '使者証明書',
    upperHeading: '【使者】',
    upperRows: [
      { label: '所属・役職', value: join(input.agent.name, '職員') },
      { label: '氏名', value: input.subAgent?.name.trim() ?? '' },
    ],
    delegation: [
      `下記の者を、当法人が委任者　${principals}　より受任した、被相続人　${name}（${birth}生）に係る相続手続に関する書類の提出・請求及び受領（原本還付物の受領を含む。）のための使者として証明いたします。`,
    ],
    matterHeading: '',
    matters: [],
    closingItems: [],
    date: input.date.trim() || BLANK_DATE,
    principalHeading: '【証明者（受任者）】',
    principalRows: agentRows(input, '（実印）'),
    agentRows: null,
    messenger: true,
  };
}

/** 委任者1人につき、委任状 → 復代理委任状 の順で並べる（作らない方は飛ばす）。使者証明書は最後に1枚 */
export function buildSheets(input: PowerOfAttorneyInput): PowerOfAttorneySheet[] {
  if (usesMessenger(input.documents)) {
    if (input.purpose !== 'inheritance') return [];
    const principalSheets = input.documents === 'principal-messenger'
      ? input.principals.map((principal, index) => principalSheet(input, principal, index))
      : [];
    return [...principalSheets, messengerSheet(input)];
  }
  return input.principals.flatMap((principal, index) => [
    ...(input.documents !== 'subdelegate' ? [principalSheet(input, principal, index)] : []),
    ...(input.documents !== 'principal' ? [subdelegateSheet(input, principal, index, input.nameMode)] : []),
  ]);
}
