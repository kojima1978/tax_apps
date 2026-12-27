import { Packer } from 'docx';
import { describe, expect, it } from 'vitest';
import { determineHeirs } from './heirs';
import { computeReserve } from './reserve';
import { amountShare, exampleCase, share } from './sample';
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
    expect(rows[1]!.who).toEqual(['☑ 甲野　花子 1／4', '☑ 甲野　一郎 3／4']);
    expect(rows[1]!.how).toEqual(['☑ そのまま渡す']);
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
    expect(how).toContain('6か月以内');
    expect(shareYen(null, body.dispositions[1], 'hanako')).toBe('');
    expect(shareYen(20_000_000, body.dispositions[1], 'hanako')).toContain('500万円');
  });
  it('金額と「残り」をそのまま出し、目安と合計も残額で計算する', () => {
    const body = exampleCase();
    body.dispositions[1]!.shares = [amountShare('ichiro', 10_000_000), share('hanako', 1, 4), share('sachiko', 3, 4)];
    expect(make(body).rows[1]!.who.slice(0, 3)).toEqual(['☑ 甲野　花子 残りの1／4', '☑ 甲野　一郎 1,000万円', '☑ 乙山　幸子 残りの3／4']);
    const item = body.dispositions[1];
    expect(['hanako', 'ichiro', 'sachiko'].map((id) => shareYen(20_000_000, item, id))).toEqual(['約250万円', '', '約750万円']);
    const totals = worksheetTotals(body, reserveOf(body));
    expect([totals.open, ...totals.rows.map((row) => row.amount)].reduce((sum, value) => sum + value, 0)).toBe(60_000_000);
    expect(totals.rows.find((row) => row.person.id === 'sachiko')!.amount).toBe(7_500_000);
  });
  it('あわせて決めることも、決まっていれば印を付ける。書き込み用は空欄のまま', () => {
    const body = exampleCase();
    body.dispositions = body.dispositions.slice(0, 2);
    body.dispositions[0]!.shares = [share('hanako', 1, 1, { kind: 'children', persons: [] })];
    body.dispositions[1]!.shares = [share('ichiro', 1, 1, { kind: 'persons', persons: [{ personId: 'taro', n: 1, d: 1 }] })];
    body.debts = [{ id: 'loan', name: '借入金', creditor: '', balance: 1_000_000, note: '' } as CaseBody['debts'][number]];
    body.provisions.debts.shares = [{ personId: 'hanako', n: 1, d: 3 }, { personId: 'ichiro', n: 2, d: 3 }];
    body.provisions.rites.personId = 'ichiro';
    const actor = { personId: null, name: '架空法律事務所', birthDate: '', address: '', occupation: '', isCorporation: true, bankrupt: false };
    body.provisions.executor.primary = actor;
    body.provisions.executor.next = { ...actor, personId: 'ichiro', name: '' };
    const rows = make(body).others.map((row) => row.options);
    expect(rows[0]).toEqual(['☑ 甲野　花子の分は、その人の子へ', `☑ 甲野　一郎の分は、${body.persons.find((person) => person.id === 'taro')!.name}へ`]);
    expect(rows[1]!.slice(0, 2)).toEqual(['☑ 甲野　花子 1／3', '☑ 甲野　一郎 2／3']);
    expect(rows[2]!.slice(-2)).toEqual(['☑ 架空法律事務所', '☑ 予備: 甲野　一郎']);
    expect(rows[3]!.filter((text) => text.startsWith('☑'))).toEqual(['☑ 甲野　一郎']);
    expect(make(body, false).others.flatMap((row) => row.options).some((text) => text.includes('☑'))).toBe(false);
  });
  it('Word に書き出せる', async () => {
    const body = exampleCase();
    expect((await Packer.toBuffer(worksheetWord(body, make(body), TODAY))).length).toBeGreaterThan(3000);
  });
});
