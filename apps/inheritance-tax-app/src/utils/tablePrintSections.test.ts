import { describe, expect, it } from 'vitest';
import {
  ALL_TABLE_PRINT_SECTION_IDS,
  DEFAULT_TABLE_PRINT_SECTION_IDS,
  tablePrintSectionClasses,
  type TablePrintSectionId,
} from './tablePrintSections';

const set = (...ids: TablePrintSectionId[]) => new Set(ids);

describe('tablePrintSectionClasses', () => {
  it('全部選ぶと先頭以外の前で改ページする', () => {
    expect(tablePrintSectionClasses(ALL_TABLE_PRINT_SECTION_IDS, set(...ALL_TABLE_PRINT_SECTION_IDS))).toEqual({
      taxTable: '',
      bracketRate: 'print-page-break',
      taxBracket: 'print-page-break',
    });
  });

  it('加重平均適用税率表だけなら改ページせず、ほかは印刷から外す', () => {
    expect(tablePrintSectionClasses(ALL_TABLE_PRINT_SECTION_IDS, set('bracketRate'))).toEqual({
      taxTable: 'print-excluded',
      bracketRate: '',
      taxBracket: 'print-excluded',
    });
  });

  it('早見表を外すと2番目以降の先頭が改ページしない', () => {
    expect(tablePrintSectionClasses(ALL_TABLE_PRINT_SECTION_IDS, set('bracketRate', 'taxBracket'))).toEqual({
      taxTable: 'print-excluded',
      bracketRate: '',
      taxBracket: 'print-page-break',
    });
  });

  it('既定では相続税早見表だけを刷り、加重平均適用税率表より下は外す', () => {
    expect(tablePrintSectionClasses(ALL_TABLE_PRINT_SECTION_IDS, set(...DEFAULT_TABLE_PRINT_SECTION_IDS))).toEqual({
      taxTable: '',
      bracketRate: 'print-excluded',
      taxBracket: 'print-excluded',
    });
  });

  it('計算前（速算表だけ）は選択に関係なく速算表を先頭として刷る', () => {
    expect(tablePrintSectionClasses(['taxBracket'], set('taxBracket'))).toEqual({
      taxTable: '',
      bracketRate: '',
      taxBracket: '',
    });
  });
});
