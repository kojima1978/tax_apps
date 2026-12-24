import { describe, expect, it } from 'vitest';
import { CLAUSE_IDS, seedTemplates, templateProblem, type ClauseId } from './clause-templates';
import { composeWill, type ComposedClause, type DraftStyle } from './compose';
import { emptyActor, emptyPerson, type CaseBody } from './schema';
import { amountShare, asset, exampleCase, give, portion, share } from './sample';

const templates = seedTemplates();
const edit = (change: (body: CaseBody) => void) => { const body = exampleCase(); change(body); return body; };
const run = (body: CaseBody, style: DraftStyle = 'notarial') => composeWill(body, templates, style);
const using = (body: CaseBody, id: ClauseId): ComposedClause => run(body).clauses.find((clause) => clause.templateIds.includes(id))!;
const friend = { ...emptyPerson('friend', 'other'), name: '丙川　三郎', relationLabel: '友人', birthDate: '1955-01-01', address: '架空市1-1' };
const corp = { ...emptyPerson('corp', 'corporation'), name: '一般社団法人架空会', address: '架空市2-2' };

describe('SPEC 7.5 の文例', () => {
  it('預金の条と予備の条', () => {
    const { clauses } = run(exampleCase());
    expect(clauses.map((clause) => [clause.number, clause.section])).toEqual([[null, 'preamble'], [1, 'realEstate'], [2, 'financial'], [3, 'financial'], [4, 'fallback'], [5, 'debts']]);
    expect(clauses[2].text).toBe('遺言者は、次の財産を、妻甲野花子に4分の1、長男甲野一郎に4分の3の割合で相続させる。');
    expect(clauses[4].text).toBe('遺言者の死亡以前に長男甲野一郎が死亡していたときは、第2条により長男甲野一郎に相続させるとした財産を、孫甲野次郎に相続させる。');
  });
});

describe('預貯金の金額の指定', () => {
  it('金額の文と残額の文を1つの条に続ける', () => {
    const { text } = using(edit((b) => { b.dispositions[1].shares = [amountShare('ichiro', 10_000_000), share('hanako')]; }), 'give-amount');
    expect(text).toContain('次の預貯金のうち、');
    expect(text).toMatch(/長男甲野一郎.*(10,000,000円|1,?000万円|金1000万円).*相続させる。/);
    expect(text).toContain('差し引いた残額を、');
    expect(text.indexOf('長男甲野一郎')).toBeLessThan(text.indexOf('妻甲野花子'));
  });
  it('相続人以外には遺贈し、金額が空なら空欄の印を出す', () => {
    const { text } = using(edit((b) => { b.persons.push(friend); b.dispositions[1].shares = [amountShare('friend', 1_000_000), amountShare('ichiro', 0), share('hanako')]; }), 'give-amount');
    expect(text).toContain('遺贈する');
    expect(text).toContain('［金額');
    expect(text).toContain('相続させる');
  });
});

describe('言葉の使い分け', () => {
  it('推定相続人には相続させる', () => expect(using(exampleCase(), 'give-heir').text).toBe('遺言者は、妻甲野花子（昭和28年5月5日生）に、次の財産を相続させる。'));
  it('代襲しない孫には遺贈する', () => {
    const body = edit((b) => { b.dispositions[0].shares = [share('taro')]; });
    expect(run(body).clauses[1].text).toBe('遺言者は、甲野次郎（平成22年9月1日生、住所 ［住所 未入力］）に、次の財産を遺贈する。');
  });
  it('代襲する孫には相続させる', () => {
    const body = edit((b) => { b.persons[1].deceased = true; b.dispositions = [give('d', ['home'], [share('taro')])]; });
    expect(run(body).clauses[1].text).toContain('孫甲野次郎（平成22年9月1日生）に、次の財産を相続させる');
  });
  it('相続人と相続人以外が混ざれば文を分ける', () => {
    const body = edit((b) => { b.persons.push(friend); b.dispositions = [give('d', ['home'], [share('hanako', 1, 2), share('friend', 1, 2)])]; });
    expect(run(body).clauses[1].text).toBe('遺言者は、次の財産を、妻甲野花子に2分の1の割合で相続させる。遺言者は、次の財産を、友人丙川三郎（昭和30年1月1日生、住所 架空市1-1）に2分の1の割合で遺贈する。');
  });
  it('配偶者居住権は配偶者でも遺贈する', () => {
    const body = edit((b) => { b.provisions.residence = { ...b.provisions.residence, enabled: true, personId: 'hanako', buildingAssetId: 'home' }; });
    expect(using(body, 'spouse-residence').text).toBe('遺言者は、妻甲野花子に、次の建物の配偶者居住権を遺贈する。存続期間は、甲野花子の終身の間とする。');
    body.provisions.residence = { ...body.provisions.residence, term: 'years', years: 10 };
    expect(using(body, 'spouse-residence-years').text).toContain('死亡の日から10年間');
  });
  it('予備の受取人が相続人でなければ遺贈する', () => {
    const body = edit((b) => { b.persons.push(friend); b.dispositions[0].shares[0].fallback = { kind: 'persons', persons: [portion('friend')] }; });
    expect(using(body, 'fallback').text).toContain('友人丙川三郎（昭和30年1月1日生、住所 架空市1-1）に遺贈する');
  });
  it('その人の子に等分。相続人になる子なら相続させる', () => {
    const body = edit((b) => { b.dispositions[2].shares[0].fallback = { kind: 'children', persons: [] }; });
    expect(using(body, 'fallback-children').text).toContain('長男甲野一郎の子に、均等の割合で相続させる');
  });
});

