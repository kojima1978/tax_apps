import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { determineHeirs } from './heirs';
import { computeReserve } from './reserve';
import { exampleCase } from './sample';
import type { CaseBody } from './schema';
import { worksheetWord } from './word';
import { shareYen, worksheet, worksheetTotals } from './worksheet';

const TODAY = '2026-12-25';
const reserveOf = (body: CaseBody) => computeReserve(body, determineHeirs(body), TODAY);
const make = (body: CaseBody, filled = true) => worksheet(body, reserveOf(body), filled);

describe('相談シート', () => {
  it('決めた財産には印と割合、決めていない財産には書き込む空欄を出す', () => {
    const body = exampleCase();
    body.dispositions = body.dispositions.filter((item) => item.id !== 'd3');
    const { rows } = make(body);
    expect(rows.map((row) => row.key)).toEqual(['home', 'bank', 'stock', 'whole']);
    expect(rows[1]!.who.slice(0, 2)).toEqual(['☑ 甲野　花子 1／4', '☑ 甲野　一郎 3／4']);
    expect(rows[1]!.how[0]).toBe('☑ そのまま渡す');
    expect(rows[2]!.who.every((text) => text.startsWith('□') && text.includes('／'))).toBe(true);
    expect(rows[2]!.how[0]).toBe('□ そのまま渡す');
  });
  it('書き込み用は、決めた内容も金額の合計も出さず、書き足す行を付ける', () => {
    const sheet = make(exampleCase(), false);
    expect(sheet.rows).toHaveLength(7);
    expect(JSON.stringify(sheet)).not.toContain('☑');
    expect(sheet.totals).toEqual([]);
  });
  it('人ごとの合計と未定の分を足すと、財産の合計になる', () => {
    const body = exampleCase();
    const full = worksheetTotals(body, reserveOf(body));
    expect(full.open).toBe(0);
    expect(full.rows.reduce((sum, row) => sum + row.amount, 0)).toBe(60_000_000);
    body.dispositions = [];
    const none = worksheetTotals(body, reserveOf(body));
    expect(none).toMatchObject({ open: 60_000_000, openPercent: '100%' });
    body.assets = [];
    expect(worksheetTotals(body, reserveOf(body)).openPercent).toBe('－');
  });
  it('まとめて渡すときは、財産ごとの欄に「財産すべて」のとおりと出す', () => {
    const body = exampleCase();
    body.dispositions = [{ ...body.dispositions[0]!, mode: 'all', assetIds: [] }];
    const { rows } = make(body);
    expect(rows[0]!.who).toEqual(['「財産すべて」のとおり']);
    expect(rows.at(-1)!.what).toBe('財産すべて');
  });
  it('代償金とお願いごとは中身まで出す。1人分の目安は1万円単位', () => {
    const body = exampleCase();
    body.dispositions[0]!.obligations = [
      { id: 'a', kind: 'compensation', payerId: 'hanako', payeeId: 'sachiko', amount: 5_000_000, months: 6, content: '' },
      { id: 'b', kind: 'burden', payerId: 'hanako', payeeId: null, amount: null, months: null, content: 'お墓の手入れ' },
    ];
    const how = make(body).rows[0]!.how.join();
    expect(how).toContain('☑ 甲野　花子が乙山　幸子へ5,000,000円を払う');
    expect(how).toContain('お墓の手入れ');
    expect(shareYen(null, { n: 1, d: 2 })).toBe('');
    expect(shareYen(20_000_000, { n: 1, d: 4 })).toContain('500万円');
  });
  it('Word に書き出せる', async () => {
    const body = exampleCase();
    expect((await Packer.toBuffer(worksheetWord(body, make(body), TODAY))).length).toBeGreaterThan(3000);
  });
});
