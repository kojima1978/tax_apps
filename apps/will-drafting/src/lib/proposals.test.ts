import { describe, expect, it } from 'vitest';
import { aboutYen } from './format';
import { determineHeirs } from './heirs';
import { applyProposal, buildProposal, depositTotal, PROPOSAL_KEYS, proposalCandidates, proposalTable, unavailableReason, type CompensationBasis, type ProposalKey } from './proposals';
import { computeReserve, shortages } from './reserve';
import { amountShare, exampleCase, share } from './sample';
import { emptyCaseBody, findBrokenReference, type CaseBody } from './schema';

const TODAY = '2026-12-25';
/** 財産6,000万円・債務600万円・長女への贈与600万円。妻1/2、子1/4ずつ */
const build = (key: ProposalKey, personId: string | null = 'hanako', basis: CompensationBasis = 'legal', body: CaseBody = exampleCase()) => {
  let count = 0;
  return buildProposal(key, body, determineHeirs(body), TODAY, { personId, basis }, () => `p${count++}`);
};
const nets = (key: ProposalKey, ...rest: [string?, CompensationBasis?]) => Object.fromEntries(build(key, ...rest).rows.map((row) => [row.personId, row.net]));

describe('分け方ごとの金額', () => {
  it('遺言なし・割合・売却は、債務を引いた 5,400万円を法定相続分で分ける', () => {
    const expected = { hanako: 27_000_000, ichiro: 13_500_000, sachiko: 13_500_000 };
    expect(nets('none')).toEqual(expected);
    expect(nets('ratio')).toEqual(expected);
    expect(nets('liquidate')).toEqual(expected);
  });
  it('全部を1人に渡すと、債務もその人が負い、ほかの相続人に遺留分の不足が出る', () => {
    const rows = build('all', 'ichiro').rows;
    expect(rows.find((row) => row.personId === 'ichiro')).toMatchObject({ net: 54_000_000, shortage: 0 });
    // 基礎財産 6,000 + 600 - 600 = 6,000万円。妻 1/4、長女 1/8 から贈与 600万円を引く
    expect(rows.find((row) => row.personId === 'hanako')).toMatchObject({ net: 0, shortage: 15_000_000 });
    expect(rows.find((row) => row.personId === 'sachiko')).toMatchObject({ net: 0, shortage: 1_500_000 });
  });
  it('代償金を法定相続分にすると、手元に残る額が法定相続分とそろう', () => {
    expect(nets('compensation', 'ichiro')).toEqual({ hanako: 27_000_000, ichiro: 13_500_000, sachiko: 13_500_000 });
  });
  it('代償金を遺留分に足りない額にすると、不足がちょうど無くなる', () => {
    const proposal = build('compensation', 'ichiro', 'reserve');
    expect(proposal.payments).toEqual([{ payeeId: 'hanako', amount: 15_000_000 }, { payeeId: 'sachiko', amount: 1_500_000 }]);
    expect(proposal.rows.every((row) => row.shortage === 0)).toBe(true);
  });
  it('遺留分の額に端数があっても、代償金は切り上げて不足を残さない', () => {
    const body = exampleCase();
    body.gifts = [];
    body.assets[0].value = 30_000_001;
    const proposal = build('compensation', 'ichiro', 'reserve', body);
    expect(shortages(computeReserve(proposal.body, determineHeirs(body), TODAY))).toEqual([]);
  });
  it('いまの案は、入力した渡し方・債務の分担のまま計算する', () => {
    expect(nets('current')).toEqual({ hanako: 30_000_000 + 5_000_000 - 6_000_000, ichiro: 25_000_000, sachiko: 0 });
  });
  it('未評価の財産があれば、代償金を決めずに理由を出す', () => {
    const body = exampleCase();
    body.assets[0].value = null;
    const proposal = build('compensation', 'ichiro', 'legal', body);
    expect(proposal.payments).toEqual([]);
    expect(proposal.blockers).toContain('未評価の財産があるため');
  });
});

