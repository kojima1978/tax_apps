import { describe, expect, it } from 'vitest';
import { buildChecks } from './checks';
import { seedTemplates } from './clause-templates';
import { composeWill } from './compose';
import { determineHeirs } from './heirs';
import { computeReserve } from './reserve';
import { amountShare, asset, exampleCase, give, portion, share } from './sample';
import { emptyActor, emptyPerson, findBrokenReference, type CaseBody } from './schema';

const TODAY = '2026-12-25';
const templates = seedTemplates();
const ids = (body: CaseBody) => {
  const heirs = determineHeirs(body);
  return buildChecks({ body, heirs, reserve: computeReserve(body, heirs, TODAY), templates, today: TODAY }).map((item) => item.id);
};
const edit = (change: (body: CaseBody) => void) => { const body = exampleCase(); change(body); return body; };

/** 「直す」も「相談する」も出ない案件 */
const clean = () => edit((b) => {
  const spare = { kind: 'persons' as const, persons: [portion('taro')] };
  b.gifts = [];
  b.assets = b.assets.filter((entry) => entry.type !== 'land');
  b.dispositions = [
    give('d2', ['bank'], [share('sachiko', 1, 1, spare)]),
    give('d3', ['stock'], [share('ichiro', 1, 1, spare)]),
    give('w', [], [share('hanako', 1, 1, spare)], { mode: 'residue' }),
  ];
  b.assets.push(asset('cash', 'movable', 30_000_000, { item: '現金', feature: '金庫の中' }));
  b.provisions.executor.primary = { ...emptyActor(), name: '丁田　四郎', birthDate: '1970-01-01' };
  b.provisions.revocation.status = 'none';
  b.capacityReviewed = true;
});

it('問題のない案件には何も出ない', () => expect(ids(clean())).toEqual([]));

