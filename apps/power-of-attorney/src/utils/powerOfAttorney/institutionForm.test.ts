import { describe, expect, it } from 'vitest';
import { emptyInstitution, emptyProcedure } from '@/constants/financialProcedures';
import { findInstitutionError, isInstitutionChanged } from './institutionForm';

const base = { ...emptyInstitution(), name: '架空銀行' };

describe('findInstitutionError', () => {
  it('正しい入力は通す', () => {
    expect(findInstitutionError(base)).toBeNull();
    expect(findInstitutionError({
      ...base, website: 'https://example.invalid/',
      procedures: { closure: { ...emptyProcedure(), checkedOn: '2026-12-01', contact: '相続係' } },
    })).toBeNull();
  });

  it('誤りのある欄と手続きの種類を返す', () => {
    expect(findInstitutionError({ ...base, name: ' ' })).toMatchObject({ field: 'name' });
    expect(findInstitutionError({ ...base, website: 'www.example.invalid' })).toMatchObject({ field: 'website' });
    expect(findInstitutionError({ ...base, nameCheckedOn: '2026-02-30' })).toMatchObject({ field: 'nameCheckedOn' });
    expect(findInstitutionError({ ...base, procedures: { transfer: { ...emptyProcedure(), formUrl: 'javascript:noop' } } }))
      .toMatchObject({ field: 'formUrl', procedureType: 'transfer' });
    expect(findInstitutionError({ ...base, procedures: { closure: { ...emptyProcedure(), checkedOn: '2026-12-01' } } }))
      .toMatchObject({ field: 'contact', procedureType: 'closure' });
  });
});

describe('isInstitutionChanged', () => {
  it('入れて消しただけの手続きは変更に数えない', () => {
    expect(isInstitutionChanged(base, { ...base, procedures: { balance: emptyProcedure() } })).toBe(false);
    expect(isInstitutionChanged(base, { ...base, procedures: { balance: { ...emptyProcedure(), notes: '注意' } } })).toBe(true);
    expect(isInstitutionChanged(base, { ...base, region: '香川県' })).toBe(true);
  });
});
