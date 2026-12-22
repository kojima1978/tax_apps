import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { makeGetField, sampleCompany, sampleGetField } from '@/__tests__/walkthrough/sampleCompany';
import { createIndustryDataset, EMPTY_INDUSTRY_DATASET, type IndustryDataset } from '@/data/industryDataset';
import { TABS } from '@/data/constants';
import type { TableId, TableProps } from '@/types/form';
import { nextMissingField, REQUIRED_CELLS, requiredFields, requiredFieldsOf, type RequiredField } from '../requiredFields';
import { Table1_1Grid as Table1_1 } from '../tables/Table1_1Grid';
import { Table1_2 } from '../tables/table1-2';
import { Table2, printTablesForJudgment } from '../tables/table2';
import { Table3 } from '../tables/table3';
import { Table4_1, Table4_2 } from '../tables/table4';
import { Table5 } from '../tables/table5';
import { Table6 } from '../tables/table6';
import { Table7_1, Table7_2, Table7_3 } from '../tables/table7';

let provided: IndustryDataset = EMPTY_INDUSTRY_DATASET;
vi.mock('@/data/IndustryDataProvider', () => ({ useIndustryDataset: () => provided }));

type GetField = TableProps['getField'];
type Fields = Record<string, string>;

const industry = createIndustryDataset({
  years: [{
    label: '令和8年分', era: '令和', eraYear: 8, gregorianYear: 2026,
    categories: [
      { number: 1, largeName: '製造業', middleName: '', smallName: '', name: '製造業', level: 'LARGE' as const },
      { number: 2, largeName: '製造業', middleName: '化学工業', smallName: '', name: '化学工業', level: 'MIDDLE' as const },
    ].map((category) => ({
      ...category, dividend: 5, profit: 50, netAsset: 500, previousYearAveragePrice: 400, monthlyPrices: [],
    })),
  }],
});

const withFields = (patch: Partial<Record<TableId, Fields>>): GetField => {
  const merged = { ...sampleCompany };
  for (const [bucket, fields] of Object.entries(patch) as [TableId, Fields][]) {
    merged[bucket] = { ...merged[bucket], ...fields };
  }
  return makeGetField(merged);
};
const missingNames = (tab: TableId, getField: GetField) =>
  requiredFieldsOf(tab, getField, industry).filter((field) => field.empty).map((field) => field.name);

const COMPONENTS: Partial<Record<TableId, React.ComponentType<TableProps>>> = {
  table1_1: Table1_1, table1_2: Table1_2, table2: Table2, table3: Table3,
  table4_1: Table4_1, table4_2: Table4_2, table5: Table5, table6: Table6,
  table7_1: Table7_1, table7_2: Table7_2, table7_3: Table7_3,
};

/** 画面に出る「計算に必須」（aria-required）の欄を、DOM の並び順で拾う */
function requiredOnScreen(tab: TableId, getField: GetField): string[] {
  const Table = COMPONENTS[tab]!;
  const html = renderToStaticMarkup(<Table getField={getField} updateField={() => {}} />);
  const names = [...html.matchAll(/<[a-z]+ [^>]*aria-required="true"[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => !/ (disabled|readOnly|readonly)=""/.test(tag))
    .map((tag) => / (?:name|data-field)="([^"]+)"/.exec(tag)?.[1] ?? `欄の名前が無い: ${tag}`);
  return [...new Set(names)];
}

describe('全表の必須入力欄', () => {
  const cases: [string, GetField][] = [
    ['未入力', () => ''],
    ['入力済みの会社', sampleGetField],
    ['構成比100％', withFields({ table1_1: { f24: '100' } })],
    ['医療法人', withFields({ table1_1: { medical: '1' } })],
  ];
  for (const [name, getField] of cases) {
    it(`画面の薄い水色の欄と、並び順まで一致する（${name}）`, () => {
      provided = industry;
      for (const { id } of TABS) {
        expect(requiredFieldsOf(id, getField, industry).map((field) => field.name), id)
          .toEqual(requiredOnScreen(id, getField));
      }
    });
  }

  it('必須欄を持つ表がすべて登録されている', () => {
    provided = industry;
    const onScreen = TABS.map((tab) => tab.id).filter((id) => requiredOnScreen(id, () => '').length > 0);
    expect(onScreen).toEqual(TABS.map((tab) => tab.id).filter((id) => REQUIRED_CELLS[id] !== undefined));
  });

  it('未選択でも「令和」が出る元号は空欄に数えない', () => {
    const missing = missingNames('table1_1', () => '');
    expect(missing).toContain('table1_1.f14_y');
    expect(missing).not.toContain('table1_1.f14_g');
  });

  it('選択肢に無い値が残っているプルダウンは、画面どおり空欄に数える', () => {
    expect(missingNames('table1_1', withFields({ table1_1: { f23: '999' } }))).toContain('table1_1.f23');
    expect(missingNames('table1_1', withFields({ table1_1: { f23: '2' } }))).not.toContain('table1_1.f23');
  });

  it('構成比の累計が100％に達したら、それより下の業種目番号は必須にしない', () => {
    const numbers = (fields: Fields) => requiredFieldsOf('table1_1', withFields({ table1_1: fields }), industry)
      .map((field) => field.name).filter((name) => /\.f2[369]$/.test(name));
    expect(numbers({ f24: '60', f27: '' })).toEqual(['table1_1.f23', 'table1_1.f26', 'table1_1.f29']);
    expect(numbers({ f24: '60', f27: '40' })).toEqual(['table1_1.f23', 'table1_1.f26']);
    expect(numbers({ f24: '100', f27: '' })).toEqual(['table1_1.f23']);
  });

  it('6つのセルに分かれる業種区分は1件に数える', () => {
    expect(missingNames('table1_2', () => '').filter((name) => name === 'table1_2.gyoshu')).toHaveLength(1);
  });

  it('記載対象でない表の空欄は数えない（開業前又は休業中の会社の第４表）', () => {
    const count = (tabs: readonly TableId[]) =>
      new Set(requiredFields((tab) => tabs.includes(tab), () => '', industry).map((field) => field.tab));
    expect(count(printTablesForJudgment(() => '').tables)).toEqual(new Set(['table1_1', 'table1_2', 'table4_1', 'table4_2']));
    expect(count(['table1_1', 'table1_2', 'table2', 'table5', 'table6'])).toEqual(new Set(['table1_1', 'table1_2']));
  });
});

describe('次の未入力欄', () => {
  const field = (tab: TableId, name: string): RequiredField => ({ tab, name, empty: true });
  const missing = [field('table1_1', 'a'), field('table1_1', 'b'), field('table4_1', 'c')];
  it('表示中の表の後ろ → 後ろの表 → 先頭、の順に回る', () => {
    expect(nextMissingField(missing, 'table1_1', () => true)?.name).toBe('a');
    expect(nextMissingField(missing, 'table1_1', (name) => name === 'b')?.name).toBe('b');
    expect(nextMissingField(missing, 'table1_1', () => false)?.name).toBe('c');
    expect(nextMissingField(missing, 'table4_1', () => false)?.name).toBe('a');
    expect(nextMissingField(missing, 'table2', () => true)?.name).toBe('c');
    expect(nextMissingField([], 'table2', () => true)).toBeUndefined();
  });
});