/** clean() を1か所だけ崩すと、その行が出る */
describe('6.1・6.2・6.3 の各行', () => {
  const residence = (b: CaseBody) => Object.assign(b.provisions.residence, { enabled: true, personId: 'hanako', buildingAssetId: 'bank', buildingValue: 1, landValue: 1 });
  const land = (b: CaseBody, shares = [share('ichiro')], type: 'land' | 'farmland' | 'leasehold' | 'unlistedShares' = 'land') => { b.assets.push(asset('p', type, 1)); b.dispositions.push(give('dp', ['p'], shares)); };
  const other = { ...emptyPerson('f', 'other'), name: '丙川　三郎' };
  it.each<[string, string, (b: CaseBody) => void]>([
    ['割合の合計', 'sum-d2', (b) => { b.dispositions[0].shares[0].d = 2; }],
    ['渡す人がいない', 'nobody-cash', (b) => { b.dispositions.pop(); }],
    ['居住権の相手', 'residence-person', (b) => { residence(b).personId = 'ichiro'; }],
    ['居住権の建物の共有', 'residence-shared', (b) => { residence(b).sharedWithOthers = true; }],
    ['居住権の評価額', 'residence-value-bank', (b) => { residence(b).buildingValue = 99_000_000; }],
    ['特定に要る項目', 'missing-bank', (b) => { b.assets[0].details.accountNumber = ' '; }],
    ['遺言者の年齢', 'testator-age', (b) => { b.testator.birthDate = '2012-01-01'; }],
    ['未成年の執行者', 'executor-primary', (b) => { b.provisions.executor.primary = emptyActor('taro'); }],
    ['破産した執行者', 'executor-primary', (b) => { b.provisions.executor.primary!.bankrupt = true; }],
    ['受け取る人が死亡', 'dead-d2-sachiko', (b) => { b.persons[2].deceased = true; }],
    ['売るのに執行者がいない', 'no-executor', (b) => { b.dispositions[0].mode = 'liquidate'; b.provisions.executor.primary = null; }],
    ['遺留分の不足', 'reserve-sachiko', (b) => { b.dispositions[0].shares = [share('ichiro')]; }],
    ['未評価', 'unvalued-bank', (b) => { b.assets[0].value = null; }],
    ['予備がない', 'fallback-d2', (b) => { b.dispositions[0].shares[0].fallback.kind = 'none'; }],
    ['予備が同世代', 'fallback-age-d2-sachiko', (b) => { b.dispositions[0].shares[0].fallback.persons = [portion('hanako')]; }],
    ['執行者がいない', 'no-executor', (b) => { b.provisions.executor.primary = null; }],
    ['執行者が受取人で予備なし', 'executor-alone', (b) => { b.provisions.executor.primary = emptyActor('ichiro'); }],
    ['共有の不動産', 'co-own-p', (b) => land(b, [share('hanako', 1, 2), share('ichiro', 1, 2)])],
    ['法定相続分を超える', 'register-p', (b) => land(b)],
    ['農地', 'farmland-p', (b) => { b.persons.push(other); land(b, [share('f')], 'farmland'); }],
    ['借地権', 'leasehold-p', (b) => { b.persons.push(other); land(b, [share('f')], 'leasehold'); }],
    ['非上場株式の共有', 'shares-p', (b) => land(b, [share('hanako', 1, 2), share('ichiro', 1, 2)], 'unlistedShares')],
    ['残り全部がない', 'no-residue', (b) => { b.dispositions.pop(); }],
    ['代償金', 'compensation-ichiro', (b) => { b.dispositions[1].obligations = [{ id: 'o', kind: 'compensation', payerId: 'ichiro', payeeId: 'hanako', amount: 1, months: 1, content: '' }]; }],
    ['前の遺言', 'revocation', (b) => { b.provisions.revocation.status = 'unknown'; }],
    ['判断能力', 'capacity', (b) => { b.capacityReviewed = false; }],
    ['債務の負担', 'debts', (b) => { b.provisions.debts.shares = []; }],
    ['預貯金の金額が評価額を超える', 'amount-d2', (b) => { b.dispositions[0].shares = [amountShare('ichiro', 99_000_000), share('sachiko')]; }],
    ['預貯金の残りの人がいない', 'amount-d2', (b) => { b.dispositions[0].shares = [amountShare('ichiro', 1), amountShare('sachiko', 1)]; }],
    ['預貯金の残高が足りないとき', 'amount-short-d2', (b) => { b.dispositions[0].shares = [amountShare('ichiro', 1_000_000), share('sachiko')]; }],
    ['残りの割合が合わない', 'sum-d2', (b) => { b.dispositions[0].shares = [amountShare('ichiro', 1_000_000), share('sachiko', 1, 3)]; }],
    ['専門家の事項', 'topic-trust', (b) => { b.expertTopics = ['trust']; }],
    ['付言の言葉', 'free-0', (b) => { b.provisions.message.text = '長男の子を認知する。'; }],
  ])('%s', (_label, id, change) => { const body = clean(); change(body); expect(ids(body)).toContain(id); });

  it('相続人以外への「相続させる」が手直しに残っている', () => {
    const body = clean();
    body.persons.push(other);
    body.dispositions[0].shares = [share('f')];
    expect(ids(body).some((id) => id.startsWith('word-'))).toBe(false);
    const generated = composeWill(body, templates, 'notarial').clauses[1].generated;
    body.overrides = [{ key: 'give:bank', text: '遺言者は、丙川三郎に、次の財産を相続させる。', source: generated }];
    expect(ids(body)).toContain('word-第1条');
    const heirs = determineHeirs(body);
    expect(buildChecks({ body, heirs, reserve: computeReserve(body, heirs, TODAY), templates, today: TODAY }).find((item) => item.id === 'word-第1条')?.anchor).toBe('clause-give:bank');
  });
  it('全財産の割合に由来する確認は、まとめて渡す設定へ案内する', () => {
    const body = exampleCase();
    body.dispositions = [give('whole', [], [share('hanako', 1, 2), share('ichiro', 1, 2)], { mode: 'ratio' })];
    const heirs = determineHeirs(body);
    const checks = buildChecks({ body, heirs, reserve: computeReserve(body, heirs, TODAY), templates, today: TODAY });
    expect(checks.find((item) => item.id === 'co-own-home')?.anchor).toBe('whole');
  });
  it('予備の条で「相続させるとした財産を」と書くのは誤りではない', () => {
    const body = clean();
    body.persons.push(other);
    body.dispositions[0].shares[0].fallback.persons = [portion('f')];
    expect(ids(body).some((id) => id.startsWith('word-'))).toBe(false);
  });
});

describe('行のつながり', () => {
  it('例は通る', () => expect(findBrokenReference(exampleCase())).toBeNull());
  it.each<[string, (b: CaseBody) => void]>([
    ['消えた人', (b) => { b.persons.pop(); }],
    ['消えた財産', (b) => { b.assets.pop(); }],
    ['1つの財産が2つに入る', (b) => { b.dispositions[1].assetIds.push('home'); }],
    ['全財産と個別の併用', (b) => { b.dispositions.push(give('w', [], [share('hanako')], { mode: 'all' })); }],
    ['親が輪になる', (b) => { b.persons[1].parentPersonId = 'taro'; }],
  ])('%s は止める', (_label, change) => expect(findBrokenReference(edit(change))).not.toBeNull());
});
