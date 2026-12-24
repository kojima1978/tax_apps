import { PROCEDURE_TYPES, type InstitutionInput, type Procedure, type ProcedureType } from '../../constants/financialProcedures.js';

export type InstitutionField = 'name' | 'website' | 'nameCheckedOn' | keyof Procedure;
/** 誤りのある欄。procedureType が無ければ基本情報の欄 */
export type InstitutionError = { field: InstitutionField; procedureType?: ProcedureType; message: string };

const URL_ERROR = 'URLは http:// または https:// から始まる形で入力してください。';
const DATE_ERROR = '日付を正しく入力してください。';

export function isUrlOrEmpty(value: string): boolean {
  if (!value) return true;
  const parsed = URL.canParse(value) ? new URL(value) : null;
  return !!parsed && ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
}

function isDateOrEmpty(value: string): boolean {
  if (!value) return true;
  const parsed = new Date(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** 保存できない最初の欄を返す。画面とサーバーの両方が使う */
export function findInstitutionError(input: InstitutionInput): InstitutionError | null {
  if (!input.name.trim()) return { field: 'name', message: '金融機関名を入力してください。' };
  if (!isUrlOrEmpty(input.website.trim())) return { field: 'website', message: URL_ERROR };
  if (!isDateOrEmpty(input.nameCheckedOn)) return { field: 'nameCheckedOn', message: DATE_ERROR };
  for (const { id: procedureType } of PROCEDURE_TYPES) {
    const procedure = input.procedures[procedureType];
    if (!procedure) continue;
    for (const field of ['formUrl', 'sourceUrl'] as const) {
      if (!isUrlOrEmpty(procedure[field].trim())) return { field, procedureType, message: URL_ERROR };
    }
    if (!isDateOrEmpty(procedure.checkedOn)) return { field: 'checkedOn', procedureType, message: DATE_ERROR };
    if (procedure.checkedOn && !procedure.sourceUrl.trim() && !procedure.contact.trim()) {
      return { field: 'contact', procedureType, message: '確認日を入れる場合は、公式案内のURLか確認先を入力してください。' };
    }
  }
  return null;
}

/** 編集で中身が変わったか。空欄だけの手続きは未登録と同じに扱う */
export function isInstitutionChanged(before: InstitutionInput, after: InstitutionInput): boolean {
  const key = ({ name, aliases, region, kind, website, nameCheckedOn, procedures }: InstitutionInput) => JSON.stringify([
    name, aliases, region, kind, website, nameCheckedOn,
    PROCEDURE_TYPES.map(({ id }) => {
      const entries = Object.entries(procedures[id] ?? {}).filter(([, value]) => value);
      return entries.sort(([a], [b]) => a.localeCompare(b));
    }),
  ]);
  return key(before) !== key(after);
}