describe('条の組み立て', () => {
  it('同じ人へ同じ種類の財産は1つの条', () => {
    const body = edit((b) => { b.assets.push(asset('land2', 'land', 1, {})); b.dispositions.push(give('d4', ['land2'], [share('hanako')])); });
    const clause = run(body).clauses[1];
    expect(clause.assetIds).toEqual(['home', 'land2']);
    expect(clause.items).toHaveLength(2);
  });
  it('代償金が付いた財産はまとめない。条番号は付け直る', () => {
    const body = edit((b) => {
      b.assets.push(asset('land2', 'land', 1, {}));
      b.dispositions.push(give('d4', ['land2'], [share('hanako')], { obligations: [{ id: 'o', kind: 'compensation', payerId: 'hanako', payeeId: 'sachiko', amount: 1_500_000, months: 6, content: '' }] }));
    });
    expect(using(body, 'compensation').text).toBe('妻甲野花子は、第2条の財産を取得する負担として、長女乙山幸子に対し、金1,500,000円を遺言者の死亡の日から6か月以内に支払う。');
    body.provisions.revocation.status = 'exists';
    expect(using(body, 'compensation').text).toContain('第3条');
  });
  it('予備が複数の条にわたれば、並べて指す', () => {
    const body = edit((b) => { b.dispositions[2].shares[0].fallback = b.dispositions[1].shares[1].fallback; });
    expect(using(body, 'fallback').text).toContain('第2条及び第3条により');
  });
  it('残り全部は、前に財産の条が無ければ全財産の文にする', () => {
    expect(using(edit((b) => { b.dispositions[2] = give('d3', [], [share('ichiro')], { mode: 'residue' }); }), 'residue').text).toContain('その他一切の財産を、長男甲野一郎に相続させる');
    const only = edit((b) => { b.dispositions = [give('d', [], [share('ichiro')], { mode: 'residue' })]; });
    expect(using(only, 'all').text).toBe('遺言者は、その有する一切の財産を、長男甲野一郎に相続させる。');
  });
  it('全財産・割合を相続人以外へ渡すと包括遺贈', () => {
    const body = edit((b) => { b.persons.push(friend, corp); b.dispositions = [give('d', [], [share('friend', 1, 2), share('corp', 1, 2)], { mode: 'ratio' })]; });
    expect(using(body, 'ratio').text).toContain('2分の1の割合で包括して遺贈する');
  });
  it('自筆証書は財産目録の番号で指す', () => {
    const { clauses, inventory } = run(edit((b) => { b.dispositions.shift(); }), 'holograph');
    expect(inventory.map((entry) => entry.id)).toEqual(['bank', 'stock']);
    expect(clauses[1].items).toEqual([['別紙財産目録1の預貯金']]);
  });
});

