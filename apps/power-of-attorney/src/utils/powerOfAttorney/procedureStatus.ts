import { PROCEDURE_TYPES, type InstitutionInput, type Procedure, type ProcedureType } from '@/constants/financialProcedures';

/** 手続きの欄に1つでも中身があれば「登録あり」。空文字だけの手続きは未登録と同じに扱う */
export const isProcedureFilled = (procedure: Procedure | undefined): boolean =>
  !!procedure && Object.values(procedure).some((value) => value.trim() !== '');

/** 中身のある手続きの種類を、タブの並び（PROCEDURE_TYPES）の順で返す */
export const filledProcedureTypes = (procedures: InstitutionInput['procedures']): ProcedureType[] =>
  PROCEDURE_TYPES.filter(({ id }) => isProcedureFilled(procedures[id])).map(({ id }) => id);
