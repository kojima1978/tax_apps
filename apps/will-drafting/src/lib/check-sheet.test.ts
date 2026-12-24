import { describe, expect, it } from 'vitest';
import { checkSheet, checkSheetTables } from './check-sheet';
import { buildChecks } from './checks';
import { seedTemplates } from './clause-templates';
import { determineHeirs } from './heirs';
import { computeReserve } from './reserve';
import { asset, exampleCase } from './sample';
import type { CaseBody } from './schema';

const TODAY = '2026-12-25';
const sheetOf = (change: (body: CaseBody) => void = () => {}) => {
  const body = exampleCase();
  change(body);
  const heirs = determineHeirs(body);
  return checkSheet(body, heirs, buildChecks({ body, heirs, reserve: computeReserve(body, heirs, TODAY), templates: seedTemplates(), today: TODAY }));
};

describe('お客様と確認する紙', () => {
  it('ご家族と財産の一覧を、ご本人から順に出す', () => {
    const sheet = sheetOf();
    expect(sheet.family.map((row) => row.relation)).toEqual(['ご本人', '妻', '長男', '長女', '孫']);
    expect(sheet.assets.map((group) => group.label)).toEqual(['不動産　1件　小計 30,000,000円', '預貯金・有価証券　2件　小計 30,000,000円']);
    expect(sheet.debts).toHaveLength(1);
  });
  it('決まっていないことを、お客様への質問にする', () => {
    const sheet = sheetOf((body) => { body.assets.push(asset('car', 'other', null)); body.provisions.executor.primary = null; });
    const keys = sheet.decisions.map((row) => row.key);
    expect(keys).toEqual(expect.arrayContaining(['nobody-car', 'executor', 'residue']));
    expect(sheet.assets.at(-1)!.rows[0].missing).toContain('内容（');
  });
  it('事務所の中で直すことや、本人の判断能力のことは載せない', () => {
    const text = JSON.stringify(checkSheetTables(sheetOf((body) => { body.dispositions[0].shares[0].d = 2; })));
    for (const word of ['判断能力', '1/1', '条文', '合計が']) expect(text).not.toContain(word);
  });
  it('表の幅が A4 縦の本文幅に合い、列の数がそろう', () => {
    for (const table of checkSheetTables(sheetOf())) {
      expect(table.widths.reduce((total, width) => total + width, 0)).toBe(178);
      for (const row of table.rows) expect([1, table.head.length]).toContain(row.length);
    }
  });
});
