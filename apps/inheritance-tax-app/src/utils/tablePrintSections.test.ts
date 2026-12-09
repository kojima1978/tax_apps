import { describe, expect, it } from 'vitest';
import {
  ALL_TABLE_PRINT_SECTION_IDS,
  OPTIONAL_TABLE_PRINT_SECTIONS,
  tablePrintSelection,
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

  it('追加の表を選ばなければ相続税早見表だけを刷る', () => {
    expect(tablePrintSectionClasses(ALL_TABLE_PRINT_SECTION_IDS, tablePrintSelection(set()))).toEqual({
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

describe('tablePrintSelection', () => {
  it('選択の対象は加重平均適用税率表と相続税の速算表だけ', () => {
    expect(OPTIONAL_TABLE_PRINT_SECTIONS.map(s => s.id)).toEqual(['bracketRate', 'taxBracket']);
  });

  it('相続税早見表は選ばなくても必ず印刷対象に入る', () => {
    expect([...tablePrintSelection(set())]).toEqual(['taxTable']);
    expect([...tablePrintSelection(set('taxBracket'))]).toEqual(['taxTable', 'taxBracket']);
  });
});