/** 定型文ごとに1件以上。空の項目があっても { } を残さない */
describe('すべての定型文', () => {
  const full = (filled: boolean) => {
    const body = edit((b) => {
      const o = { id: 'o1', payerId: 'ichiro', payeeId: 'sachiko', amount: filled ? 100 : null, months: filled ? 6 : null, content: filled ? '墓を守る。' : '' };
      b.persons.push(friend, corp);
      b.assets.push(asset('car', 'vehicle', 1), asset('misc', 'movable', 1), asset('money', 'loan', 1), asset('unl', 'unlistedShares', 1), asset('bld', 'building', 1));
      b.dispositions[2].shares[0].fallback = { kind: 'children', persons: [] };
      b.dispositions[2].obligations = [{ ...o, kind: 'compensation' }, { ...o, id: 'o2', kind: 'burden' }];
      b.dispositions.push(give('x1', ['car'], [share('friend')]), give('x2', ['misc'], [share('corp')]), give('x3', ['unl'], [share('hanako')], { mode: 'liquidate' }), give('x4', [], [share('hanako')], { mode: 'residue' }));
      b.provisions.executor = { primary: emptyActor('ichiro'), next: { ...emptyActor(), name: filled ? '架空法律事務所' : '', address: filled ? '架空市3-3' : '', isCorporation: true }, power: true, fee: '金30万円' };
      b.provisions.rites.personId = 'ichiro';
      b.provisions.revocation = { status: 'exists', scope: 'one', date: filled ? '2015-04-01' : '', office: filled ? '架空公証役場' : '', number: filled ? '12' : '' };
      b.provisions.residence = { ...b.provisions.residence, enabled: true, personId: 'hanako', buildingAssetId: 'bld' };
      if (filled) b.persons.forEach((person) => { person.address ||= '架空市9-9'; });
      else b.persons.forEach((person) => { person.name = ''; person.birthDate = ''; person.address = ''; });
    });
    const years = structuredClone(body); years.provisions.residence.term = 'years'; if (filled) years.provisions.residence.years = 10;
    const all = structuredClone(body); all.provisions.revocation.scope = 'all'; all.dispositions = [give('w', [], [share('hanako')], { mode: 'all' })];
    const ratio = structuredClone(all); ratio.dispositions = [give('w', [], [share('hanako', 1, 2), share('ichiro', 1, 2)], { mode: 'ratio' })];
    const amounts = structuredClone(body); amounts.assets.push(asset('cash', 'deposit', 3_000_000, body.assets.find((entry) => entry.id === 'bank')!.details)); amounts.dispositions.push(give('cash', ['cash'], [amountShare('ichiro', 1_000_000), share('hanako')]));
    return [body, years, all, ratio, amounts];
  };
  it('全部の定型文がどこかで使われる', () => {
    const used = new Set(full(true).flatMap((body) => run(body).usedTemplates.map((entry) => entry.id)));
    expect([...used].sort()).toEqual([...CLAUSE_IDS].sort());
  });
  it.each([true, false])('{ } が残らない（入力済み=%s）', (filled) => {
    for (const clause of full(filled).flatMap((body) => run(body).clauses)) {
      expect(clause.text).not.toMatch(/[{}]|undefined|null|NaN|。。/);
      if (filled) expect(clause.text).not.toContain('［');
    }
  });
  it('初版は検査に通り、知らない差し込みや抜けは止める', () => {
    templates.forEach((template) => expect(templateProblem(template.id as ClauseId, template.text)).toBeNull());
    expect(templateProblem('rites', '{続柄}{氏名}{住所}')).toContain('{住所}');
    expect(templateProblem('rites', '{氏名}を指定する。')).toContain('抜けています');
    expect(templateProblem('rites', '{続柄}{氏名}}')).toContain('組');
  });
});

describe('手直し', () => {
  const key = 'give:home';
  const withOverride = () => edit((b) => { b.overrides = [{ key, text: '手で直した文。', source: run(b).clauses[1].generated }]; });
  it('文だけを差し替え、財産の表示は入力から作る', () => {
    const clause = run(withOverride()).clauses[1];
    expect(clause).toMatchObject({ text: '手で直した文。', overridden: true, stale: false });
    expect(clause.items[0]).toContain('地番　2番3');
  });
  it('入力が変わっても上書きせず、知らせる', () => {
    const body = withOverride();
    body.persons[0].name = '甲野　華子';
    expect(run(body).clauses[1]).toMatchObject({ text: '手で直した文。', stale: true });
  });
  it('元の条がなくなった手直しは別に出す', () => {
    const body = withOverride();
    body.dispositions.shift();
    expect(run(body).orphans.map((entry) => entry.key)).toEqual([key]);
  });
});