describe('出せる案', () => {
  it('何も入れていない案件では、どれも出せない', () => {
    const body = emptyCaseBody();
    expect(PROPOSAL_KEYS.every((key) => unavailableReason(key, body, determineHeirs(body)) !== '')).toBe(true);
  });
  it('不動産が無ければ「売って分ける」、相続人が1人なら代償金は出さない', () => {
    const body = exampleCase();
    expect(PROPOSAL_KEYS.map((key) => unavailableReason(key, body, determineHeirs(body)))).toEqual(PROPOSAL_KEYS.map(() => ''));
    body.assets = body.assets.slice(1);
    body.persons = body.persons.slice(0, 1);
    expect(unavailableReason('liquidate', body, determineHeirs(body))).toBe('不動産がありません');
    expect(unavailableReason('compensation', body, determineHeirs(body))).not.toBe('');
  });
  it('受け取る人の候補は配偶者が先頭で、亡くなった人を含まない', () => {
    const body = exampleCase();
    body.persons = [...body.persons.slice(1), body.persons[0]];
    body.persons[0].deceased = true;
    const ids = proposalCandidates(body, determineHeirs(body)).map((person) => person.id);
    expect(ids[0]).toBe('hanako');
    expect(ids).not.toContain('ichiro');
  });
});

it.each(PROPOSAL_KEYS)('%s を「③ 分け方」へ移しても、つながりが壊れず同じ金額になる', (key) => {
  const body = exampleCase();
  const proposal = build(key);
  const applied = applyProposal(body, proposal);
  expect(findBrokenReference(applied)).toBeNull();
  expect(build('current', null, 'legal', applied).rows).toEqual(proposal.rows);
});

describe('お客様に見せる表', () => {
  const row = (table: ReturnType<typeof proposalTable>, label: string) => table.rows.find((entry) => entry.label.startsWith(label))?.cells;
  it('人ごとの金額・代償金・遺留分の不足を、案の並びどおりに出す', () => {
    const table = proposalTable(exampleCase(), [build('none'), build('all', 'ichiro'), build('compensation', 'ichiro')]);
    expect(row(table, '甲野　花子')).toEqual([['約2,700万円'], ['0円'], ['約2,700万円']]);
    expect(row(table, '遺留分に')).toEqual([['なし'], ['甲野　花子 様 約1,500万円', '乙山　幸子 様 約150万円'], ['なし']]);
    expect(row(table, '払う代償金')?.[2]).toContain('（いまの預貯金は 約2,000万円）');
    expect(table.notes).toHaveLength(3);
    expect(depositTotal(exampleCase())).toBe(20_000_000);
  });
  it('財産ごとの比較では未決定・共通割合・売却・金額指定を区別する', () => {
    const body = exampleCase();
    body.dispositions[1].shares = [amountShare('hanako', 3_000_000), share('ichiro')];
    body.dispositions = body.dispositions.filter((entry) => entry.id !== 'd3');
    const table = proposalTable(body, [build('none', null, 'legal', body), build('current', null, 'legal', body), build('ratio', null, 'legal', body), build('liquidate', null, 'legal', body)]);
    expect(table.assets.common[2]).toEqual(['甲野　花子 1/2', '甲野　一郎 1/4', '乙山　幸子 1/4']);
    expect(table.assets.common[3]).toEqual(table.assets.common[2]);
    const rows = table.assets.groups.flatMap((group) => group.rows);
    expect(rows.find((row) => row.id === 'bank')?.cells).toEqual([['相続人で協議'], ['甲野　花子 300万円', '甲野　一郎 残り'], ['共通の割合'], ['共通の割合']]);
    expect(rows.find((row) => row.id === 'home')?.cells[3]).toEqual(['売って分ける', '共通の割合']);
    expect(rows.find((row) => row.id === 'stock')?.cells[1]).toEqual(['未決定']);
  });
  it('現在の案で既に設定された代償金も金額比較に出す', () => {
    const body = exampleCase();
    body.dispositions[0].obligations = [{ id: 'o', kind: 'compensation', payerId: 'hanako', payeeId: 'ichiro', amount: 1000000, months: 12, content: '' }];
    const table = proposalTable(body, [build('current', null, 'legal', body), build('ratio', null, 'legal', body)]);
    expect(row(table, '払う代償金')?.[0]).toContain('甲野　花子 様から 甲野　一郎 様へ 約100万円');
    expect(row(table, '払う代償金')?.[1]).toEqual(['なし']);
  });
  it('計算できないときは、金額の行を出さず方法の説明だけにする', () => {
    const body = exampleCase();
    body.assets[0].value = null;
    const table = proposalTable(body, [build('none', null, 'legal', body), build('ratio', null, 'legal', body)]);
    expect(table.rows.map((entry) => entry.kind)).toEqual(['text', 'bullet', 'bullet', 'text']);
    expect(table.notes).toHaveLength(1);
  });
});

it.each([[27_000_000, '約2,700万円'], [15_004_999, '約1,500万円'], [9_999, '9,999円'], [0, '0円'], [-12_345_678, '△約1,235万円']])('%d 円は %s', (value, text) => expect(aboutYen(value)).toBe(text));
