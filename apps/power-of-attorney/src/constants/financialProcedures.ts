export const REGIONS = ['徳島県', '香川県', '愛媛県', '高知県', '全国・その他'] as const;
export const INSTITUTION_TYPES = ['地方銀行', '第二地方銀行', '信用金庫', '信用組合', 'JAバンク', 'JFマリンバンク', '労働金庫', 'ゆうちょ銀行', '都市銀行', '信託銀行', 'その他の銀行', '証券会社'] as const;
export const PROCEDURE_TYPES = [
  { id: 'balance', label: '残高証明書' },
  { id: 'transactions', label: '取引履歴・入出金明細' },
  { id: 'transfer', label: '名義変更' },
  { id: 'closure', label: '解約・払戻し' },
] as const;

export type Region = typeof REGIONS[number];
export type InstitutionType = typeof INSTITUTION_TYPES[number];
export type ProcedureType = typeof PROCEDURE_TYPES[number]['id'];

export const PROCEDURE_FIELDS = [
  { key: 'documents', label: '必要書類' },
  { key: 'submission', label: '申込方法・受付窓口' },
  { key: 'fees', label: '手数料・所要日数' },
  { key: 'notes', label: '注意事項・支店ごとの扱い' },
  { key: 'formUrl', label: '所定様式・書類のURL' },
  { key: 'sourceUrl', label: '公式案内のURL' },
  { key: 'contact', label: '確認先・出典メモ' },
  { key: 'checkedOn', label: '確認日' },
] as const;

export type Procedure = Record<typeof PROCEDURE_FIELDS[number]['key'], string>;
export type InstitutionInput = {
  name: string;
  aliases: string;
  region: Region;
  kind: InstitutionType;
  website: string;
  nameCheckedOn: string;
  procedures: Partial<Record<ProcedureType, Procedure>>;
};
export type ProcedureRef = { id: number; uuid: string };
export type Institution = InstitutionInput & {
  id: number;
  uuid: string;
  version: number;
  updatedAt: string;
  procedureRefs: Record<ProcedureType, ProcedureRef>;
};

export function emptyProcedure(): Procedure {
  return { documents: '', submission: '', fees: '', notes: '', formUrl: '', sourceUrl: '', contact: '', checkedOn: '' };
}

export function emptyInstitution(): InstitutionInput {
  return { name: '', aliases: '', region: '徳島県', kind: '地方銀行', website: '', nameCheckedOn: '', procedures: {} };
}
