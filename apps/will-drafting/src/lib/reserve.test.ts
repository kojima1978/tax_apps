import { describe, expect, it } from 'vitest';
import { floorYen } from './fraction';
import { determineHeirs } from './heirs';
import { computeReserve, isGiftInBase, shortages } from './reserve';
import { amountShare, exampleCase, give, portion, share } from './sample';
import type { CaseBody } from './schema';

const TODAY = '2026-12-25';
const run = (body: CaseBody) => computeReserve(body, determineHeirs(body), TODAY);
const shortageOf = (body: CaseBody, id: string) => floorYen(run(body).rows.find((row) => row.personId === id)!.shortage);
const edit = (change: (body: CaseBody) => void) => { const body = exampleCase(); change(body); return body; };

describe('遺留分の試算', () => {
  it('SPEC 4.5 例1', () => {
    const result = run(exampleCase());
    expect(floorYen(result.base)).toBe(60_000_000);
    expect(result.debtRule).toBe('will');
    expect(['hanako', 'ichiro', 'sachiko'].map((id) => shortageOf(exampleCase(), id))).toEqual([-14_000_000, -17_500_000, 1_500_000]);
    expect(shortages(result).map((row) => row.personId)).toEqual(['sachiko']);
  });
  it('例1で債務の負担を決めない', () => {
    const body = edit((b) => { b.provisions.debts.shares = []; });
    expect(run(body).debtRule).toBe('legal');
    expect(shortageOf(body, 'sachiko')).toBe(3_000_000);
  });
  it('預貯金の金額の指定は、金額と残額で取り分にする', () => {
    const body = edit((b) => { b.dispositions[1].shares = [amountShare('ichiro', 15_000_000), share('hanako')]; });
    expect(run(body).blockers).toEqual([]);
    // 割合の 4分の3 と 1500万円は同じ額なので、例1と同じになる
    expect(['hanako', 'ichiro', 'sachiko'].map((id) => shortageOf(body, id))).toEqual([-14_000_000, -17_500_000, 1_500_000]);
  });
  it('金額を受け取る人が先に亡くなっていれば、予備の人がその額を受け取る', () => {
    const body = edit((b) => { b.persons[1].deceased = true; b.dispositions[1].shares = [amountShare('ichiro', 15_000_000, { kind: 'persons', persons: [portion('sachiko')] }), share('hanako')]; });
    expect(run(body).blockers).toEqual([]);
    expect(shortageOf(body, 'sachiko')).toBeLessThan(0);
  });
  it.each([
    ['合計が評価額を超える', [amountShare('ichiro', 20_000_001), share('hanako')], '超えている'],
    ['残りの人がいない', [amountShare('ichiro', 1), amountShare('hanako', 1)], '残り'],
    ['金額が空', [amountShare('ichiro', 0), share('hanako')], '金額の入っていない'],
  ])('%sときは不足額を出さない', (_, shares, word) => {
    const result = run(edit((b) => { b.dispositions[1].shares = shares; }));
    expect(result.blockers.join()).toContain(word);
    expect(shortages(result)).toEqual([]);
  });
  it('未評価の財産があれば不足額を出さない', () => {
    const result = run(edit((b) => { b.assets[0].value = null; }));
    expect(result.blockers).toContain('未評価の財産があるため');
    expect(shortages(result)).toEqual([]);
  });
  it('基礎財産が0以下なら遺留分額は0', () => {
    const result = run(edit((b) => { b.debts[0].balance = 90_000_000; }));
    expect(result.rows.every((row) => floorYen(row.reserveAmount) === 0)).toBe(true);
  });
  it('10年より前の贈与は基礎財産に入れず、差し引きには入れる', () => {
    const body = edit((b) => { b.gifts[0].date = '2010-01-01'; });
    expect(floorYen(run(body).base)).toBe(54_000_000);
    expect(shortageOf(body, 'sachiko')).toBe(750_000);
  });
  it('決めていない財産は法定相続分で受け取る', () => {
    const body = edit((b) => { b.dispositions = b.dispositions.filter((item) => item.id !== 'd3'); });
    // 株式1,000万円の 1/4 を差し引くので不足なし
    expect(shortageOf(body, 'sachiko')).toBe(-1_000_000);
  });
  it('残り全部は、ほかで決めていない財産だけに効く', () => {
    const body = edit((b) => { b.dispositions[2] = give('d3', [], [share('sachiko')], { mode: 'residue' }); });
    expect(floorYen(run(body).rows.find((row) => row.personId === 'sachiko')!.received)).toBe(10_000_000);
  });
  it('全財産を1人に渡すと、債務もその人が引き継ぐ', () => {
    const body = edit((b) => { b.provisions.debts.shares = []; b.dispositions = [give('d', [], [share('ichiro')], { mode: 'all' })]; });
    expect(run(body).debtRule).toBe('all');
    expect(shortageOf(body, 'sachiko')).toBe(1_500_000);
    expect(shortageOf(body, 'hanako')).toBe(15_000_000);
  });
  it('割合で渡すと、債務もその割合', () => {
    const body = edit((b) => { b.provisions.debts.shares = []; b.dispositions = [give('d', [], [share('ichiro', 2, 3), share('hanako', 1, 3)], { mode: 'ratio' })]; });
    expect(floorYen(run(body).rows.find((row) => row.personId === 'ichiro')!.debts)).toBe(4_000_000);
  });
  it('代償金は払う人から引き、受け取る人に足す', () => {
    const body = edit((b) => { b.dispositions[2].obligations = [{ id: 'o', kind: 'compensation', payerId: 'ichiro', payeeId: 'sachiko', amount: 1_000_000, months: 6, content: '' }]; });
    expect(shortageOf(body, 'sachiko')).toBe(500_000);
    expect(shortageOf(body, 'ichiro')).toBe(-16_500_000);
  });
  it('配偶者居住権は配偶者に足し、建物を受け取る人から引く', () => {
    const body = edit((b) => {
      b.dispositions[0] = give('d1', ['home'], [share('ichiro')]);
      b.provisions.residence = { ...b.provisions.residence, enabled: true, personId: 'hanako', buildingAssetId: 'home', buildingValue: 8_000_000 };
    });
    const received = Object.fromEntries(run(body).rows.map((row) => [row.personId, floorYen(row.received)]));
    expect(received).toMatchObject({ hanako: 13_000_000, ichiro: 47_000_000 });
  });
  it('亡くなっている受取人の分は予備の受取人へ', () => {
    const body = edit((b) => { b.persons[1].deceased = true; });
    expect(floorYen(run(body).rows.find((row) => row.personId === 'taro')!.received)).toBe(15_000_000);
  });
  it('1円未満は最後に1回だけ切り捨てる', () => {
    const body = edit((b) => { b.gifts = []; b.debts = []; b.provisions.debts.shares = []; b.assets = [{ ...b.assets[0], value: 100 }]; b.dispositions = [give('d', ['home'], [share('hanako')])]; });
    expect(shortageOf(body, 'sachiko')).toBe(12); // 100 × 1/8 = 12.5
  });
});

describe('贈与を基礎財産に入れるかの初期値', () => {
  const gift = exampleCase().gifts[0];
  it.each([
    ['相続人・10年以内', { date: '2016-12-25' }, true, true],
    ['相続人・10年より前', { date: '2016-12-24' }, true, false],
    ['相続人・生計の資本でない', { date: '2025-01-01', specialBenefit: false }, true, false],
    ['相続人以外・1年以内', { date: '2025-12-25' }, false, true],
    ['相続人以外・1年より前', { date: '2025-12-24' }, false, false],
    ['職員が入れると決めた', { date: '2000-01-01', includeInBase: 'yes' as const }, false, true],
    ['職員が入れないと決めた', { date: '2026-01-01', includeInBase: 'no' as const }, true, false],
  ])('%s', (_label, change, isHeir, expected) => expect(isGiftInBase({ ...gift, ...change }, isHeir, TODAY)).toBe(expected));
});

it('債務の負担が2人なら割合どおり', () => {
  const body = edit((b) => { b.provisions.debts.shares = [portion('hanako', 1, 2), portion('ichiro', 1, 2)]; });
  expect(floorYen(run(body).rows.find((row) => row.personId === 'ichiro')!.debts)).toBe(3_000_000);
});
